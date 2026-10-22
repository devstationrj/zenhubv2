// QA isolado dos cartoes de influenciadores, retratos e ampliacao.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile, copyFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { subir } from "../test/apoio-web.js";
import { inserir } from "../backend/dominio/repositorio.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-influ-visual-")), imagens = path.join(pasta, "imagens");
await mkdir(imagens); const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  await app.criarConta("editor", "Marketing", { pessoa: "Editor" });
  await app.criarConta("leitor", "Diretoria", { pessoa: "Leitor" });
  const nEditor = app.navegador(); await nEditor.entrar("editor"); const nLeitor = app.navegador(); await nLeitor.entrar("leitor");
  await mkdir(path.join(app.config.pastaMidia, "influenciadores"), { recursive: true });
  for (const nome of ["guilherme", "thais"]) await copyFile(fileURLToPath(new URL(`../backend/banco/equipe/fotos/${nome}.jpg`, import.meta.url)), path.join(app.config.pastaMidia, "influenciadores", nome + ".jpg"));
  chrome = spawn(process.env.CHROME_BIN || "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--no-first-run", "--remote-debugging-port=0", `--user-data-dir=${path.join(pasta, "chrome")}`, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const endereco = await new Promise((resolve, reject) => { let t = ""; chrome.stderr.on("data", (d) => { t += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(t); if (m) resolve(m[1]); }); chrome.once("error", reject); setTimeout(() => reject(new Error("Chrome não iniciou")), 15000).unref(); });
  ws = new WebSocket(endereco); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let numero = 0; const pedidos = new Map(), erros = [];
  ws.onmessage = ({ data }) => { const r = JSON.parse(data); if (r.method === "Runtime.exceptionThrown") erros.push(r.params.exceptionDetails.text); if (r.id) { const p = pedidos.get(r.id); pedidos.delete(r.id); r.error ? p.reject(r.error) : p.resolve(r.result); } };
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++numero; pedidos.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  async function navegador(n) {
    const { browserContextId } = await cdp("Target.createBrowserContext");
    const { targetId } = await cdp("Target.createTarget", { url: "about:blank", browserContextId });
    const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
    const call = (method, params = {}) => cdp(method, params, sessionId);
    await call("Page.enable"); await call("Runtime.enable");
    for (const [name, value] of n.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
    const ev = async (expression) => { const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    async function esperar(e) { for (let i = 0; i < 100; i++) { if (await ev(e)) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`Condição não alcançada: ${e}`); }
    const ir = async (rota) => {
      // A mesma rota com outra query/tema também precisa carregar o documento novo.
      await ev("window.__qaDocumentoAnterior = true");
      await call("Page.navigate", { url: app.base + rota });
      await esperar(`location.href === ${JSON.stringify(app.base + rota)} && !window.__qaDocumentoAnterior && document.readyState === 'complete'`);
      await ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
    };
    async function clicar(s) { await ev(`document.querySelector(${JSON.stringify(s)}).scrollIntoView({block:'center'})`); await ev("new Promise(r=>requestAnimationFrame(r))"); const p = await ev(`(() => {const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`); for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...p }); }
    const captura = async (nome) => writeFile(path.join(imagens, nome + ".png"), Buffer.from((await call("Page.captureScreenshot", { format: "png" })).data, "base64"));
    return { call, ev, esperar, ir, clicar, captura };
  }
  const dados = { nome: "TORREÃO", handle: "eduardotorreao", rede: "instagram", seguidores: 251000, entregas_mes: 8, status: "ativo", contrato_ate: "2026-12-31", proxima_entrega: "2026-10-28", observacoes: "Vídeos e stories da campanha.\nUsar o roteiro aprovado antes da publicação." };
  const destaque = await inserir(app.banco, "influenciador", { ...dados, capa: "influenciadores/guilherme.jpg" });
  await inserir(app.banco, "influenciador", { nome: "Thais · Conteúdo e relacionamento com nossos parceiros", handle: "@um_perfil_com_nome_longo_para_conferir_a_visualizacao", rede: "instagram", seguidores: 1250000, entregas_mes: 12, status: "pausado", capa: "influenciadores/thais.jpg" });
  await inserir(app.banco, "influenciador", { nome: "Novo parceiro sem foto", rede: "youtube", seguidores: 2147483647, entregas_mes: 0, status: "negociacao", observacoes: "Anotações completas: <script>conteúdo deve aparecer como texto</script>" });
  const editor = await navegador(nEditor), leitor = await navegador(nLeitor);
  for (const [width, height, tema] of [[1440,1000,"noite"],[1440,1000,"dia"],[390,844,"noite"],[360,800,"dia"],[844,390,"noite"]]) {
    for (const [nome, n] of [["editor", editor], ["leitor", leitor]]) {
      await n.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
      await n.ir("/influenciadores/"); await n.ev(`localStorage.setItem('central-zen:tema',${JSON.stringify(tema)})`); await n.ir("/influenciadores/");
      await n.esperar("document.querySelectorAll('.influ-cartao').length===3 && Array.from(document.querySelectorAll('.influ-capa')).every(img=>img.complete && img.naturalWidth>0)");
      assert.ok(await n.ev(`document.documentElement.scrollWidth<=${width}+1`), `${nome} ${width} tem overflow`);
      assert.ok(await n.ev("document.querySelector('.influ-numeros').textContent.includes('251.000')"));
      assert.equal(await n.ev("!!document.querySelector('.influ-cartao .editar-cartao')"), nome === "editor");
      await n.captura(`influenciadores-${nome}-${width}-${tema}`);
    }
  }
  await editor.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await editor.ir("/influenciadores/");
  await editor.clicar(".influ-retrato");
  await editor.esperar("!!document.querySelector('dialog.previa[open]') && document.querySelector('.previa-imagem').naturalWidth>0");
  assert.equal(await editor.ev("location.pathname"), "/influenciadores/");
  await editor.captura("foto-completa-mobile");
  await editor.clicar(".previa-fechar");
  await editor.esperar("!document.querySelector('dialog.previa[open]')");
  await editor.clicar(".influ-observacoes summary");
  await editor.esperar("!!document.querySelector('.influ-observacoes[open]')");
  assert.equal(await editor.ev("location.pathname"), "/influenciadores/");
  await editor.captura("observacoes-completas-mobile");
  // A leitura recebe alterações e a ampliação continua funcionando no bloco novo.
  await leitor.call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await leitor.ir("/influenciadores/");
  await nEditor.get(`/cadastro/influenciador/${destaque}/editar/`);
  assert.equal((await nEditor.post(`/cadastro/influenciador/${destaque}/editar/`, { ...dados, entregas_mes: 9 })).status, 302);
  await leitor.esperar("document.querySelector('.influ-numeros div:last-child dd')?.textContent==='9'");
  await leitor.clicar(".influ-retrato");
  await leitor.esperar("!!document.querySelector('dialog.previa[open]') && document.querySelector('.previa-imagem').naturalWidth>0");
  await leitor.captura("foto-completa-leitor-apos-sse");
  assert.deepEqual(erros, []);
  console.log(JSON.stringify({ imagens, capturas: (await readdir(imagens)).length, verificacoes: ["Retratos completos", "Seguidores com separador brasileiro", "Foto ampliada no celular e na leitura", "Observações completas sem abrir a edição", "Cartão sem foto e nomes longos", "Diretoria sem edição", "Atualização por SSE e ampliação depois da troca do bloco", "Cinco tamanhos/temas sem overflow ou erros JavaScript"] }));
} finally { ws?.close(); chrome?.kill(); await app.encerrar(); }
