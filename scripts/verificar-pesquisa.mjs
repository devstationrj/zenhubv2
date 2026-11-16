// QA da pesquisa pública, com Chrome e dados temporários. Não abre o banco real.
// node scripts/verificar-pesquisa.mjs (CHROME_BIN permite outro executável).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { cicloAtual } from "../backend/dominio/pesquisa.js";
import { subir } from "../test/apoio-web.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-pesquisa-visual-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const app = await subir({ equipeAutomatica: false, config: { pastaMidia: path.join(pasta, "media") } });
const respostas = {
  sentimento_empresa: "Sinto orgulho de participar da equipe e quero ajudar a empresa a continuar melhorando.",
  melhorias_recentes: "Percebi mais clareza nas prioridades e melhoria na organização das entregas nos últimos meses.",
  ambiente_trabalho: `Discordo de avisos feitos em cima da hora. Sugiro combinar os prazos com antecedência. ${"Detalhamento".repeat(30)}`,
  lideranca_setor: "Minha liderança de setor dá apoio técnico. Sugiro reservar mais tempo para o alinhamento das prioridades.",
  lideranca_corporativa: "A liderança corporativa comunica os objetivos gerais. Gostaria de acompanhar melhor os próximos passos.",
  comentario: "Falta melhorar a comunicação entre áreas e tornar os processos mais claros para todos.",
  pontos_fortes: "A colaboração da equipe é muito boa e precisa ser intensificada. <em>Resposta de teste.</em>",
  obstaculos: "A demora nas aprovações entre os setores atrapalha as entregas da equipe. Resposta de teste.",
};
let chrome, ws;
try {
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
  let numero = 0, capturas = 0, carregamentos = 0;
  const pedidos = new Map(), erros = [];
  ws.onmessage = ({ data }) => {
    const r = JSON.parse(data);
    if (r.method === "Page.loadEventFired") carregamentos++;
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
  await call("Page.bringToFront");
  const evaluate = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  async function esperar(fn, mensagem) {
    for (let i = 0; i < 100; i++) {
      if (await fn()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(mensagem);
  }
  async function navegar(caminho) {
    const antes = carregamentos;
    await call("Page.navigate", { url: app.base + caminho });
    await esperar(async () => carregamentos > antes && await evaluate(`location.pathname === ${JSON.stringify(caminho.split("?")[0])} && document.readyState === 'complete'`), `Não abriu ${caminho}`);
    assert.ok(await evaluate("!document.title.includes('Não encontrado') && !document.title.includes('Algo deu errado')"), caminho);
    await evaluate("document.fonts.ready.then(() => true)");
  }
  async function tamanho(width) {
    await call("Emulation.setDeviceMetricsOverride", { width, height: width < 900 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 900 });
  }
  async function foto(nome) {
    await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
    assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), `Overflow horizontal: ${nome}`);
    const img = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
    await writeFile(path.join(imagens, `${++capturas}-${nome}.png`), Buffer.from(img.data, "base64"));
    process.stderr.write(`[qa] ${nome}\n`);
  }
  async function fotosDaFase(nome) {
    for (const width of [360, 1440]) {
      await tamanho(width);
      for (const tema of ["dia", "noite"]) {
        await evaluate(`document.documentElement.dataset.tema = ${JSON.stringify(tema)}; true`);
        await foto(`${nome}-${width}-${tema}`);
      }
    }
  }
  async function escolher(campo, valor) {
    await evaluate(`(() => {
      const cartao = document.querySelector('[data-pergunta=${campo}]');
      if (!cartao) throw new Error('Pergunta ausente: ${campo}');
      const valor = ${JSON.stringify(valor)};
      const botao = [...cartao.querySelectorAll('[role=radio]')].find(b => (b.getAttribute('aria-label') || '').startsWith(valor + ' de 5:') || b.textContent.trim() === String(valor) || b.querySelector('b')?.textContent === valor);
      if (!botao) throw new Error('Opção ausente: ${campo}');
      botao.click(); return true;
    })()`);
    await esperar(() => evaluate(`document.querySelector('input[type=hidden][name=${campo}]').value === ${JSON.stringify(String(valor))}`), `A resposta ${campo} não entrou no formulário.`);
  }
  async function escrever(campo) {
    await evaluate(`(() => {
      const campo = document.querySelector('[data-pergunta=${campo}] textarea');
      if (!campo) throw new Error('Texto ausente: ${campo}');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(campo, ${JSON.stringify(respostas[campo])});
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      campo.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await esperar(() => evaluate(`document.querySelector('input[type=hidden][name=${campo}]').value === ${JSON.stringify(respostas[campo])}`), `O texto ${campo} não ficou no estado React.`);
  }
  async function ir(fase) {
    await evaluate(`document.querySelectorAll('.pq-mapa button')[${fase}].click(); true`);
    await esperar(() => evaluate(`document.querySelectorAll('.pq-mapa button')[${fase}].getAttribute('aria-current') === 'step'`), `Não abriu a fase ${fase + 1}.`);
  }

  // Toda a navegação começa pública, sem conta ou cookies copiados de alguém.
  await tamanho(360);
  await navegar("/pesquisa/");
  await esperar(() => evaluate("!!document.querySelector('.pq-jogo')"), "A pesquisa React não montou.");
  assert.ok(await evaluate("document.querySelectorAll('.pq-mapa button')[1].disabled && document.querySelectorAll('.pq-mapa button')[2].disabled"), "Não pode pular fases sem responder.");
  await escolher("satisfacao", 4);
  await escolher("enps", 9);
  await escrever("sentimento_empresa");
  await escrever("melhorias_recentes");
  await fotosDaFase("ponto-de-partida");

  await ir(1);
  await escolher("clima", 4);
  await escrever("ambiente_trabalho");
  await escolher("lideranca", 3);
  await escrever("lideranca_setor");
  await escrever("lideranca_corporativa");
  await escolher("reconhecimento", 5);
  await fotosDaFase("equipe-e-liderancas");

  await ir(2);
  await escolher("plano", "Quero participar");
  await escrever("comentario");
  await escrever("pontos_fortes");
  await escrever("obstaculos");
  await fotosDaFase("mensagem-final");

  // Voltar a uma fase mantém tanto o campo visível como os oito valores do POST.
  await ir(0);
  assert.equal(await evaluate("document.querySelector('[data-pergunta=sentimento_empresa] textarea').value"), respostas.sentimento_empresa);
  assert.deepEqual(await evaluate(`Object.fromEntries(${JSON.stringify(Object.keys(respostas))}.map(campo => [campo, document.querySelector('input[type=hidden][name=' + campo + ']').value]))`), respostas);
  await ir(2);
  await evaluate("document.querySelector('.pq-jogo').requestSubmit(); true");
  await esperar(() => evaluate("!!document.querySelector('[data-pesquisa-fim=agora]')"), "A pesquisa não concluiu o envio.");
  const gravadas = await app.banco.consultar("SELECT * FROM core_respostapesquisa");
  assert.equal(gravadas.length, 1);
  for (const [campo, valor] of Object.entries(respostas)) assert.equal(gravadas[0][campo], valor, campo);
  await foto("envio-concluido");

  // A Administração só vê os textos quando há três respostas; nunca em uma linha com notas.
  await app.criarConta("qa-pesquisa", "Administracao");
  const administrador = app.navegador();
  await administrador.entrar("qa-pesquisa");
  const resultadosUrl = `/pesquisa/resultados/?ciclo=${cicloAtual(app.config.fuso)}`;
  const poucas = await administrador.get(resultadosUrl);
  assert.match(poucas.texto, /Poucas respostas para mostrar sem identificar ninguém/);
  assert.ok(!poucas.texto.includes(respostas.sentimento_empresa));
  for (let i = 0; i < 2; i++) {
    const visitante = app.navegador();
    await visitante.get("/pesquisa/");
    const resposta = await visitante.post("/pesquisa/", {
      satisfacao: "4", enps: "8", clima: "4", lideranca: "4", reconhecimento: "4", plano: "Não quero participar",
      ...Object.fromEntries(Object.keys(respostas).map((campo) => [campo, `Outra percepção ${i + 1}: ${campo}.`])),
    });
    assert.equal(resposta.status, 200);
    assert.match(resposta.texto, /Missão cumprida/);
  }
  for (const [name, value] of administrador.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
  await navegar(resultadosUrl);
  for (const [campo, valor] of Object.entries(respostas)) {
    assert.ok(await evaluate(`(() => {
      const resposta = [...document.querySelectorAll('.pesquisa-comentarios li')].find(el => el.textContent.trim() === ${JSON.stringify(valor)});
      const secao = resposta?.closest('section');
      return !!secao && !!secao.querySelector('h3') && !secao.querySelector('meter, .kpi, .pesquisa-notas');
    })()`), `Resultado agrupado e sem notas: ${campo}`);
  }
  assert.ok(await evaluate("!document.querySelector('.pesquisa-comentarios em')"), "HTML da resposta deve aparecer como texto.");
  for (const width of [360, 1440]) {
    await tamanho(width);
    await foto(`resultados-${width}`);
  }
  assert.deepEqual(erros, [], "Erros JavaScript no Chrome.");
  console.log(`OK: oito perguntas, fases, preservação, envio anônimo e resultados; ${capturas} capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* Já fechado. */ }
  chrome?.kill();
  await app.encerrar();
}
