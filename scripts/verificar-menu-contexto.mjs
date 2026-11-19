// QA do botão direito no quadro das Demandas (18/11/2026): o menu do cartão (abrir, editar,
// duplicar, trocar a cor, concluir, mover de lista, arquivar, excluir) e o da coluna (adicionar cartão e as opções
// do ⋯), para quem edita; quem só vê recebe "Abrir" no cartão e o menu do navegador na coluna.
// E o da Agenda (mês, semana e lista): abrir, editar, duplicar, trocar o tipo e excluir.
// Chrome headless com banco temporário e contas fictícias: não toca no local.
//
//   node scripts/verificar-menu-contexto.mjs

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { criarGravacoesDosQuadros } from "../backend/dominio/quadros.js";
import * as repositorio from "../backend/dominio/repositorio.js";
import { hojeNoFuso } from "../backend/dominio/tempo.js";
import { subir } from "../test/apoio-web.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-menu-contexto-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  const idAna = await app.criarConta("ana", "Marketing", { pessoa: "Ana Dona" });
  const idLeo = await app.criarConta("leo", "Marketing", { pessoa: "Leo Leitor" });
  const g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  const quadro = await g.criarQuadro({ id: idAna }, "Botão direito");
  await app.banco.inserir("core_quadromembro", { quadro_id: quadro, usuario_id: idLeo, pode_editar: 0 });
  const listas = await app.banco.consultar("SELECT id, nome FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [quadro]);
  const [aFazer, fazendo, feito] = listas.map((l) => l.id);
  const ana = app.navegador(); await ana.entrar("ana");
  const leo = app.navegador(); await leo.entrar("leo");
  await ana.get(`/demandas/${quadro}/`);
  for (const titulo of ["Roteiro do vídeo", "Arte da capa"]) {
    await ana.post("/demandas/cartoes/novo/", { lista: aFazer, titulo, prioridade: "media" });
  }
  const cartao = (await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ?", ["Roteiro do vídeo"])).id;
  const doCartao = () => app.banco.um("SELECT lista_id, concluida, arquivado FROM core_cartao WHERE id = ?", [cartao]);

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
    }
    const tema = (t) => evaluate(`localStorage.setItem("central-zen:tema", ${JSON.stringify(t)}); document.documentElement.setAttribute("data-tema", ${JSON.stringify(t)}); true`);
    /** Botão direito no meio do elemento. Devolve se o menu do Zen Plus tomou o clique. */
    const direito = (seletor) => evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(seletor)});
      const r = el.getBoundingClientRect();
      const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + Math.min(r.width / 2, 60), clientY: r.top + Math.min(r.height / 2, 20), button: 2 });
      el.dispatchEvent(e);
      return e.defaultPrevented;
    })()`);
    const itens = () => evaluate(`[...document.querySelectorAll(".menu-contexto .menu-contexto-item")].map(i => i.textContent)`);
    const cores = () => evaluate(`[...document.querySelectorAll(".menu-contexto .menu-contexto-cor")].map(i => ({ nome: i.title, atual: i.getAttribute("aria-current") === "true", fundo: getComputedStyle(i).backgroundColor }))`);
    const pintar = (nome) => evaluate(`(() => { const i = [...document.querySelectorAll(".menu-contexto .menu-contexto-cor")].find(i => i.title === ${JSON.stringify(nome)}); if (!i) return false; i.click(); return true; })()`);
    const escolher = (rotulo) => evaluate(`(() => { const i = [...document.querySelectorAll(".menu-contexto [role=menuitem]")].find(i => i.textContent === ${JSON.stringify(rotulo)}); if (!i) return false; i.click(); return true; })()`);
    for (const [name, value] of navegador.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
    await call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    return { call, evaluate, esperar, navegar, foto, tema, direito, itens, escolher, cores, pintar };
  }

  // ------------------------------------------------------------ quem edita: o cartão
  const t = await sessao(ana);
  const C = `[data-cartao="${cartao}"]`;
  await t.navegar(`/demandas/${quadro}/`);
  assert.equal(await t.direito(C), true, "o menu do Zen Plus abre no cartão");
  assert.deepEqual(await t.itens(), ["Abrir", "Abrir em nova aba", "Editar", "Duplicar", "Concluir", "Mover para Fazendo", "Mover para Feito", "Arquivar", "Excluir…"]);
  // A fileira de cores: as oito do cartão, cada bolinha com a sua cor, e a atual marcada.
  const bolinhas = await t.cores();
  assert.deepEqual(bolinhas.map((b) => b.nome), ["Amarelo", "Laranja", "Ciano", "Verde", "Azul", "Rosa", "Roxo", "Cinza"]);
  assert.deepEqual(bolinhas.filter((b) => b.atual).map((b) => b.nome), ["Amarelo"], "a cor de agora vem marcada");
  assert.equal(new Set(bolinhas.map((b) => b.fundo)).size, 8, `cada bolinha tem a sua cor: ${JSON.stringify(bolinhas.map((b) => b.fundo))}`);
  assert.equal(await t.evaluate(`document.querySelectorAll(".menu-contexto").length`), 1);
  assert.ok(await t.evaluate(`(() => { const r = document.querySelector(".menu-contexto").getBoundingClientRect(); return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })()`), "o menu cabe na tela");
  passo("01-cartao-dia"); await t.foto("01-cartao-dia");
  await t.tema("noite"); await t.foto("02-cartao-noite"); await t.tema("dia");

  // Esc fecha sem fazer nada; abrir de novo deixa uma janela só.
  await t.call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.equal(await t.evaluate(`document.querySelectorAll(".menu-contexto").length`), 0, "Esc fecha");
  await t.direito(C); await t.direito(C);
  assert.equal(await t.evaluate(`document.querySelectorAll(".menu-contexto").length`), 1, "uma janela por vez");

  // Trocar a cor: grava e o cartão muda de classe sem recarregar a página.
  await t.evaluate("window.__mesmaPagina = true");
  assert.ok(await t.pintar("Roxo"));
  await t.esperar(async () => (await app.banco.um("SELECT cor FROM core_cartao WHERE id = ?", [cartao])).cor === "roxo", "nao trocou a cor no banco");
  await t.esperar(() => t.evaluate(`document.querySelector('${C}.cor-roxo') !== null`), "o cartão não mudou de cor na tela");
  await t.direito(C);
  assert.deepEqual((await t.cores()).filter((b) => b.atual).map((b) => b.nome), ["Roxo"]);
  passo("trocou a cor");

  // Duplicar: a cópia nasce logo abaixo, com a mesma cor, e o original fica como estava.
  assert.ok(await t.escolher("Duplicar"));
  await t.esperar(async () => Boolean(await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ?", ["Roteiro do vídeo (cópia)"])), "nao duplicou");
  const copia = (await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ?", ["Roteiro do vídeo (cópia)"])).id;
  await t.esperar(() => t.evaluate(`document.querySelector('${C}')?.nextElementSibling?.getAttribute("data-cartao") === "${copia}"`), "a cópia não apareceu logo abaixo");
  assert.ok(await t.evaluate(`document.querySelector('[data-cartao="${copia}"]').classList.contains("cor-roxo")`), "a cópia leva a cor");
  passo("duplicou"); await t.foto("02b-duplicado");
  await t.direito(C);

  // Mover para Fazendo: grava e o cartão aparece na outra coluna sem recarregar a página.
  assert.ok(await t.escolher("Mover para Fazendo"));
  await t.esperar(async () => (await doCartao()).lista_id === fazendo, "nao moveu no banco");
  await t.esperar(() => t.evaluate(`document.querySelector('[data-lista="${fazendo}"] ${C}') !== null`), "o cartão não apareceu em Fazendo");
  assert.equal(await t.evaluate("window.__mesmaPagina === true"), true, "a página não recarregou");
  passo("movido para Fazendo");

  // Concluir: vai para o topo de Feito e o menu passa a oferecer Reabrir.
  await t.direito(C);
  assert.ok((await t.itens()).includes("Mover para A fazer"), "as listas do menu acompanham onde o cartão está");
  assert.ok(await t.escolher("Concluir"));
  await t.esperar(async () => Number((await doCartao()).concluida) === 1, "nao concluiu");
  await t.esperar(() => t.evaluate(`document.querySelector('[data-lista="${feito}"] ${C}.concluida') !== null`), "o cartão não foi para Feito");
  await t.direito(C);
  assert.ok((await t.itens()).includes("Reabrir"));
  assert.ok(await t.escolher("Reabrir"));
  await t.esperar(async () => Number((await doCartao()).concluida) === 0, "nao reabriu");
  passo("concluiu e reabriu");

  // Excluir… só abre a confirmação: o cartão continua lá.
  await t.esperar(() => t.evaluate(`document.querySelector('${C}:not(.concluida)') !== null`), "o cartão reaberto não voltou");
  await t.direito(C);
  assert.ok(await t.escolher("Excluir…"));
  await t.esperar(() => t.evaluate(`location.pathname === "/demandas/cartoes/${cartao}/excluir/" && document.readyState === "complete"`), "não abriu a confirmação");
  assert.ok(await doCartao(), "nada some com um clique");
  passo("excluir pede confirmação");

  // Arquivar: sai do quadro (os arquivados ficam no filtro próprio).
  await t.navegar(`/demandas/${quadro}/`);
  await t.direito(C);
  assert.ok(await t.escolher("Arquivar"));
  await t.esperar(async () => Number((await doCartao()).arquivado) === 1, "nao arquivou");
  await t.esperar(() => t.evaluate(`document.querySelector('${C}') === null`), "o arquivado continuou no quadro");
  passo("arquivou");

  // ------------------------------------------------------------- quem edita: a coluna
  const L = `[data-lista="${aFazer}"] header h3`;
  assert.equal(await t.direito(L), true, "o menu abre na coluna");
  const daLista = await t.itens();
  for (const esperado of ["Adicionar cartão", "Arquivar lista", "Renomear", "Para a direita", "Excluir lista…"]) {
    assert.ok(daLista.includes(esperado), `falta "${esperado}" em ${JSON.stringify(daLista)}`);
  }
  assert.equal(new Set(daLista).size, daLista.length, `item repetido: ${JSON.stringify(daLista)}`);
  assert.ok(!daLista.includes("Para a esquerda"), "a primeira coluna não vai para a esquerda");
  passo("03-lista-dia"); await t.foto("03-lista-dia");

  assert.ok(await t.escolher("Adicionar cartão"));
  assert.ok(await t.evaluate(`document.querySelector('[data-lista="${aFazer}"] details.lista-criar').open && document.activeElement.tagName === "TEXTAREA"`), "abriu o campo já com o cursor");
  // Dentro do campo de texto vale o menu do navegador (colar, corrigir).
  assert.equal(await t.direito(`[data-lista="${aFazer}"] details.lista-criar textarea`), false, "no campo, o menu nativo");

  await t.direito(L);
  assert.ok(await t.escolher("Para a direita"));
  await t.esperar(async () => (await app.banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [quadro]))[1].id === aFazer, "a coluna não mudou de lugar");
  await t.esperar(() => t.evaluate(`location.pathname === "/demandas/${quadro}/" && document.readyState === "complete" && document.querySelectorAll("[data-lista]")[1]?.getAttribute("data-lista") === "${aFazer}"`), "a tela não mostrou a nova ordem");
  passo("coluna para a direita");

  // Excluir lista… só abre a confirmação; a lista continua lá.
  await t.direito(L);
  assert.ok(await t.escolher("Excluir lista…"), `sem "Excluir lista…": ${JSON.stringify(await t.itens())}`);
  await t.esperar(() => t.evaluate(`location.pathname === "/demandas/listas/${aFazer}/excluir/" && document.readyState === "complete"`), "não abriu a confirmação da lista");
  assert.ok(await app.banco.um("SELECT id FROM core_lista WHERE id = ?", [aFazer]), "a lista não some com um clique");
  await t.foto("04-lista-excluir-confirma");
  passo("excluir lista pede confirmação");

  // --------------------------------------------------------------------- quem só vê
  const v = await sessao(leo);
  const outro = (await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ?", ["Arte da capa"])).id;
  await v.navegar(`/demandas/${quadro}/`);
  assert.equal(await v.direito(`[data-cartao="${outro}"]`), true);
  assert.deepEqual(await v.itens(), ["Abrir", "Abrir em nova aba"], "quem só vê só abre");
  assert.deepEqual(await v.cores(), [], "quem só vê não troca cor");
  await v.foto("05-leitor-cartao");
  assert.ok(await v.escolher("Abrir"));
  await v.esperar(() => v.evaluate(`location.pathname === "/demandas/cartoes/${outro}/"`), "Abrir não levou ao cartão");
  await v.navegar(`/demandas/${quadro}/`);
  assert.equal(await v.direito("[data-lista] header h3"), false, "na coluna de quem só vê, o menu do navegador");
  passo("leitor");

  // ------------------------------------------------------------------------ a agenda
  const pessoaAna = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [idAna])).id;
  const compromisso = await repositorio.inserir(app.banco, "itemagenda", { titulo: "Reunião de pauta", data: hojeNoFuso(app.config.fuso), hora: "10:00", tipo: "reuniao", visibilidade: "pessoal", responsavel: pessoaAna });
  const I = `[data-menu-contexto="agenda"][data-cartao="${compromisso}"]`;
  // As abas dividem os cookies do Chrome: a sessão do leitor ficou por cima da da Ana.
  for (const [name, value] of ana.cookies) await t.call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
  await t.call("Page.bringToFront"); // a aba do leitor ficou na frente; em segundo plano o Chrome pausa a tela
  await t.navegar("/agenda/");
  assert.equal(await t.direito(I), true, "o menu abre no item do mês");
  assert.deepEqual(await t.itens(), ["Abrir", "Abrir em nova aba", "Editar", "Duplicar", "Excluir…"]);
  const tipos = await t.cores();
  assert.deepEqual(tipos.map((b) => b.nome), ["Gravação", "Live", "Publicação", "Reunião", "Edição", "Entrega", "Evento"]);
  assert.deepEqual(tipos.filter((b) => b.atual).map((b) => b.nome), ["Reunião"]);
  assert.equal(new Set(tipos.map((b) => b.fundo)).size, 7, `cada tipo tem a sua cor: ${JSON.stringify(tipos.map((b) => b.fundo))}`);
  passo("06-agenda-mes"); await t.foto("06-agenda-mes");

  await t.evaluate("window.__mesmaPagina = true");
  assert.ok(await t.pintar("Live"));
  await t.esperar(async () => (await app.banco.um("SELECT tipo FROM core_itemagenda WHERE id = ?", [compromisso])).tipo === "live", "nao trocou o tipo");
  await t.esperar(() => t.evaluate(`document.querySelector('${I}.tipo-live') !== null`), "o item não mudou de cor na tela");
  assert.equal(await t.evaluate("window.__mesmaPagina === true"), true, "a agenda não recarregou");
  passo("agenda: trocou o tipo");

  await t.direito(I);
  assert.ok(await t.escolher("Duplicar"));
  await t.esperar(async () => Boolean(await app.banco.um("SELECT id FROM core_itemagenda WHERE titulo = ?", ["Reunião de pauta (cópia)"])), "nao duplicou o compromisso");
  const copiaAgenda = (await app.banco.um("SELECT id FROM core_itemagenda WHERE titulo = ?", ["Reunião de pauta (cópia)"])).id;
  await t.esperar(() => t.evaluate(`document.querySelector('[data-cartao="${copiaAgenda}"]') !== null`), "a cópia não apareceu no mês");
  passo("agenda: duplicou");

  // As outras duas visões têm o mesmo menu.
  for (const ver of ["semana", "lista"]) {
    await t.navegar(`/agenda/?ver=${ver}`);
    const alvo = ver === "lista" ? `[data-menu-contexto="agenda"][data-menu-duplicar="/agenda/${compromisso}/duplicar/"]` : I;
    assert.equal(await t.direito(alvo), true, `o menu abre na ${ver}`);
    assert.deepEqual(await t.itens(), ["Abrir", "Abrir em nova aba", "Editar", "Duplicar", "Excluir…"], ver);
    assert.equal((await t.cores()).length, 7, ver);
    await t.foto(`07-agenda-${ver}`);
  }
  // A demanda com prazo na agenda (só leitura) e o Excluir, que só abre a confirmação.
  await t.escolher("Excluir…");
  await t.esperar(() => t.evaluate(`location.pathname === "/agenda/${compromisso}/excluir/" && document.readyState === "complete"`), "não abriu a confirmação do item");
  assert.ok(await app.banco.um("SELECT id FROM core_itemagenda WHERE id = ?", [compromisso]), "o item não some com um clique");
  passo("agenda: semana, lista e excluir com confirmação");

  assert.deepEqual(erros, [], "erros de JavaScript");
  console.log(`OK: botão direito conferido no quadro (cartão e coluna, editor e leitor) e na agenda. Capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* nada */ }
  chrome?.kill();
  await app.encerrar();
}
