// QA do seletor de cor (05/11/2026): o painel no cadastro de cor (mapa, régua, básicas,
// personalizadas), o painel que abre na bolinha "Outra cor" do formulário da equipe, a
// cor salva na paleta, o botão Excluir da Administração e o perfil da conta sem equipe.
// Chrome headless com banco temporário e contas fictícias: não toca no local.
//
//   node scripts/verificar-seletor-cor.mjs

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "../test/apoio-web.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-seletor-cor-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  await app.criarConta("ale", "Administracao", { pessoa: "Alessandro", superusuario: true });
  await app.criarConta("thais", "Marketing", { pessoa: "Thais" });
  await app.criarConta("solta", "Marketing", { pessoa: "Pessoa Solta" });
  const equipe = await app.equipeDeTeste("Marketing", ["ale", "thais"]);
  const ale = app.navegador(); await ale.entrar("ale");
  const solta = app.navegador(); await solta.entrar("solta");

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
    if (r.method === "Runtime.exceptionThrown") erros.push(r.params.exceptionDetails.text + " " + (r.params.exceptionDetails.exception?.description || ""));
    if (r.id) { const p = pedidos.get(r.id); pedidos.delete(r.id); r.error ? p.reject(r.error) : p.resolve(r.result); }
  };
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++numero; pedidos.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pedidos.has(id)) { pedidos.delete(id); reject(new Error(`CDP sem resposta: ${method}`)); } }, 20000).unref();
  });
  const passo = (t) => process.stderr.write(`[qa] ${t}\n`);

  async function sessao(navegador) {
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
      for (let i = 0; i < 80; i++) { if (await fn()) return; await new Promise((r) => setTimeout(r, 100)); }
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
    const tamanho = (largura, altura, movel = false) => call("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: movel });
    const tema = (t) => evaluate(`localStorage.setItem("central-zen:tema", ${JSON.stringify(t)}); document.documentElement.setAttribute("data-tema", ${JSON.stringify(t)}); true`);
    const ponto = (seletor, fx = 0.5, fy = 0.5) => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(seletor)}).getBoundingClientRect(); return { x: r.left + r.width * ${fx}, y: r.top + r.height * ${fy} }; })()`);
    const mouse = (type, x, y) => call("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    async function clicar(seletor, fx = 0.5, fy = 0.5) {
      const p = await ponto(seletor, fx, fy);
      await mouse("mousePressed", p.x, p.y); await mouse("mouseReleased", p.x, p.y);
      await evaluate("new Promise(r => requestAnimationFrame(r))");
    }
    for (const [name, value] of navegador.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
    return { call, evaluate, esperar, navegar, foto, tamanho, tema, ponto, mouse, clicar };
  }

  // ------------------------------------------------- o cadastro de cor: painel aberto
  const adm = await sessao(ale);
  await adm.tamanho(1440, 900);
  await adm.navegar("/cadastro/cor/novo/");
  assert.ok(await adm.evaluate("!!document.querySelector('[data-seletor-cor] .seletor-cor-mapa')"), "o painel foi montado");
  assert.ok(await adm.evaluate("document.querySelector('[data-seletor-cor] input[name=hex]').readOnly"), "o hex nao se digita");
  assert.equal(await adm.evaluate("document.querySelectorAll('.seletor-cor-basicas .seletor-cor-amostra').length"), 48);
  // Arrasta no mapa (canto superior esquerdo = vermelho saturado) e na regua (brilho cheio).
  const a = await adm.ponto("[data-seletor-cor] .seletor-cor-mapa", 0.02, 0.02);
  await adm.mouse("mousePressed", a.x, a.y); await adm.mouse("mouseMoved", a.x + 1, a.y); await adm.mouse("mouseReleased", a.x + 1, a.y);
  const b = await adm.ponto("[data-seletor-cor] .seletor-cor-brilho", 0.5, 0.02);
  await adm.mouse("mousePressed", b.x, b.y); await adm.mouse("mouseReleased", b.x, b.y);
  const hexMapa = await adm.evaluate("document.querySelector('[data-seletor-cor] input[name=hex]').value");
  assert.match(hexMapa, /^#[0-9A-F]{6}$/);
  const rgb = parseInt(hexMapa.slice(1), 16);
  assert.ok((rgb >> 16) > 230 && ((rgb >> 8) & 255) < 60 && (rgb & 255) < 60, `vermelho no canto: ${hexMapa}`);
  passo("01-cor-novo-dia " + hexMapa);
  await adm.foto("01-cor-novo-dia");
  // Clica numa cor basica (a azul pura, #0000FF) e salva: a cor entra na paleta com esse hex.
  await adm.clicar(".seletor-cor-basicas .seletor-cor-amostra[data-hex='#0000FF']");
  assert.equal(await adm.evaluate("document.querySelector('[data-seletor-cor] input[name=hex]').value"), "#0000FF");
  assert.equal(await adm.evaluate("document.querySelector('.seletor-cor-canal input').value"), "0");
  await adm.evaluate("document.querySelector('input[name=nome]').value = 'Azul puro'; true");
  await adm.tema("noite"); await adm.foto("02-cor-novo-noite"); await adm.tema("dia");
  await adm.evaluate("document.querySelector('form.formulario, main form').requestSubmit(); true");
  await adm.esperar(() => adm.evaluate("location.pathname !== '/cadastro/cor/novo/'"), "nao salvou a cor");
  const cor = await app.banco.um("SELECT * FROM core_cor WHERE nome = 'Azul puro'");
  assert.equal(cor?.hex, "#0000FF");

  // ------------------------------------------------- a bolinha "Outra cor" abre o painel
  await adm.navegar(`/administracao/equipes/${equipe}/editar/`);
  assert.ok(await adm.evaluate("document.querySelector('.seletor-cor-dobravel').hidden"), "o painel comeca fechado");
  assert.ok(await adm.evaluate("document.querySelector('.seletor-cor-personalizadas [data-hex=\"#0000FF\"]') !== null"), "a cor da paleta aparece nas personalizadas");
  await adm.clicar("[data-paleta-amostra]");
  assert.ok(await adm.evaluate("!document.querySelector('.seletor-cor-dobravel').hidden"), "abriu");
  assert.ok(await adm.evaluate("document.querySelector('.paleta-outra input[type=radio]').checked"), "marcou outra cor");
  await adm.clicar(".seletor-cor-dobravel .seletor-cor-basicas .seletor-cor-amostra[data-hex='#008080']");
  assert.equal(await adm.evaluate("document.querySelector('[data-paleta-cor]').value"), "#008080");
  passo("03-equipe-outra-cor");
  await adm.foto("03-equipe-outra-cor");
  await adm.evaluate("document.querySelector('main form').requestSubmit(); true");
  await adm.esperar(() => adm.evaluate("!location.pathname.endsWith('/editar/')"), "nao salvou a equipe");
  const criada = await app.banco.um("SELECT id FROM core_cor WHERE hex = '#008080'");
  assert.ok(criada, "a cor escolhida virou cor da paleta");
  assert.equal((await app.banco.um("SELECT cor FROM core_equipe WHERE id = ?", [equipe])).cor, `p${criada.id}`);
  // Escolher uma bolinha fixa fecha o painel.
  await adm.navegar(`/administracao/equipes/${equipe}/editar/`);
  await adm.clicar("[data-paleta-amostra]");
  await adm.clicar(".paleta-opcao.cor-azul .paleta-bolinha");
  assert.ok(await adm.evaluate("document.querySelector('.seletor-cor-dobravel').hidden"), "fechou ao escolher uma fixa");

  // Celular.
  await adm.tamanho(390, 844, true);
  await adm.navegar("/cadastro/cor/novo/");
  passo("04-cor-novo-celular");
  await adm.foto("04-cor-novo-celular");
  await adm.tamanho(1440, 900);

  // ------------------------------------------------- Administracao: o botao Excluir
  await adm.navegar("/administracao/");
  // O React troca o link de excluir por um botao com a janela de confirmacao (acoes.jsx).
  await adm.esperar(() => adm.evaluate("[...document.querySelectorAll('table button')].some(b => (b.getAttribute('aria-label') || '').startsWith('Excluir '))"), "o Excluir de pessoa esta na lista");
  await adm.foto("05-administracao-excluir");

  // ------------------------------------------------- conta sem equipe: so o perfil
  const sem = await sessao(solta);
  await sem.tamanho(1440, 900);
  await sem.call("Page.navigate", { url: app.base + "/" });
  await sem.esperar(() => sem.evaluate("location.pathname === '/contas/perfil/' && document.readyState === 'complete'"), "a raiz nao caiu no perfil");
  assert.ok(await sem.evaluate("document.body.textContent.includes('ainda não está em uma equipe')"));
  assert.equal(await sem.evaluate("document.querySelectorAll('.navtopo-abas .aba').length"), 0, "sem aba no menu");
  passo("06-sem-equipe-perfil");
  await sem.foto("06-sem-equipe-perfil");

  assert.deepEqual(erros, [], "erros de JavaScript");
  console.log(`OK: seletor de cor, bolinha Outra cor, Excluir e conta sem equipe conferidos. Capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* nada */ }
  chrome?.kill();
  await app.encerrar();
}
