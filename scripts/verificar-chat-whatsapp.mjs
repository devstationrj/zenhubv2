// QA visual do chat no jeito do WhatsApp (26/10/2026): lista so com conversas
// comecadas, fixar no topo, etiqueta "nova", busca que acha a equipe e cada pessoa
// dela, perfil da pessoa e o fundo azul da conversa — nos dois temas e no celular.
// Sobe um banco temporario e um Chrome headless; nao toca no banco local.
// node scripts/verificar-chat-whatsapp.mjs (CHROME_BIN pode indicar outro Chrome).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "../test/apoio-web.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-chat-visual-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
try {
  await liberarAba(app.banco, "chat", true);
  await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  const matsui = await app.criarConta("matsui", "Marketing", { pessoa: "Matsui" });
  const alessandro = await app.criarConta("alessandro", "Administracao", { pessoa: "Alessandro" });
  await app.criarConta("thais", "Marketing", { pessoa: "Thais" });
  await app.criarConta("max", "Diretoria", { pessoa: "Max" });
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  await app.banco.executar("UPDATE core_responsavel SET area = 'Diretor comercial', bio = 'Cuido das parcerias e dos números.' WHERE nome = 'Alessandro'");
  await app.banco.executar("UPDATE auth_user SET email = 'alessandro@exemplo.com' WHERE username = 'alessandro'");
  await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", descricao: "", lider: await pessoa("Ana Lima"), membros: [await pessoa("Matsui"), await pessoa("Thais")] });
  await salvarEquipe(app.banco, { nome: "Corporativo", cor: "laranja", descricao: "", lider: await pessoa("Alessandro"), membros: [await pessoa("Max")] });

  const ana = app.navegador(); await ana.entrar("ana");
  const ale = app.navegador(); await ale.entrar("alessandro");
  const mat = app.navegador(); await mat.entrar("matsui");
  await ana.get("/chat/1/");
  const direta = Number(/\/chat\/(\d+)\//.exec((await ana.post(`/chat/com/${matsui}/`)).local)[1]);
  await ana.post(`/chat/${direta}/enviar/`, { texto: "Matsui, o cartão da campanha já foi?" }, fundo);
  await mat.get(`/chat/${direta}/`);
  await mat.post(`/chat/${direta}/enviar/`, { texto: "Foi sim! Mandei ontem à noite 🚀" }, fundo);
  await ana.post("/chat/1/enviar/", { texto: "Bom dia, pessoal!" }, fundo);
  const doMarketing = (await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = (SELECT id FROM core_equipe WHERE nome = 'Marketing')")).id;
  await ana.get(`/chat/${doMarketing}/`);
  await ana.post(`/chat/${doMarketing}/enviar/`, { texto: "Reunião às 15h" }, fundo);
  await ana.post("/chat/1/fixar/", {}, fundo);
  // O Alessandro procura a Ana: para ela, a conversa e "nova".
  await ale.get("/chat/1/");
  const novaDoAle = Number(/\/chat\/(\d+)\//.exec((await ale.post(`/chat/com/${(await app.banco.um("SELECT id FROM auth_user WHERE username = 'ana'")).id}/`)).local)[1]);
  await ale.post(`/chat/${novaDoAle}/enviar/`, { texto: "tudo show" }, fundo);

  const lista = (await ana.get(`/chat/${direta}/?parcial=lista`)).texto;
  assert.match(lista, /data-secao="fixadas"[\s\S]*data-nome="geral"/, "Geral fixada");
  assert.match(lista, /chat-etiqueta-nova">nova/, "a conversa do Alessandro e nova");
  assert.ok(!lista.split("data-chat-diretorio")[0].includes("Thais"), "Thais (sem conversa) fica so no diretorio");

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
  await call("Page.enable"); await call("Runtime.enable");
  await call("Page.bringToFront"); // a aba precisa estar visivel: em segundo plano o tempo real nao mostra avisos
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
    assert.ok(await evaluate("!document.title.includes('Erro') && !document.title.includes('Não encontrado')"), caminho);
    await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
  }
  async function foto(nome) {
    const img = await call("Page.captureScreenshot", { format: "png" });
    await writeFile(path.join(imagens, `${nome}.png`), Buffer.from(img.data, "base64"));
    assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), `overflow horizontal em ${nome}`);
  }
  for (const [name, value] of ana.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });

  let n = 0;
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    for (const tema of ["dia", "noite"]) {
      await navegar(`/chat/${direta}/`);
      await evaluate(`localStorage.setItem('central-zen:tema', ${JSON.stringify(tema)})`);
      await navegar(`/chat/${direta}/`);
      const fundoConversa = await evaluate("getComputedStyle(document.querySelector('.chat-mensagens')).backgroundColor");
      assert.equal(fundoConversa, tema === "dia" ? "rgb(219, 231, 248)" : "rgb(21, 33, 58)", `fundo azul no tema ${tema}`);
      assert.ok(await evaluate("document.querySelector('[data-chat-diretorio]').hidden"), "o diretorio comeca escondido");
      assert.ok(await evaluate("!!document.querySelector('[data-secao=\"fixadas\"] [data-nome=\"geral\"] .chat-fixada')"), "a Geral fixada com alfinete");
      assert.ok(await evaluate("!!document.querySelector('[data-secao=\"conversas\"] .chat-item.nova .chat-etiqueta-nova')"), "a conversa nova com etiqueta");
      if (width < 900) {
        await foto(`${++n}-conversa-${width}-${tema}`);
        const alturaConversa = await evaluate("document.querySelector('.chat').getBoundingClientRect().height / window.innerHeight");
        assert.ok(alturaConversa > 0.8, `no celular o chat ocupa a tela toda (${Math.round(alturaConversa * 100)}%)`);
        await evaluate("document.querySelector('[data-chat-abrir-lista]').click()");
      }
      await foto(`${++n}-lista-${width}-${tema}`); // a lista: fixadas + conversas
      // A busca: "marketing" acha a equipe e cada pessoa dela (Ana e a propria; Matsui e Thais aparecem).
      await evaluate(`(() => { const b = document.querySelector('[data-chat-busca]'); b.value = 'marketing'; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      const visiveis = await evaluate("Array.from(document.querySelectorAll('[data-chat-diretorio] [data-nome]:not([hidden])')).map(e => e.getAttribute('data-nome'))");
      assert.deepEqual(visiveis.sort(), ["marketing", "matsui", "thais"], "marketing: a equipe, o Matsui e a Thais");
      assert.ok(await evaluate("Array.from(document.querySelectorAll('[data-chat-conversas] > .chat-secao')).every(s => getComputedStyle(s).display === 'none')"), "as conversas somem durante a busca");
      await foto(`${++n}-busca-marketing-${width}-${tema}`);
      await evaluate(`(() => { const b = document.querySelector('[data-chat-busca]'); b.value = 'ale'; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-chat-diretorio] [data-nome]:not([hidden])')).map(e => e.getAttribute('data-nome'))"), ["alessandro"]);
      await evaluate(`(() => { const b = document.querySelector('[data-chat-busca]'); b.value = ''; b.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      assert.ok(await evaluate("document.querySelector('[data-chat-diretorio]').hidden"), "limpou: o diretorio some");
      // O perfil.
      await navegar(`/chat/pessoas/${alessandro}/`);
      assert.ok(await evaluate("document.body.textContent.includes('Diretor comercial') && document.body.textContent.includes('Cuido das parcerias') && document.body.textContent.includes('alessandro@exemplo.com')"));
      await foto(`${++n}-perfil-${width}-${tema}`);
    }
  }
  // Fixar pelo menu, com o JavaScript: a conversa sobe para Fixadas sem recarregar.
  await call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await navegar(`/chat/${direta}/`);
  await evaluate(`document.querySelector('[data-conversa-item="${direta}"] [data-chat-fixar] button').click()`);
  await esperar(() => evaluate(`!!document.querySelector('[data-secao="fixadas"] [data-conversa-item="${direta}"]')`), "a conversa com o Matsui nao subiu para Fixadas");
  await foto(`${++n}-fixou-pelo-menu-1440-noite`);
  // Chegou mensagem nova de outra conversa: ela sobe para o topo das Conversas e pisca; o aviso aparece.
  await ale.post(`/chat/${novaDoAle}/enviar/`, { texto: "viu minha mensagem?" }, fundo);
  const estado = () => evaluate(`JSON.stringify({ primeira: document.querySelector('[data-secao="conversas"] [data-conversa-item]')?.getAttribute('data-conversa-item'), classes: Array.from(document.querySelectorAll('[data-conversa-item="${novaDoAle}"]')).map(e => e.className + '|' + e.getAttribute('data-novas')), avisos: document.querySelectorAll('.aviso-vivo').length, assunto: document.querySelector('.chat-lista-vivo').getAttribute('data-vivo-assunto') })`);
  try {
    await esperar(() => evaluate(`document.querySelector('[data-secao="conversas"] [data-conversa-item]')?.getAttribute('data-conversa-item') === "${novaDoAle}" && document.querySelector('[data-conversa-item="${novaDoAle}"]').classList.contains('chegou')`), "a conversa com mensagem nova nao subiu");
  } catch (e) { throw new Error(e.message + " " + await estado() + " visibilidade=" + await evaluate("document.visibilityState")); }
  await esperar(() => evaluate("!!document.querySelector('.aviso-vivo') && document.querySelector('.aviso-vivo').textContent.includes('Alessandro: viu minha mensagem?')"), "o aviso de mensagem nova nao apareceu");
  await foto(`${++n}-mensagem-nova-sobe-1440-noite`);
  // Sem erros de JavaScript.
  assert.deepEqual(erros, [], "erros de JavaScript");
  console.log(`QA do chat no jeito do WhatsApp passou: ${n} capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* ja fechado */ }
  chrome?.kill();
  await app.encerrar();
}
