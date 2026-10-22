// QA com arquivos fictícios e Chrome isolado: não toca no banco/media do usuário.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "../test/apoio-web.js";
import { prepararImportacao, confirmarImportacao } from "../backend/dominio/importacao-trello.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-trello-visual-")), imagens = path.join(pasta, "imagens");
await mkdir(imagens);
const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
const fetchReal = globalThis.fetch;
try {
  const conta = await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  const imagem = await readFile(new URL("../frontend/static/img/zen.png", import.meta.url));
  const card = "a".repeat(24), ids = ["b", "c", "d"].map((s) => s.repeat(24));
  const b = { id: "visual-trello", name: "Calendário editorial · Outubro", lists: [{ id: "l", name: "OUTUBRO POSTS" }], cards: [{
    id: card, idList: "l", name: "17.10 · Campanha de outubro", desc: "Arte, briefing e materiais da publicação.", url: "https://trello.com/c/exemplo", cover: { idAttachment: ids[0] },
    attachments: ids.map((id, i) => ({ id, isUpload: true, name: ["Arte aprovada.png", "Briefing da campanha.pdf", "Material de referência.png"][i], fileName: ["arte.png", "briefing.pdf", "referencia.png"][i], url: `https://trello.com/1/cards/${card}/attachments/${id}/download/original` })),
  }] };
  const previa = await prepararImportacao(app.banco, conta, JSON.stringify(b));
  const { quadroId } = await confirmarImportacao(app.banco, app.hub, conta, previa.token);
  const cartao = (await app.banco.um("SELECT id FROM core_cartao")).id;
  let falhou = false;
  globalThis.fetch = async (url, opcoes) => {
    if (!String(url).startsWith("https://api.trello.com/")) return fetchReal(url, opcoes);
    await new Promise((r) => setTimeout(r, 450));
    if (String(url).includes(ids[1]) && !falhou) { falhou = true; return new Response("sem acesso", { status: 401 }); }
    return new Response(String(url).includes(ids[1]) ? Buffer.from("%PDF-1.4 briefing da campanha") : imagem, { headers: { "content-type": String(url).includes(ids[1]) ? "application/pdf" : "image/png" } });
  };
  const nav = app.navegador(); await nav.entrar("ana");
  chrome = spawn(process.env.CHROME_BIN || "C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${path.join(pasta, "chrome")}`, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const endereco = await new Promise((resolve, reject) => { let texto = ""; chrome.stderr.on("data", (d) => { texto += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(texto); if (m) resolve(m[1]); }); chrome.once("error", reject); setTimeout(() => reject(new Error("Chrome não iniciou")), 15000).unref(); });
  ws = new WebSocket(endereco); await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let numero = 0; const pedidos = new Map(), erros = [];
  ws.onmessage = ({ data }) => { const r = JSON.parse(data); if (r.method === "Runtime.exceptionThrown") erros.push(r.params.exceptionDetails.text); if (r.id) { const p = pedidos.get(r.id); pedidos.delete(r.id); r.error ? p.reject(r.error) : p.resolve(r.result); } };
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++numero; pedidos.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params = {}) => cdp(method, params, sessionId);
  await call("Page.enable"); await call("Runtime.enable");
  const evaluate = async (expression) => { const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
  async function esperar(expressao) { for (let i = 0; i < 100; i++) { if (await evaluate(expressao)) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error(`Condição não alcançada: ${expressao}`); }
  async function navegar(rota) { await call("Page.navigate", { url: app.base + rota }); await esperar(`location.pathname === ${JSON.stringify(rota)} && document.readyState === 'complete'`); }
  async function clicar(seletor) { await evaluate(`document.querySelector(${JSON.stringify(seletor)}).scrollIntoView({block:'center'})`); const p = await evaluate(`(() => {const r=document.querySelector(${JSON.stringify(seletor)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`); await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...p }); await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...p }); }
  const capturar = async (nome) => writeFile(path.join(imagens, nome + ".png"), Buffer.from((await call("Page.captureScreenshot", { format: "png" })).data, "base64"));
  for (const [name, value] of nav.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
  await call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const pagina = `/demandas/${quadroId}/trello-midias/`;
  await navegar(pagina); await esperar("document.querySelector('[data-resumo-midias]').textContent.includes('0 de 3')");
  await evaluate(`document.querySelector('[name=key]').value='${"a".repeat(32)}';document.querySelector('[name=token]').value='${"b".repeat(64)}'`);
  await clicar("[data-iniciar-midias]"); await esperar("!!document.querySelector('[data-estado=baixando]')");
  await clicar("[data-pausar-midias]"); await esperar("document.querySelector('[data-pausar-midias]').hidden");
  assert.equal(await evaluate("document.querySelectorAll('[data-estado=pronto]').length"), 1, "pausar termina somente o arquivo atual");
  await clicar("[data-iniciar-midias]"); await esperar("document.querySelector('[data-pausar-midias]').hidden");
  assert.equal(await evaluate("document.querySelectorAll('[data-estado=erro]').length"), 1, "autorização interrompe a fila sem perder o pronto");
  await capturar("erro-autorizacao-desktop");
  await clicar("[data-iniciar-midias]"); await esperar("document.querySelector('[data-resumo-midias]').textContent.includes('3 de 3')");
  assert.equal((await app.banco.consultar("SELECT * FROM core_anexocartao")).length, 2);
  await navegar(pagina); await esperar("document.querySelector('[data-resumo-midias]').textContent.includes('3 de 3')");
  assert.equal(await evaluate("document.querySelector('[name=token]').value"), "", "token não persiste após sair da página");
  for (const [width, height, tema] of [[1440,1000,"noite"],[1440,1000,"dia"],[390,844,"noite"],[360,740,"dia"],[844,390,"noite"]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    for (const [nome, rota] of [["transferencia", pagina], ["kanban-capa", `/demandas/${quadroId}/`], ["cartao-midias", `/demandas/cartoes/${cartao}/`]]) {
      await navegar(rota); await evaluate(`localStorage.setItem('central-zen:tema',${JSON.stringify(tema)})`); await navegar(rota);
      await evaluate("new Promise(r=>setTimeout(r,200))");
      assert.ok(await evaluate(`document.documentElement.scrollWidth<=${width}+1`), `${nome} ${width} tem overflow`);
      if (nome !== "transferencia") { await esperar("[...document.images].some(i=>i.src.includes('/media/trello/') && i.complete && i.naturalWidth>0)"); }
      await capturar(`${nome}-${width}-${tema}`);
    }
  }
  assert.deepEqual(erros, []);
  console.log(JSON.stringify({ imagens, verificacoes: ["Fila real pelo navegador", "Pausar e retomar", "Recuperar falha de autorização", "Capas locais carregadas", "Credenciais não persistem", "Sem anexos duplicados", "Cinco tamanhos/temas sem overflow ou erros JS"] }));
} finally { globalThis.fetch = fetchReal; ws?.close(); chrome?.kill(); await app.encerrar(); }
