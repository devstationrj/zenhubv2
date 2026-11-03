// QA visual do Mural (03/11/2026, no modelo do portal do g1): o enquadramento com o
// destaque à esquerda, os três importantes à direita e a esteira de todos os avisos que
// anda sozinha em cima; a folha de um aviso, o formulário com capa, a chegada de
// um aviso novo por SSE remontando o palco React e o movimento reduzido — nos dois
// temas e no celular. Sobe um banco temporário e um Chrome headless; não toca no banco local.
// node scripts/verificar-mural.mjs (CHROME_BIN pode indicar outro Chrome).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { subir } from "../test/apoio-web.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";

/** Um PNG de verdade (RGB, sem biblioteca): um degradê entre duas cores, para a capa ter corpo. */
function png(largura, altura, [r1, g1, b1], [r2, g2, b2]) {
  const linhas = [];
  for (let y = 0; y < altura; y++) {
    const linha = Buffer.alloc(1 + largura * 3);
    linha[0] = 0;
    for (let x = 0; x < largura; x++) {
      const t = (x / largura + y / altura) / 2;
      linha[1 + x * 3] = Math.round(r1 + (r2 - r1) * t);
      linha[2 + x * 3] = Math.round(g1 + (g2 - g1) * t);
      linha[3 + x * 3] = Math.round(b1 + (b2 - b1) * t);
    }
    linhas.push(linha);
  }
  const crcTabela = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
  const crc = (b) => { let c = -1; for (const x of b) c = crcTabela[(c ^ x) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
  const pedaco = (tipo, dados) => {
    const t = Buffer.from(tipo, "latin1");
    const tam = Buffer.alloc(4); tam.writeUInt32BE(dados.length);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, dados])));
    return Buffer.concat([tam, t, dados, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(largura, 0); ihdr.writeUInt32BE(altura, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), pedaco("IHDR", ihdr), pedaco("IDAT", zlib.deflateSync(Buffer.concat(linhas))), pedaco("IEND", Buffer.alloc(0))]);
}

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-mural-visual-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  await liberarAba(app.banco, "perfis", true);
  await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("alessandro", "Administracao", { pessoa: "Alessandro" });
  await app.criarConta("max", "Diretoria", { pessoa: "Max" });
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", descricao: "", lider: await pessoa("Ana Lima"), membros: [] });

  const ana = app.navegador(); await ana.entrar("ana");
  const ale = app.navegador(); await ale.entrar("alessandro");
  const max = app.navegador(); await max.entrar("max");
  async function publicar(quem, dados, capa) {
    await quem.get("/mural/novo/");
    const form = new FormData();
    form.set("_csrf", quem.csrf);
    for (const [k, v] of Object.entries({ equipe: "", ...dados })) form.set(k, v);
    if (capa) form.set("capa", new Blob([capa], { type: "image/png" }), "capa.png");
    const r = await quem.pedir("/mural/novo/", { metodo: "POST", corpo: form });
    assert.equal(r.status, 302, `publicar ${dados.titulo}`);
  }
  await publicar(ale, { titulo: "Festa de fim de ano: dia 19, no salão", texto: "A confraternização deste ano vai ser no salão do térreo, a partir das 18h.\nTraga a família. Vai ter música ao vivo.\nO amigo secreto começa às 20h." }, png(1200, 600, [0, 4, 246], [120, 20, 180]));
  await publicar(ale, { titulo: "Metas do trimestre já estão no Drive", texto: "Cada equipe recebe a sua pasta.\nDúvidas com a liderança do setor." }, png(1200, 600, [10, 120, 90], [240, 200, 40]));
  await publicar(ana, { titulo: "Novo processo de aprovação de peças", texto: "A partir de segunda, toda peça passa pela etapa Revisão antes de ir para o cliente." }, png(1200, 600, [200, 40, 60], [250, 150, 60]));
  await publicar(ana, { titulo: "Sem capa: só o título e a chamada", texto: "Um aviso curto, sem imagem, que mostra a inicial no lugar da foto." });
  await publicar(max, { titulo: "Vaga aberta no comercial", texto: "Indique alguém até sexta.\nA descrição está no Drive." }, png(1200, 600, [40, 40, 40], [160, 160, 160]));
  await publicar(ale, { titulo: "Gravação do podcast muda para quarta", texto: "O estúdio só tem horário na quarta à tarde nas próximas três semanas." }, png(1200, 600, [80, 30, 120], [250, 100, 200]));
  await publicar(ale, { titulo: "Planejamento de dezembro", texto: "Reunião geral na segunda, às 9h.\nTragam as pautas das equipes." });
  const festa = await app.banco.um("SELECT id FROM core_aviso WHERE titulo LIKE 'Festa%'");
  await ale.get(`/mural/${festa.id}/`);
  assert.equal((await ale.post(`/mural/${festa.id}/fixar/`)).status, 302);

  // O enquadramento da capa da festa: foco no canto de cima, aproximado (vai no body de toda pagina).
  const capaDaFesta = (await app.banco.um("SELECT capa FROM core_aviso WHERE id = ?", [festa.id])).capa;
  await ale.get(`/imagens/ajustar/?arquivo=${encodeURIComponent(capaDaFesta)}&next=/mural/`);
  assert.equal((await ale.post("/imagens/ajustar/", { arquivo: capaDaFesta, next: "/mural/", foco_x: "85", foco_y: "15", zoom: "140" })).status, 302);

  // Todo mundo ve o mesmo enquadramento: o fixado e o destaque, tres importantes e todos na esteira.
  const t = (await max.get("/mural/")).texto;
  assert.match(t, /data-mural-react/);
  assert.match(t, new RegExp(`class="portal-principal com-capa entrou" href="/mural/${festa.id}/"`));
  assert.equal((t.match(/class="portal-importante entrou"/g) || []).length, 3);
  assert.equal((t.match(/class="esteira-cartao"/g) || []).length, 7, "a esteira passa todos");
  assert.ok(!t.includes('name="equipe"'), "nao ha escolha de equipe");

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
  const cdp = (method, params = {}, sessionId) => new Promise((resolve, reject) => { const id = ++numero; pedidos.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); });
  const { targetId } = await cdp("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await cdp("Target.attachToTarget", { targetId, flatten: true });
  const call = (method, params) => cdp(method, params, sessionId);
  await call("Page.enable"); await call("Runtime.enable");
  await call("Page.bringToFront");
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
    assert.ok(await evaluate("!document.title.includes('Erro') && !document.title.includes('Não encontrado')"), caminho);
    await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
  }
  async function foto(nome) {
    await evaluate("Promise.all([...document.images].filter(i => !i.complete).map(i => new Promise(r => { i.onload = i.onerror = r; })))");
    const img = await call("Page.captureScreenshot", { format: "png" });
    await writeFile(path.join(imagens, `${nome}.png`), Buffer.from(img.data, "base64"));
    assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), `overflow horizontal em ${nome}`);
  }
  for (const [name, value] of max.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });

  let n = 0;
  const transformDaEsteira = () => evaluate("getComputedStyle(document.querySelector('.esteira-trilho')).transform");
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    for (const tema of ["dia", "noite"]) {
      await navegar("/mural/");
      await evaluate(`localStorage.setItem('central-zen:tema', ${JSON.stringify(tema)})`);
      await navegar("/mural/");
      // O React assumiu o palco: destaque e tres importantes entrados, esteira andando.
      await esperar(() => evaluate("document.querySelectorAll('.portal-principal.entrou, .portal-importante.entrou').length === 4 && !!document.querySelector('.esteira.andando')"), `o React nao montou o palco (${width}, ${tema})`);
      assert.match(await evaluate("document.querySelector('.portal-principal h2').textContent"), /Festa de fim de ano/, "o fixado e o destaque");
      assert.ok(await evaluate("!!document.querySelector('.portal-principal .portal-pulso')"), "o fixado pulsa");
      assert.equal(await evaluate("document.querySelectorAll('.portal-principal .portal-chamadas li').length"), 3, "tres chamadas no destaque");
      assert.equal(await evaluate("document.querySelectorAll('.portal-direita .portal-importante').length"), 3);
      // A esteira anda: os sete avisos e a copia, e o trilho sai do lugar.
      assert.equal(await evaluate("document.querySelectorAll('.esteira-cartao').length"), 14, "sete avisos, duas vezes");
      const antes = await transformDaEsteira();
      await new Promise((r) => setTimeout(r, 700));
      assert.notEqual(await transformDaEsteira(), antes, "a esteira nao anda");
      await evaluate("new Promise(r => setTimeout(r, 600))"); // a entrada em cascata termina
      await foto(`${++n}-mural-${width}-${tema}`);

      // O enquadramento salvo esta aplicado na capa do destaque (enquadramento.js, pelo data-ajustes do body).
      assert.ok(await evaluate("document.body.hasAttribute('data-ajustes')"), "o body leva o mapa de ajustes");
      assert.equal(await evaluate("document.querySelector('.portal-principal .portal-capa').style.objectPosition"), "85% 15%", "foco aplicado no destaque");
      assert.equal(await evaluate("document.querySelector('.portal-principal .portal-capa').style.transform"), "scale(1.4)", "zoom aplicado no destaque");

      // Mouse em cima: a esteira para. Sai: anda de novo. (So com mouse: no celular nao ha hover.)
      if (width >= 900) {
        const { x, y } = await evaluate("(({x, y, width, height}) => ({x: x + width / 2, y: y + height / 2}))(document.querySelector('.esteira').getBoundingClientRect())");
        await call("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
        await esperar(() => evaluate("document.querySelector('.esteira').classList.contains('parada')"), "a esteira nao parou com o mouse");
        await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
        const parada1 = await transformDaEsteira();
        await new Promise((r) => setTimeout(r, 500));
        assert.equal(await transformDaEsteira(), parada1, "parada de verdade");
        await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5 });
        await esperar(() => evaluate("!document.querySelector('.esteira').classList.contains('parada')"), "a esteira nao voltou a andar");
      }

      // O destaque e um link para a folha do aviso, onde ficam as acoes.
      const alvo = await evaluate("document.querySelector('.portal-principal').getAttribute('href')");
      await navegar(alvo);
      assert.ok(await evaluate("!!document.querySelector('.aviso-folha-capa')"), "a folha mostra a capa");
      await foto(`${++n}-aviso-${width}-${tema}`);

      // A tela de ajustar: a imagem no recorte, a mira no foco salvo; arrastar move o foco e as previas acompanham.
      await navegar(`/imagens/ajustar/?arquivo=${encodeURIComponent(capaDaFesta)}&next=/mural/`);
      assert.equal(await evaluate("document.querySelector('[data-ajuste-x]').value"), "85");
      assert.equal(await evaluate("document.querySelector('[data-ajuste-imagem-alvo]').style.objectPosition"), "85% 15%");
      const caixa = await evaluate("(({x, y, width, height}) => ({x, y, width, height}))(document.querySelector('[data-ajuste-recorte]').getBoundingClientRect())");
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 });
      await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, x: caixa.x + caixa.width / 2, y: caixa.y + caixa.height / 2 });
      await call("Input.dispatchMouseEvent", { type: "mouseMoved", button: "left", x: caixa.x + caixa.width / 2 + caixa.width * 0.2, y: caixa.y + caixa.height / 2 });
      await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, x: caixa.x + caixa.width / 2 + caixa.width * 0.2, y: caixa.y + caixa.height / 2 });
      await esperar(() => evaluate("document.querySelector('[data-ajuste-x]').value === '65'"), "arrastar 20% para a direita deveria levar o foco de 85 para 65");
      assert.equal(await evaluate("document.querySelector('[data-ajuste-previa] img').style.objectPosition"), "65% 15%", "a previa acompanha");
      await evaluate("const z = document.querySelector('[data-ajuste-zoom]'); z.value = 180; z.dispatchEvent(new Event('input', { bubbles: true }))");
      assert.equal(await evaluate("document.querySelector('[data-ajuste-zoom-valor]').textContent"), "180%");
      await foto(`${++n}-ajustar-${width}-${tema}`);

      // O formulario pede a capa e nao oferece equipe.
      await navegar("/mural/novo/");
      assert.ok(await evaluate("!!document.querySelector('input[type=file][name=capa]') && !document.querySelector('[name=equipe]')"), "o formulario tem capa e nao tem equipe");
      await foto(`${++n}-novo-${width}-${tema}`);
    }
  }

  // SSE: um aviso novo chega com a tela aberta; o React desmonta e remonta o palco, e ele
  // entra como o primeiro importante (o fixado continua no destaque).
  await call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await navegar("/mural/");
  await esperar(() => evaluate("!!document.querySelector('.esteira.andando')"), "palco antes do SSE");
  await publicar(ale, { titulo: "Chegou agora pelo tempo real", texto: "Este aviso entrou enquanto a tela estava aberta." }, png(1200, 600, [30, 30, 120], [0, 200, 220]));
  await esperar(() => evaluate("document.querySelector('.portal-direita .portal-importante h3')?.textContent.includes('Chegou agora')"), "o SSE nao trouxe o aviso novo para os importantes");
  await esperar(() => evaluate("document.querySelectorAll('.portal-principal.entrou, .portal-importante.entrou').length === 4 && !!document.querySelector('.esteira.andando') && document.querySelectorAll('.esteira-cartao').length === 16"), "o palco nao foi remontado pelo React");
  await evaluate("new Promise(r => setTimeout(r, 700))");
  await foto(`${++n}-mural-sse-1440-noite`);

  // Movimento reduzido: a esteira fica parada e rola a mao, sem copia.
  await call("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  await navegar("/mural/");
  await esperar(() => evaluate("!!document.querySelector('.esteira') && !document.querySelector('.esteira.andando')"), "com movimento reduzido a esteira deveria ficar parada");
  assert.equal(await evaluate("document.querySelectorAll('.esteira-cartao').length"), 8, "sem copia quando nao anda");
  await call("Emulation.setEmulatedMedia", { features: [] });

  assert.deepEqual(erros, [], "sem erros de JavaScript");
  console.log(`QA do Mural: ${n} capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* ja fechado */ }
  chrome?.kill();
  await app.encerrar();
}
