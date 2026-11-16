// QA real de áreas, CSV e gráficos; banco em memória, mídias e Chrome temporários.
// node scripts/verificar-areas-trabalho.mjs (CHROME_BIN permite outro Chrome).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as repo from "../backend/dominio/repositorio.js";
import { subir } from "../test/apoio-web.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-areas-visual-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const app = await subir({ equipeAutomatica: false, config: { pastaMidia: path.join(pasta, "media") } });
// A aba está em desenvolvimento (só a Administração vê): o QA confere a aba liberada.
await (await import("../backend/dominio/configuracao.js")).liberarAba(app.banco, "areas", true);
let chrome, ws;
try {
  const usuario = await app.criarConta("qa-areas", "Marketing", { pessoa: "Pessoa de teste" });
  const equipe = await app.equipeDeTeste("Marketing de teste", ["qa-areas"]);
  const navegador = app.navegador();
  await navegador.entrar("qa-areas");
  const campanhaLonga = `Campanha-${"resultado".repeat(24)}`;
  const csv = [
    "Data;Campanha;Status;Receita",
    `01/11/2026;${campanhaLonga};Concluído;1.000,25`,
    "02/11/2026;Campanha Beta;Concluído;2.000,50",
    "03/11/2026;Campanha Gama;Pendente;150,75",
    "04/11/2026;Campanha Delta;Concluído;250,15",
  ].join("\r\n");
  const arquivoCsv = path.join(pasta, "resultados.csv");
  await writeFile(arquivoCsv, csv, "utf8");

  const bin = process.env.CHROME_BIN || (process.platform === "win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : "google-chrome");
  chrome = spawn(bin, ["--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0", `--user-data-dir=${path.join(pasta, "chrome")}`, "about:blank"], {
    windowsHide: true, stdio: ["ignore", "ignore", "pipe"],
  });
  const endereco = await new Promise((resolve, reject) => {
    let saida = "";
    chrome.stderr.on("data", (d) => { saida += d; const m = /DevTools listening on (ws:\/\/\S+)/.exec(saida); if (m) resolve(m[1]); });
    chrome.once("error", reject);
    setTimeout(() => reject(new Error("Chrome não iniciou em 15 segundos.")), 15000).unref();
  });
  ws = new WebSocket(endereco);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let numero = 0, capturas = 0, carregamentos = 0, conexoesSse = 0;
  const pedidos = new Map(), erros = [];
  ws.onmessage = ({ data }) => {
    const r = JSON.parse(data);
    if (r.method === "Page.loadEventFired") carregamentos++;
    if (r.method === "Network.responseReceived" && r.params.type === "EventSource" && r.params.response.status === 200) conexoesSse++;
    if (r.method === "Runtime.exceptionThrown") erros.push(r.params.exceptionDetails.exception?.description || r.params.exceptionDetails.text);
    if (!r.id) return;
    const p = pedidos.get(r.id);
    if (!p) return;
    pedidos.delete(r.id);
    if (r.error) p.reject(new Error(JSON.stringify(r.error))); else p.resolve(r.result);
  };
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++numero;
    pedidos.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    setTimeout(() => { if (pedidos.delete(id)) reject(new Error(`CDP sem resposta: ${method}`)); }, 20000).unref();
  });
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => cdp(method, params, sessionId);
  await call("Page.enable");
  await call("Runtime.enable");
  await call("Network.enable");
  await call("Page.bringToFront");
  for (const [name, value] of navegador.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
  const evaluate = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
  async function esperar(fn, mensagem) {
    for (let i = 0; i < 100; i++) { if (await fn()) return; await pausa(100); }
    throw new Error(mensagem);
  }
  const pronto = () => evaluate("document.readyState === 'complete'");
  async function navegar(caminho) {
    const antes = carregamentos;
    await call("Page.navigate", { url: app.base + caminho });
    await esperar(() => carregamentos > antes && evaluate(`location.pathname === ${JSON.stringify(caminho.split("?")[0])} && document.readyState === 'complete'`), `Não abriu ${caminho}`);
    assert.ok(await evaluate("!document.title.includes('Não encontrado') && !document.title.includes('Algo deu errado')"), caminho);
    await evaluate("document.fonts.ready.then(() => true)");
  }
  async function tamanho(width, height = 900) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
  }
  async function foto(nome) {
    await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
    assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), `Overflow horizontal: ${nome}`);
    const img = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    await writeFile(path.join(imagens, `${++capturas}-${nome}.png`), Buffer.from(img.data, "base64"));
    process.stderr.write(`[qa] ${nome}\n`);
  }
  async function preencher(valores, seletor = ".form-pagina") {
    await evaluate(`(() => { const f = document.querySelector(${JSON.stringify(seletor)}); for (const [nome, valor] of Object.entries(${JSON.stringify(valores)})) {
      const campo = f.elements.namedItem(nome);
      if (!campo) throw new Error('Campo ausente: ' + nome);
      campo.value = valor;
    } return true; })()`);
  }
  async function enviar(seletor) {
    await evaluate(`document.querySelector(${JSON.stringify(seletor)}).requestSubmit(); true`);
  }
  async function escolherArquivo(seletor, arquivo) {
    const { root } = await call("DOM.getDocument");
    const { nodeId } = await call("DOM.querySelector", { nodeId: root.nodeId, selector: seletor });
    assert.ok(nodeId, `Campo de arquivo: ${seletor}`);
    await call("DOM.setFileInputFiles", { nodeId, files: [arquivo] });
  }

  // Cria a área pelo formulário que a equipe usará no produto.
  await tamanho(1440);
  await navegar("/areas-de-trabalho/nova/");
  await preencher({ nome: "Operação de conteúdo e resultados da equipe", equipe: String(equipe), cor: "azul", descricao: `Descrição extensa: ${"resultados".repeat(65)}` });
  await enviar(".form-pagina");
  let area;
  await esperar(async () => Boolean(area = await app.banco.um("SELECT id FROM core_areatrabalho WHERE nome = ?", ["Operação de conteúdo e resultados da equipe"])), "A área não foi gravada.");
  const areaUrl = `/areas-de-trabalho/${area.id}/`;
  await esperar(() => evaluate(`location.pathname === ${JSON.stringify(areaUrl)} && document.readyState === 'complete'`), "A área criada não abriu.");
  await foto("area-vazia-desktop");

  // Arquivo local, prévia e confirmação por formulários reais; não insere a base por SQL.
  await tamanho(360, 800);
  await navegar(`${areaUrl}importar/`);
  await preencher({ nome: "Resultados de novembro da equipe de marketing" }, ".area-importar");
  await escolherArquivo("#base-arquivo", arquivoCsv);
  await enviar(".area-importar");
  await esperar(() => evaluate("document.readyState === 'complete' && !!document.querySelector('input[name=token]')"), "A prévia do CSV não abriu.");
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_basearea WHERE area_id = ?", [area.id])).n, 0, "A prévia não grava os dados.");
  await foto("csv-previa-360");
  await enviar("form:has(input[name=confirmar])");
  await esperar(async () => (await app.banco.um("SELECT COUNT(*) AS n FROM core_basearea WHERE area_id = ?", [area.id])).n === 1, "A confirmação não importou o CSV.");
  await esperar(() => evaluate(`location.pathname === ${JSON.stringify(areaUrl)} && document.readyState === 'complete'`), "O dashboard não abriu após importar.");
  const base = await app.banco.um("SELECT * FROM core_basearea WHERE area_id = ?", [area.id]);
  assert.equal(base.quantidade, 4);
  assert.equal(JSON.parse(base.linhas)[0][1], campanhaLonga, "O texto original é preservado.");

  // Montanha por data e pizza por campanha, nos dois temas e nas três larguras.
  for (const width of [360, 390, 1440]) {
    await tamanho(width, width < 900 ? 844 : 900);
    for (const tema of ["dia", "noite"]) {
      await evaluate(`localStorage.setItem('central-zen:tema', ${JSON.stringify(tema)}); true`);
      await navegar(`${areaUrl}?base=${base.id}&dimensao=0&medida=3`);
      await esperar(() => evaluate("!!document.querySelector('.pizza-item') && !!document.querySelector('.montanha-palco svg[tabindex]')"), "Os gráficos React não montaram.");
      assert.equal(await evaluate("document.querySelector('.area-indicadores article:nth-child(2) strong').textContent"), "3.401,65");
      await pausa(650);
      await foto(`dashboard-data-${width}-${tema}`);
      await navegar(`${areaUrl}?base=${base.id}&dimensao=1&medida=3`);
      await esperar(() => evaluate("!!document.querySelector('.pizza-item')"), "A legenda interativa não montou.");
      assert.ok(await evaluate(`document.querySelector('.pizza-legenda').textContent.includes(${JSON.stringify(campanhaLonga)})`), "O nome longo é preservado na legenda.");
      await pausa(650);
      await foto(`dashboard-campanhas-${width}-${tema}`);
    }
  }

  // A legenda altera as fatias e as porcentagens, sem alterar a base importada.
  const fatias = await evaluate("document.querySelectorAll('.pizza-fatia').length");
  await evaluate("document.querySelector('.pizza-item').click(); true");
  await esperar(() => evaluate("!!document.querySelector('.pizza-item[aria-pressed=false]')"), "A legenda não retirou a parte.");
  assert.ok(await evaluate("!!document.querySelector('.pizza-legenda li.fora')"));
  await esperar(async () => await evaluate("document.querySelectorAll('.pizza-fatia').length") === fatias - 1, "A rosca não redesenhou as fatias.");
  await foto("pizza-parte-fora");
  await evaluate("document.querySelector('.pizza-item[aria-pressed=false]').click(); true");
  await esperar(() => evaluate("!document.querySelector('.pizza-item[aria-pressed=false]')"), "A legenda não devolveu a parte.");

  // Filtra pela interface, soma decimais e mantém as escolhas após recarregar.
  await preencher({ dimensao: "1", medida: "3", operacao: "soma", coluna: "2", valor: "Concluído" }, "[data-area-filtros]");
  await enviar("[data-area-filtros]");
  await esperar(() => evaluate("document.readyState === 'complete' && new URLSearchParams(location.search).get('valor') === 'Concluído'"), "O filtro não abriu.");
  assert.equal(await evaluate("document.querySelector('.area-indicadores article:first-child strong').textContent"), "3");
  assert.equal(await evaluate("document.querySelector('.area-indicadores article:nth-child(2) strong').textContent"), "3.250,9");
  await foto("filtro-soma-decimal");
  const antesDeRecarregar = carregamentos;
  await call("Page.reload");
  await esperar(() => carregamentos > antesDeRecarregar && pronto(), "O filtro não recarregou.");
  assert.equal(await evaluate("document.querySelector('#area-valor').value"), "Concluído");

  // A série temporal responde ao teclado, sem depender do mouse.
  await navegar(`${areaUrl}?base=${base.id}&dimensao=0&medida=3`);
  await esperar(() => evaluate("!!document.querySelector('.pizza-item')"), "O gráfico não remontou.");
  await evaluate("document.querySelector('.montanha-palco svg').focus(); true");
  await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Home", code: "Home", windowsVirtualKeyCode: 36 });
  await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Home", code: "Home", windowsVirtualKeyCode: 36 });
  await esperar(() => evaluate("!!document.querySelector('.montanha-dica:not([hidden])')"), "A montanha não respondeu ao teclado.");
  assert.ok(await evaluate("document.querySelector('.montanha-dica:not([hidden])').textContent.includes('1.000,25')"));
  await foto("montanha-teclado");

  // Uma exclusão em outra sessão retira a base corrente da URL e os dados da tela.
  // Endereços inválidos continuam respondendo 404 no servidor, sem fallback silencioso.
  assert.equal((await navegador.get(`${areaUrl}?base=999999999`)).status, 404);
  const sseAntesDeAbrirArea = conexoesSse;
  await navegar(`${areaUrl}?base=${base.id}`);
  await esperar(() => conexoesSse > sseAntesDeAbrirArea && app.hub.temInteressados(`area:${area.id}`), "O viewer não assinou os eventos da área.");
  const sseAntesDeExcluirBase = conexoesSse;
  await navegador.get(`${areaUrl}bases/${base.id}/excluir/`);
  assert.equal((await navegador.post(`${areaUrl}bases/${base.id}/excluir/`)).status, 302);
  await esperar(() => evaluate(`location.pathname === ${JSON.stringify(areaUrl)} && location.search === '' && document.readyState === 'complete' && [...document.querySelectorAll('.empty')].some(e => e.textContent.includes('primeira planilha'))`), "O viewer manteve a base excluída ou sua query na tela.");
  assert.equal(await evaluate("document.querySelectorAll('.area-dados, .area-graficos').length"), 0, "A base excluída não permanece no DOM.");
  assert.equal((await navegador.get(`${areaUrl}?base=${base.id}`)).status, 404, "O endereço da base removida continua inválido.");
  await foto("base-excluida-outra-sessao");

  // A página vazia reabre sua conexão antes de a outra sessão excluir a área.
  await esperar(() => conexoesSse > sseAntesDeExcluirBase && app.hub.temInteressados(`area:${area.id}`), "O viewer não reabriu SSE após remover a base.");
  await navegador.get(`${areaUrl}excluir/`);
  assert.equal((await navegador.post(`${areaUrl}excluir/`)).status, 302);
  await esperar(() => evaluate("location.pathname === '/areas-de-trabalho/' && location.search === '' && document.readyState === 'complete'"), "O viewer não voltou à listagem após a exclusão da área.");
  assert.equal((await navegador.get(areaUrl)).status, 404, "A área removida continua inválida no servidor.");
  await foto("area-excluida-outra-sessao");

  // Tipo da demanda e cor: uma demanda Geral passa para Evento pelo formulário.
  const quadro = await repo.inserir(app.banco, "quadro", { nome: "Demandas do QA", dono: usuario });
  const lista = await repo.inserir(app.banco, "lista", { nome: "A fazer", quadro });
  await navegar(`/demandas/cartoes/novo/?lista=${lista}`);
  assert.ok(await evaluate("!!document.querySelector('select[name=tipo_demanda] option[value=evento]')"));
  await preencher({ titulo: "Demanda colorida para o evento", tipo_demanda: "geral", lista: String(lista), cor: "verde", prioridade: "media" });
  await enviar(".form-pagina");
  let cartao;
  await esperar(async () => Boolean(cartao = await app.banco.um("SELECT * FROM core_cartao WHERE titulo = 'Demanda colorida para o evento'")), "A demanda não foi criada.");
  assert.equal(cartao.cor, "verde");
  assert.equal(cartao.tipo_demanda, "geral");
  const cartaoUrl = `/demandas/cartoes/${cartao.id}/`;
  await navegar(cartaoUrl);
  assert.ok(await evaluate("!!document.querySelector('.cartao-painel-cor.cor-verde')"), "A ficha recebe a cor.");
  await foto("demanda-ficha-verde");
  await navegar(`${cartaoUrl}editar/`);
  await preencher({ cor: "rosa", tipo_demanda: "evento" });
  await enviar(".form-pagina");
  await esperar(async () => {
    const salvo = await app.banco.um("SELECT cor, tipo_demanda FROM core_cartao WHERE id = ?", [cartao.id]);
    return salvo.cor === "rosa" && salvo.tipo_demanda === "evento";
  }, "A cor e o tipo Evento não persistiram na edição.");
  for (const width of [1440, 360]) {
    await tamanho(width, width < 900 ? 844 : 900);
    await navegar(`${cartaoUrl}editar/`);
    assert.equal(await evaluate("document.querySelector('select[name=tipo_demanda]').value"), "evento", "O tipo Evento permanece selecionado ao reabrir.");
    await foto(`demanda-evento-seletor-${width}`);
    await navegar(cartaoUrl);
    assert.ok(await evaluate("!!document.querySelector('.cartao-painel-cor.cor-rosa')"));
    assert.equal(await evaluate("document.querySelector('.cartao-painel-cor .ficha dd').textContent.trim()"), "Evento", "A ficha mostra o tipo da demanda.");
    await foto(`demanda-evento-ficha-${width}`);
    await navegar(`/demandas/${quadro}/`);
    assert.ok(await evaluate(`[...document.querySelectorAll('[data-cartao="${cartao.id}"] .etiqueta')].some(e => e.textContent.trim() === 'Evento')`), "O card do quadro mostra a etiqueta Evento.");
    await foto(`demanda-evento-card-${width}`);
  }

  // Também nasce diretamente como Evento, sem passar por uma edição posterior.
  await navegar(`/demandas/cartoes/novo/?lista=${lista}`);
  await preencher({ titulo: "Evento criado diretamente", tipo_demanda: "evento", lista: String(lista), cor: "azul", prioridade: "media" });
  await enviar(".form-pagina");
  let criadaComoEvento;
  await esperar(async () => Boolean(criadaComoEvento = await app.banco.um("SELECT id, tipo_demanda FROM core_cartao WHERE titulo = 'Evento criado diretamente'")), "A demanda do tipo Evento não foi criada.");
  assert.equal(criadaComoEvento.tipo_demanda, "evento");
  await navegar(`/demandas/cartoes/${criadaComoEvento.id}/editar/`);
  assert.equal(await evaluate("document.querySelector('select[name=tipo_demanda]').value"), "evento");
  await foto("demanda-criada-tipo-evento");
  await navegar(`/demandas/cartoes/${criadaComoEvento.id}/`);
  assert.equal(await evaluate("document.querySelector('.cartao-painel-cor .ficha dd').textContent.trim()"), "Evento");
  await navegar(cartaoUrl);

  // Grava um vídeo WebM de verdade no próprio Chrome e envia pelo campo da galeria.
  await evaluate(`(async () => {
    document.querySelector('.cartao-imagens-vazias').open = true;
    const canvas = document.createElement('canvas'); canvas.width = 160; canvas.height = 90;
    const desenho = canvas.getContext('2d'); desenho.fillStyle = '#2454e6'; desenho.fillRect(0, 0, 160, 90);
    const fluxo = canvas.captureStream(12), partes = [];
    const gravador = new MediaRecorder(fluxo, { mimeType: 'video/webm;codecs=vp8' });
    const terminou = new Promise(r => { gravador.ondataavailable = e => partes.push(e.data); gravador.onstop = r; });
    gravador.start();
    for (let i = 0; i < 6; i++) { desenho.fillStyle = i % 2 ? '#2454e6' : '#4a83dd'; desenho.fillRect(i * 10, 0, 80, 90); await new Promise(r => setTimeout(r, 50)); }
    gravador.stop(); await terminou;
    fluxo.getTracks().forEach(t => t.stop());
    const campo = document.querySelector('[data-soltar-imagens] input[type=file]'), dt = new DataTransfer();
    dt.items.add(new File(partes, 'evento.webm', { type: 'video/webm' })); campo.files = dt.files;
    setTimeout(() => campo.dispatchEvent(new Event('change', { bubbles: true })), 0); return true;
  })()`);
  await esperar(async () => Boolean(await app.banco.um("SELECT id FROM core_anexocartao WHERE cartao_id = ?", [cartao.id])), "O vídeo não foi enviado.");
  await esperar(() => evaluate("document.readyState === 'complete' && !!document.querySelector('video.anexo-video')"), "O player não apareceu.");
  await evaluate("(async () => { const v = document.querySelector('video.anexo-video'); v.muted = true; v.loop = true; v.scrollIntoView({ block: 'center' }); await v.play(); return true; })()");
  await esperar(() => evaluate("document.querySelector('video.anexo-video').readyState >= 2 && document.querySelector('video.anexo-video').currentTime > 0 && !document.querySelector('video.anexo-video').error"), "O WebM real não reproduziu.");
  await foto("demanda-video-player");

  assert.deepEqual(erros, [], "Erros de JavaScript no Chrome.");
  console.log(`OK: CSV por UI, filtros decimais, gráficos, cores, tipo Evento nas demandas e vídeo; ${capturas} capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* Já fechado. */ }
  chrome?.kill();
  await app.encerrar();
}
