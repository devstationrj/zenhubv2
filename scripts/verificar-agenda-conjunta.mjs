// QA da agenda: formulários reais, compartilhamento vivo e layouts desktop/mobile.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile, readdir } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "../test/apoio-web.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";
import { inserir } from "../backend/dominio/repositorio.js";
import { hojeNoFuso } from "../backend/dominio/tempo.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-agenda-visual-")), imagens = path.join(pasta, "imagens");
await mkdir(imagens); const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  const ids = {}, hoje = hojeNoFuso(app.config.fuso);
  for (const [login, nome] of [["ana", "Ana Lima"], ["bia", "Bia Costa"]]) {
    await app.criarConta(login, "Marketing", { pessoa: nome });
    ids[login] = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  }
  const marketing = (await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", membros: [ids.ana] })).id;
  const corporativo = (await salvarEquipe(app.banco, { nome: "Corporativo", cor: "verde", membros: [ids.bia] })).id;
  await salvarEquipe(app.banco, { nome: "Comercial e relacionamento com parceiros", cor: "roxo", membros: [] });
  await inserir(app.banco, "itemagenda", { titulo: "Planejamento da campanha de novembro", data: hoje, hora: "09:00", tipo: "reuniao", visibilidade: "equipe", equipe: marketing, responsavel: ids.ana });
  await inserir(app.banco, "itemagenda", { titulo: "Organizar minhas prioridades", data: hoje, hora: "08:00", tipo: "entrega", visibilidade: "pessoal", responsavel: ids.ana });
  const nAna = app.navegador(); await nAna.entrar("ana"); const nBia = app.navegador(); await nBia.entrar("bia");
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
    const ir = async (rota) => { await call("Page.navigate", { url: app.base + rota }); await esperar(`location.pathname === ${JSON.stringify(rota.split("?")[0])} && document.readyState === 'complete'`); await ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))"); };
    async function clicar(s) { await ev(`document.querySelector(${JSON.stringify(s)}).scrollIntoView({block:'center'})`); await ev("new Promise(r=>requestAnimationFrame(r))"); const p = await ev(`(() => {const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`); for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...p }); }
    const captura = async (nome) => writeFile(path.join(imagens, nome + ".png"), Buffer.from((await call("Page.captureScreenshot", { format: "png" })).data, "base64"));
    return { call, ev, esperar, ir, clicar, captura };
  }
  const ana = await navegador(nAna), bia = await navegador(nBia);
  for (const n of [ana, bia]) await n.call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const conjunta = `/agenda/?modo=conjunta&equipes=${marketing},${corporativo}&ver=lista`;
  await bia.ir(`/agenda/?modo=equipe&equipes=${corporativo}&ver=lista`);
  await ana.ir(`/agenda/nova/?modo=conjunta&equipes=${marketing},${corporativo}&data=${hoje}`);
  await ana.esperar("!!document.querySelector('[data-agenda-campo=conjunta]:not([hidden])')");
  assert.equal(await ana.ev(`document.querySelector('[name=equipes][value="${marketing}"]').checked && document.querySelector('[name=equipes][value="${corporativo}"]').checked`), true);
  await ana.ev("document.querySelector('[name=titulo]').value='Encontro das equipes'; document.querySelector('[name=hora]').value='14:00'");
  await ana.captura("novo-compromisso-conjunto-desktop");
  await ana.clicar('.form-acoes button[type=submit]');
  await ana.esperar("location.pathname==='/agenda/' && document.readyState==='complete'");
  await bia.esperar("document.querySelector('.agenda-lista')?.textContent.includes('Encontro das equipes')");
  const item = await app.banco.um("SELECT id FROM core_itemagenda WHERE titulo = 'Encontro das equipes'");
  assert.ok(item);
  await bia.captura("compromisso-chegou-outra-equipe");
  const telas = [
    ["conjunta-lista", conjunta], ["pessoal", "/agenda/?modo=pessoal&ver=lista"],
    ["da-equipe", `/agenda/?modo=equipe&equipes=${marketing}&ver=lista`],
    ["conjunta-mes", `/agenda/?modo=conjunta&equipes=${marketing},${corporativo}`],
    ["conjunta-semana", `/agenda/?modo=conjunta&equipes=${marketing},${corporativo}&ver=semana`],
    ["novo-conjunto", `/agenda/nova/?modo=conjunta&equipes=${marketing},${corporativo}`],
  ];
  for (const [width, height, tema] of (process.env.QA_RAPIDO ? [] : [[1440,1000,"noite"],[390,844,"noite"],[360,800,"dia"]])) {
    await ana.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    for (const [nome, caminho] of telas) {
      await ana.ir(caminho); await ana.ev(`localStorage.setItem('central-zen:tema',${JSON.stringify(tema)})`); await ana.ir(caminho);
      await ana.ev("new Promise(r=>setTimeout(r,150))");
      assert.ok(await ana.ev(`document.documentElement.scrollWidth <= ${width}+1`), `${nome} ${width}: overflow na página`);
      await ana.captura(`${nome}-${width}-${tema}`);
    }
    await ana.ir(conjunta); await ana.clicar(".agenda-escolher-equipes summary");
    await ana.captura(`seletor-equipes-${width}-${tema}`);
    assert.ok(await ana.ev(`document.documentElement.scrollWidth <= ${width}+1`));
  }
  // O seletor altera os calendários exibidos pelo formulário GET real.
  if (process.env.QA_RAPIDO) { await ana.ir(conjunta); await ana.clicar(".agenda-escolher-equipes summary"); }
  await ana.clicar(`.agenda-opcoes-equipes [name=equipes][value="${corporativo}"]`);
  await ana.clicar(".agenda-filtro-equipes button");
  await ana.esperar(`location.search.includes('equipes=${marketing}') && !location.search.includes('equipes=${corporativo}') && document.readyState==='complete'`);
  // A edição também preserva as equipes e permite retirar o compartilhamento.
  let retiradas;
  const recarregar = app.hub.recarregarContas.bind(app.hub);
  app.hub.recarregarContas = (ids, opcoes) => { retiradas = ids; return recarregar(ids, opcoes); };
  await bia.ir(`/agenda/${item.id}/`);
  for (let i = 0; i < 50 && !app.hub.temInteressados(`itemagenda:${item.id}`); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(app.hub.temInteressados(`itemagenda:${item.id}`), "detalhe da outra equipe está conectado ao SSE");
  await ana.ir(`/agenda/${item.id}/editar/`);
  await ana.esperar("!!document.querySelector('[data-agenda-campo=conjunta]:not([hidden])')");
  await ana.clicar(`[name=equipes][value="${corporativo}"]`);
  assert.equal(await ana.ev(`document.querySelector('[name=equipes][value="${corporativo}"]').checked`), false, "clique desmarca a equipe no formulário");
  await ana.clicar(".form-acoes button[type=submit]");
  await ana.esperar("location.pathname==='/agenda/' && document.readyState==='complete'");
  assert.deepEqual((await app.banco.consultar("SELECT equipe_id FROM core_agendaequipe WHERE item_id = ?", [item.id])).map((e) => e.equipe_id), [marketing], "edição retirou a equipe escolhida");
  assert.equal((await nBia.get(`/agenda/${item.id}/`)).status, 404, "rota deixa de aceitar a equipe retirada");
  assert.ok(retiradas?.includes((await app.banco.um("SELECT id FROM auth_user WHERE username = 'bia'")).id), "conta retirada recebeu o recarregamento");
  try { await bia.esperar("document.body.textContent.includes('Não achei o que você procurava.')"); }
  catch (erro) { console.log(JSON.stringify({ url: await bia.ev("location.href"), texto: await bia.ev("document.querySelector('main')?.textContent"), retiradas })); throw erro; }
  await bia.captura("revogacao-sessao-aberta");
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_itemagenda WHERE titulo = 'Encontro das equipes'")).n, 1);
  assert.deepEqual(erros, []);
  console.log(JSON.stringify({ imagens, capturas: (await readdir(imagens)).length, verificacoes: ["Criar conjunto pelo formulário real", "Atualizar a agenda de outra equipe por SSE", "Filtrar equipes com o mouse", "Revogar detalhe aberto por SSE", "Compromisso único", process.env.QA_RAPIDO ? "Fluxo rápido" : "Seis telas em desktop e celulares, nos dois temas, sem overflow ou erros JS"] }));
} finally { ws?.close(); chrome?.kill(); await app.encerrar(); }
