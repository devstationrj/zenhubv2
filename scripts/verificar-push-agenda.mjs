// QA visual do sino com demandas, do botao de avisos no celular e das demandas com
// prazo na agenda (26/10/2026). Banco temporario + Chrome headless; nao toca no banco local.
// node scripts/verificar-push-agenda.mjs
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "../test/apoio-web.js";
import * as quadros from "../backend/dominio/quadros.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { gerarChaves } from "../backend/integracoes/push.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-push-visual-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const chaves = gerarChaves();
const app = await subir({ env: { VAPID_PUBLIC_KEY: chaves.publicKey, VAPID_PRIVATE_KEY: chaves.privateKey }, config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
try {
  const hoje = hojeNoFuso(app.config.fuso);
  const ana = await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("matsui", "Marketing", { pessoa: "Matsui" });
  const nAna = app.navegador(); await nAna.entrar("ana"); await nAna.get("/");
  const nMat = app.navegador(); await nMat.entrar("matsui"); await nMat.get("/");
  const gravar = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  const quadro = await gravar.criarQuadro({ id: ana, username: "ana" }, "Campanhas");
  const lista = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao LIMIT 1", [quadro])).id;
  await gravar.definirMembro(quadro, (await app.banco.um("SELECT id FROM auth_user WHERE username = 'matsui'")).id, true);
  const criar = async (quem, titulo, prazo) => {
    await quem.get(`/demandas/cartoes/novo/?lista=${lista}&tipo=demanda`);
    assert.equal((await quem.post("/demandas/cartoes/novo/?tipo=demanda", { lista: String(lista), prioridade: "alta", titulo, prazo })).status, 302);
    return (await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ?", [titulo])).id;
  };
  const c1 = await criar(nMat, "Arte do carrossel de outubro", somarDias(hoje, 1));
  await criar(nMat, "Roteiro do reel", somarDias(hoje, 3));
  await criar(nAna, "Post do Dia das Mães", somarDias(hoje, 8));
  await nMat.post(`/demandas/cartoes/${c1}/comentarios/`, { texto: "Primeira versão pronta, dá uma olhada!" }, fundo);
  await nMat.post(`/demandas/cartoes/${c1}/responsavel/`, { conta: String(ana) }, fundo);

  const bin = process.env.CHROME_BIN || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "google-chrome");
  chrome = spawn(bin, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${path.join(pasta, "chrome")}`, "about:blank"], { windowsHide: true, stdio: ["ignore", "ignore", "pipe"] });
  const endereco = await new Promise((resolve, reject) => {
    let buf = "";
    chrome.stderr.on("data", (d) => { buf += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf); if (m) resolve(m[1]); });
    chrome.once("error", reject);
    setTimeout(() => reject(new Error("Chrome nao iniciou em 15 segundos")), 15000).unref();
  });
  ws = new WebSocket(endereco);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let numero = 0;
  const pedidos = new Map(), erros = [];
  ws.onmessage = ({ data }) => {
    const r = JSON.parse(data);
    if (r.method === "Runtime.exceptionThrown") erros.push(r.params.exceptionDetails.text);
    if (r.id) { const p = pedidos.get(r.id); pedidos.delete(r.id); r.error ? p.reject(r.error) : p.resolve(r.result); }
  };
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++numero; pedidos.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => cdp(method, params, sessionId);
  await call("Page.enable"); await call("Runtime.enable"); await call("Page.bringToFront");
  const evaluate = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  async function esperar(fn, mensagem) {
    for (let i = 0; i < 60; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); }
    throw new Error(mensagem);
  }
  async function navegar(caminho) {
    await call("Page.navigate", { url: app.base + caminho });
    await esperar(() => evaluate(`location.pathname === ${JSON.stringify(caminho.split("?")[0])} && document.readyState === "complete"`), `Pagina nao carregou: ${caminho}`);
    await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
  }
  async function foto(nome) {
    const img = await call("Page.captureScreenshot", { format: "png" });
    await writeFile(path.join(imagens, `${nome}.png`), Buffer.from(img.data, "base64"));
    assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), `overflow horizontal em ${nome}`);
  }
  for (const [name, value] of nAna.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });

  let n = 0;
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    for (const tema of ["dia", "noite"]) {
      await navegar("/agenda/?ver=mes");
      await evaluate(`localStorage.setItem('central-zen:tema', ${JSON.stringify(tema)})`);
      await navegar("/agenda/?ver=mes");
      assert.ok(await evaluate("document.querySelectorAll('.cartao-mini.tipo-demanda').length >= 2"), "as demandas no mes");
      assert.ok(await evaluate("!document.querySelector('.cartao-mini.tipo-demanda[data-arrastar]')"), "demanda nao se arrasta");
      await foto(`${++n}-agenda-mes-${width}-${tema}`);
      await navegar("/agenda/?ver=semana");
      await foto(`${++n}-agenda-semana-${width}-${tema}`);
      // A gaveta do sino: as demandas e o botao do celular.
      await navegar("/");
      await evaluate("document.querySelector('[data-gaveta=\"sino\"] [data-gaveta-abrir]').click()");
      await esperar(() => evaluate("!!document.querySelector('[data-gaveta=\"sino\"] .notif.tipo-demanda')"), "a demanda no sino");
      await esperar(() => evaluate("/Avisar neste aparelho|indispon/.test(document.querySelector('[data-push]')?.textContent || '')"), "o botao do celular");
      const textoBotao = await evaluate("document.querySelector('[data-push]').textContent");
      await foto(`${++n}-sino-${width}-${tema}`);
      if (n === 3) console.log(`botao do celular no Chrome headless (http): "${textoBotao.trim()}"`);
    }
  }
  assert.deepEqual(erros, [], "erros de JavaScript");
  console.log(`QA do sino, do push e da agenda passou: ${n} capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* ja fechado */ }
  chrome?.kill();
  await app.encerrar();
}
