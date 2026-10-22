// QA visual reproduzivel, com dados ficticios e banco em memoria.
// node scripts/verificar-operacional.mjs (CHROME_BIN pode indicar outro Chrome).
// --gestos reduz as capturas para repetir os testes de mouse mais rapidamente.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "../test/apoio-web.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as quadros from "../backend/dominio/quadros.js";
import * as chat from "../backend/dominio/chat.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { inserir } from "../backend/dominio/repositorio.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-operacional-visual-"));
const somenteGestos = process.argv.includes("--gestos");
const imagens = path.join(pasta, "imagens");
await mkdir(imagens);
const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  await liberarAba(app.banco, "chat", true);
  await liberarAba(app.banco, "esteira", true);
  await liberarAba(app.banco, "mural", true);
  const ana = await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  const matsui = await app.criarConta("matsui", "Marketing", { pessoa: "Matsui" });
  const pessoaAna = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [ana])).id;
  const pessoaMatsui = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [matsui])).id;
  const equipeMarketing = await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", lider: pessoaAna, membros: [pessoaMatsui] });
  await app.banco.executar("UPDATE core_responsavel SET area = ?, bio = ? WHERE usuario_id = ?", ["Marketing · Conteúdo", "Roteiros, campanhas e ideias que viram projetos.\nVamos criar juntos.", ana]);
  const g = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  const quadro = await g.criarQuadro({ id: ana }, "Influenciadores", { cor: "ciano", descricao: "Calendário de entregas, roteiros e publicações dos nossos parceiros." });
  const quadroEquipe = await g.criarQuadro({ id: ana }, "Quadro da equipe", { cor: "roxo" });
  const quadroLista = await g.criarQuadro({ id: ana }, "Revisões compartilhadas", { cor: "verde" });
  const listaRecebida = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao LIMIT 1", [quadroLista])).id;
  await g.renomearLista(listaRecebida, "Entregas para revisão", null, "verde");
  await g.criarCartao({ lista: listaRecebida, tipo: "demanda", titulo: "Revisar a próxima campanha", texto: "Conferir o roteiro e os materiais antes de publicar." }, { id: ana });
  await app.banco.inserir("core_listamembro", { lista_id: listaRecebida, usuario_id: matsui, pode_editar: 1 });
  await g.definirMembro(quadro, matsui, true);
  const antigas = await app.banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [quadro]);
  const nomes = ["IGOR DI MENOR", "TROPEÃO", "CESINHA DO XICRETE"];
  for (const [i, l] of antigas.entries()) await g.renomearLista(l.id, nomes[i], null, ["azul", "roxo", "ciano"][i]);
  const lista4 = await g.criarLista(quadro, "BERNARD MID", "verde");
  const listas = [...antigas.map((l) => l.id), lista4];
  let destaque;
  for (const [i, lista] of listas.entries()) {
    await g.criarCartao({ titulo: "MAIO", tipo: "separador", cor: "azul", lista }, { id: ana });
    for (let j = 0; j < 5; j++) {
      const id = await g.criarCartao({ titulo: ["13.05 · Vídeo para o Instagram", "Story · Bastidores da campanha", "Revisão do roteiro", "Reels · Seguro sem complicar", "Alinhar próxima entrega"][j], tipo: "demanda", texto: j % 2 ? "" : "Apresentar os benefícios de forma simples, com exemplos da rotina.\nRevisar com o time antes da publicação.", lista, prioridade: j === 2 ? "alta" : "media", prazo: "2026-11-05", etiquetas: JSON.stringify([{ nome: ["Vídeo", "Story", "Roteiro", "Reels", "Planejamento"][j], cor: ["ciano", "rosa", "roxo", "verde", "azul"][j] }]), responsavel: j % 2 ? matsui : ana }, { id: ana });
      if (i === 0 && j === 0) destaque = id;
      if (j === 0) {
        await app.banco.inserir("core_cartaoitem", { cartao_id: id, grupo: "Produção", texto: "Revisar o roteiro", feito: 1, posicao: 0 });
        await app.banco.inserir("core_cartaoitem", { cartao_id: id, grupo: "Produção", texto: "Aprovar a edição e publicar", feito: 0, posicao: 1 });
      }
    }
    await g.criarCartao({ titulo: "JUNHO", tipo: "separador", cor: "verde", lista }, { id: ana });
    await g.criarCartao({ titulo: "Ideias para o próximo mês", tipo: "anotacao", cor: "amarelo", texto: "Dúvidas frequentes, bastidores e histórias de clientes.", lista }, { id: ana });
  }
  for (const [nome, cor] of [["Calendário editorial", "roxo"], ["Demandas pessoais", "verde"], ["Operação Marketing", "laranja"]]) await g.criarQuadro({ id: ana }, nome, { cor, descricao: "Ideias, prioridades e próximos passos da nossa rotina." });
  await app.banco.inserir("core_cartaocomentario", { cartao_id: destaque, usuario_id: matsui, texto: "O roteiro está aprovado. Podemos seguir com a edição e conferir o corte final por aqui.", autor_externo: "", criado_em: "2026-10-22 12:00:00.000000" });
  const gravarChat = chat.criarGravacoesDoChat({ banco: app.banco, hub: app.hub });
  const conversa = await gravarChat.abrirDireta({ id: ana }, matsui);
  await gravarChat.enviar({ id: ana, username: "Ana" }, { id: conversa, tipo: "direta" }, "Vamos revisar esta entrega juntos.", { tipo: "cartao", ref_id: destaque, ref_edicao: true });
  await gravarChat.enviar({ id: matsui, username: "Matsui" }, { id: conversa, tipo: "direta" }, "Mensagem privada que fica apenas na conversa.");
  const navegador = app.navegador();
  await navegador.entrar("ana");
  const hoje = hojeNoFuso(app.config.fuso);
  const projetoZen = await inserir(app.banco, "projeto", { nome: "Zen Cast", descricao: "Conversas que aproximam pessoas e transformam ideias em novos projetos.", status: "andamento", cor: "ciano", progresso: 35, responsavel: pessoaAna, prazo: somarDias(hoje, 15) });
  const etapasZen = await app.banco.consultar("SELECT id FROM core_etapa WHERE projeto_id = ? ORDER BY posicao",[projetoZen]);
  const trabalhoZen = await inserir(app.banco, "trabalho", { titulo: "Novo episódio do Zen Cast", tipo: "video", descricao: "Revisar a edição e preparar os cortes para as redes.", projeto: projetoZen, etapa: etapasZen[0].id, responsavel: pessoaAna, criado_por: ana, prazo: somarDias(hoje, 1) });
  await inserir(app.banco, "aviso", { titulo: "Nossa próxima campanha", texto: "O briefing está pronto para revisão. Compartilhe suas ideias com a equipe pelo chat.", criado_por: ana, fixado: true });
  await inserir(app.banco, "influenciador", { nome: "Igor", handle: "@igor", status: "ativo", rede: "instagram", entregas_mes: 4, seguidores: 18500 });
  for (const [titulo, data, hora, tipo] of [["Gravação com Wellerson", hoje, "12:00", "gravacao"], ["Alinhamento da campanha", hoje, "14:00", "reuniao"], ["Vídeo tutorial · Tag", somarDias(hoje, 1), "09:00", "gravacao"]]) {
    await navegador.get("/agenda/nova/");
    assert.equal((await navegador.post("/agenda/nova/", { titulo, data, hora, tipo, canal: "", visibilidade: "todos", observacoes: "" })).status, 302);
  }
  const origemAgenda = app.navegador(); await origemAgenda.entrar("matsui");
  await origemAgenda.get("/agenda/nova/");
  assert.equal((await origemAgenda.post("/agenda/nova/", { titulo: "Reunião da equipe atualizada", data: hoje, hora: "16:00", tipo: "reuniao", canal: "", visibilidade: "todos", observacoes: "" })).status, 302);
  await app.banco.executar("UPDATE core_cartao SET prazo = ? WHERE id = ?", [somarDias(hoje, -1), destaque]);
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
  const resultados = [];
  // Acesso: o ceu permanece visivel nos dois temas, inclusive com a antiga preferencia off.
  const medirCeu = () => evaluate(`(() => {
    const c=document.querySelector('#ceu'), dados=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let pixels=0, assinatura=0;
    for(let i=3;i<dados.length;i+=4){if(dados[i])pixels++;assinatura=(assinatura+dados[i]*(i%997))%2147483647;}
    return {display:getComputedStyle(c).display,pixels,assinatura,fundo:getComputedStyle(document.body).backgroundColor};
  })()`);
  for (const [width,height] of [[1440,900],[390,844]]) {
    await call("Emulation.setDeviceMetricsOverride", {width,height,deviceScaleFactor:1,mobile:width<900});
    for (const tema of ["dia","noite"]) {
      await navegar("/contas/entrar/");
      await evaluate(`localStorage.setItem('central-zen:tema',${JSON.stringify(tema)});localStorage.setItem('central-zen:ceu','off')`);
      for (const [nome,rota] of [["login","/contas/entrar/"],["pedir-acesso","/contas/pedir-acesso/"]]) {
        await navegar(rota);
        assert.equal(await evaluate("document.documentElement.dataset.tema"),tema);
        const ceu=await medirCeu();
        assert.equal(ceu.display,"block"); assert.ok(ceu.pixels>100); assert.equal(ceu.fundo,"rgb(16, 17, 20)");
        const botao=await evaluate(`(() => {const b=document.querySelector('.login-campos button[type=submit]'),r=b.getBoundingClientRect();return {altura:r.height,depois:getComputedStyle(b,'::after').content,alinhamento:getComputedStyle(b).justifyContent,documento:document.documentElement.scrollWidth};})()`);
        assert.equal(botao.alinhamento,"center"); assert.ok(botao.altura>=44); assert.ok(["none","normal"].includes(botao.depois)); assert.ok(botao.documento<=width+1);
        const img=await call("Page.captureScreenshot",{format:"png"});
        await writeFile(path.join(imagens,`${nome}-${width}-${tema}.png`),Buffer.from(img.data,"base64"));
      }
    }
  }
  await call("Emulation.setEmulatedMedia",{features:[{name:"prefers-reduced-motion",value:"reduce"}]});
  await evaluate("new Promise(r=>setTimeout(r,100))");
  const ceuParado=await medirCeu();
  await evaluate("new Promise(r=>setTimeout(r,150))");
  assert.deepEqual(await medirCeu(),ceuParado,"Movimento reduzido deve manter as estrelas paradas");
  await call("Emulation.setEmulatedMedia",{features:[]});
  for (const [name, value] of navegador.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
  for (const [width, height, tema] of [[1680,1000,"noite"], [1440,900,"dia"], [390,844,"noite"], [360,740,"dia"], [844,390,"noite"]]) {
    await call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    for (const [nome, rota] of [["visao", "/"], ["agenda", "/agenda/?ver=semana"], ["projeto", `/projetos/${projetoZen}/`], ["projeto-pauta", `/projetos/${projetoZen}/pauta/`], ["projeto-etapas", `/projetos/${projetoZen}/fluxo/`], ["mural", "/mural/"], ["projetos", "/projetos/"], ["equipe", "/equipe/"], ["influenciadores", "/influenciadores/"], ["metricas", "/metricas/"], ["quadros", "/demandas/"], ["kanban", `/demandas/${quadro}/`], ["cartao", `/demandas/cartoes/${destaque}/`], ["perfil", "/contas/perfil/"], ["trello", "/demandas/importar/trello/"], ["notificacoes", "/notificacoes/"], ["compartilhar", `/demandas/${quadroEquipe}/compartilhar/`], ["enviar-quadro", `/demandas/${quadro}/enviar-chat/`], ["enviar-lista", `/demandas/listas/${listaRecebida}/enviar-chat/`], ["lista-compartilhada", `/demandas/listas/${listaRecebida}/`]]) {
      if (somenteGestos && !["kanban", "quadros", "lista-compartilhada"].includes(nome)) continue;
      await navegar(rota);
      await evaluate(`if (document.documentElement.dataset.tema !== ${JSON.stringify(tema)}) document.querySelector('[data-tema-alternar]').click()`);
      await evaluate("new Promise(r => setTimeout(r, 350))");
      const fundo = tema === "noite" ? "rgb(32, 32, 32)" : "rgb(239, 238, 235)";
      assert.deepEqual(await evaluate("[getComputedStyle(document.body).backgroundColor,getComputedStyle(document.querySelector('main.folha')).backgroundColor]"), [fundo, fundo]);
      assert.equal(await evaluate("document.querySelector('[data-tema-alternar]').getAttribute('aria-label')"), tema === "noite" ? "Ativar modo dia" : "Ativar modo noite");
      const medidas = await evaluate(`({largura:innerWidth,documento:document.documentElement.scrollWidth,altura:innerHeight,alturaDocumento:document.documentElement.scrollHeight,quadro:document.querySelector('.board')?.getBoundingClientRect().toJSON()})`);
      if (medidas.documento > width + 1) {
        const img = await call("Page.captureScreenshot", { format: "png" });
        await writeFile(path.join(imagens, `erro-${nome}-${width}.png`), Buffer.from(img.data, "base64"));
        console.log(JSON.stringify({ imagens, elementos: await evaluate(`Array.from(document.querySelectorAll('body *')).map(e=>({e,c:e.getBoundingClientRect()})).filter(o=>o.c.right>${width}+1&&o.c.width>0).slice(-25).map(o=>({tag:o.e.tagName,classe:o.e.className,largura:o.c.width,direita:o.c.right,min:getComputedStyle(o.e).minWidth}))`) }, null, 2));
      }
      assert.ok(medidas.documento <= width + 1, `${nome} ${width}: ${JSON.stringify(medidas)}`);
      if (nome === "kanban") {
        assert.ok(medidas.quadro.height > 100, JSON.stringify(medidas));
        assert.ok(medidas.alturaDocumento <= height + 1, JSON.stringify(medidas));
      }
      const img = await call("Page.captureScreenshot", { format: "png" });
      await writeFile(path.join(imagens, `${nome}-${width}-${tema}.png`), Buffer.from(img.data, "base64"));
      resultados.push({ tela: nome, width, height, tema, ...medidas });
      if (nome === "enviar-quadro" || nome === "enviar-lista") assert.equal(await evaluate("getComputedStyle(document.querySelector('.compartilhar-chat-form .field>span')).position"),"static");
      if (nome === "compartilhar") {
        assert.equal(await evaluate("document.querySelector('[data-compartilhar-equipe] [name=equipe]').value"), String(equipeMarketing.id));
        assert.equal(await evaluate("getComputedStyle(document.querySelector('[data-compartilhar-equipe] .field>span')).position"), "static");
        assert.ok(await evaluate("(() => { const ids=Array.from(document.querySelectorAll('[id]')).map(e=>e.id);return ids.length===new Set(ids).size;})()"));
      }
      if (nome === "notificacoes") {
        await evaluate("document.querySelector('[data-gaveta=sino] [data-gaveta-abrir]').click()");
        await esperar(() => evaluate("document.querySelector('[data-gaveta=sino] [data-resumo-chat]') !== null"), "Resumo do chat nao apareceu no sino");
        assert.equal(await evaluate("document.querySelectorAll('[data-gaveta=sino] [data-resumo-chat]').length"), 1);
        assert.ok(await evaluate("!document.querySelector('[data-gaveta=sino]').textContent.includes('Mensagem privada')"));
        assert.ok(await evaluate("(() => { const r=document.querySelector('[data-gaveta=sino] .topo-painel').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight;})()"));
        await evaluate("new Promise(r => setTimeout(r, 300))");
        const img = await call("Page.captureScreenshot", { format: "png" });
        await writeFile(path.join(imagens, `sino-${width}-${tema}.png`), Buffer.from(img.data, "base64"));
      }
      if (nome === "visao") {
        const demanda=await evaluate(`(() => {const b=document.querySelector('.barra-topo .acao-adicionar');return {depois:getComputedStyle(b,'::after').content,icone:!!b.querySelector('.acao-icone'),destino:b.getAttribute('href')};})()`);
        assert.ok(["none","normal"].includes(demanda.depois)); assert.equal(demanda.icone,true); assert.equal(new URL(demanda.destino,app.base).pathname,'/demandas/cartoes/novo/');
        await evaluate("document.querySelector('.seletor-fonte[data-fonte=agenda]').click()");
        assert.equal(await evaluate("document.querySelector('[data-metricas-palco]').dataset.fonteAtiva"), "agenda");
        assert.equal(await evaluate("getComputedStyle(document.querySelector('.metricas-secao[data-area=demandas]')).display"), "none");
        await evaluate("document.querySelector('.seletor-fonte[data-fonte=tudo]').click()");
        if (width === 390) {
          await evaluate("document.querySelector('.visao-preferencia').open=true");
          assert.ok(await evaluate("document.querySelector('.visao-preferencia form').getBoundingClientRect().left>=0"));
          const img = await call("Page.captureScreenshot", { format: "png" });
          await writeFile(path.join(imagens, "visao-personalizar-mobile.png"), Buffer.from(img.data, "base64"));
        }
      }
    }
  }
  await call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await call("Page.bringToFront");
  await evaluate("document.querySelector('[data-tema-alternar]').focus()");
  assert.equal(await evaluate("document.activeElement.hasAttribute('data-tema-alternar')"), true);
  await call("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", text: "\r", windowsVirtualKeyCode: 13 });
  await call("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  assert.equal(await evaluate("document.documentElement.dataset.tema"), "dia");
  await navegar("/");
  assert.equal(await evaluate("document.documentElement.dataset.tema"), "dia", "Tema deve persistir ao navegar");
  await navegar(`/demandas/${quadroEquipe}/compartilhar/`);
  await evaluate("document.querySelector('[data-compartilhar-equipe]').requestSubmit()");
  await esperar(() => evaluate("document.querySelector('.compartilhar-confirmacao')?.textContent.includes('Marketing')"), "Compartilhar com a equipe nao confirmou");
  assert.deepEqual(await app.banco.consultar("SELECT usuario_id,pode_editar FROM core_quadromembro WHERE quadro_id = ?", [quadroEquipe]), [{ usuario_id: matsui, pode_editar: 0 }]);
  assert.equal((await origemAgenda.get(`/demandas/${quadroEquipe}/`)).status, 200, "Destinatario precisa receber o quadro");
  await navegar("/");
  await evaluate("document.querySelector('[data-gaveta=sino] [data-gaveta-abrir]').click()");
  await esperar(() => evaluate("document.querySelector('[data-gaveta=sino] [data-resumo-chat]')?.dataset.resumoChat==='1'"), "Resumo inicial incorreto");
  for (const texto of ["Primeira mensagem privada", "Segunda mensagem privada"]) await gravarChat.enviar({ id: matsui, username: "Matsui" }, { id: conversa, tipo: "direta" }, texto);
  await esperar(() => evaluate("document.querySelector('[data-gaveta=sino] [data-resumo-chat]')?.dataset.resumoChat==='3'"), "Contagem do chat nao atualizou por SSE");
  assert.equal(await evaluate("document.querySelectorAll('[data-gaveta=sino] .tipo-chat').length"), 1);
  assert.ok(await evaluate("!document.querySelector('[data-gaveta=sino]').textContent.includes('mensagem privada')"));
  await origemAgenda.get("/agenda/nova/");
  assert.equal((await origemAgenda.post("/agenda/nova/", { titulo: "Aviso da agenda ao vivo", data: hoje, hora: "17:00", tipo: "reuniao", canal: "", visibilidade: "todos", observacoes: "" })).status, 302);
  await esperar(() => evaluate("document.querySelector('[data-gaveta=sino]').textContent.includes('Aviso da agenda ao vivo')"), "Agenda nao atualizou por SSE");
  await evaluate("document.querySelector('[data-gaveta=sino] [data-ler-todas]').requestSubmit()");
  await esperar(() => evaluate("document.querySelector('[data-gaveta=sino] [data-contador-valor]')?.dataset.agendaNaoLidas==='0'"), "Marcar avisos como lidos nao atualizou");
  assert.equal(await evaluate("document.querySelector('[data-gaveta=sino] [data-resumo-chat]').dataset.resumoChat"), "3");
  await navegador.get(`/chat/${conversa}/`);
  await esperar(() => evaluate("!document.querySelector('[data-gaveta=sino] [data-resumo-chat]')&&document.querySelector('[data-gaveta=sino] [data-contador]').hidden"), "Ler o chat em outra aba nao limpou o sino");
  await evaluate("document.querySelector('[data-gaveta=sino] [data-gaveta-abrir]').click()");
  await evaluate("document.querySelector('.visao-preferencia').open=true;document.querySelector('#visao-prioridade').value='agenda';document.querySelector('.visao-preferencia form').requestSubmit()");
  await esperar(() => evaluate("document.readyState==='complete' && document.querySelector('#visao-prioridade')?.value==='agenda' && document.querySelector('.metricas-secao[data-area=agenda]')?.dataset.ordem==='0'"), "Preferencia da Visao geral nao persistiu");
  // Quadros: ordem pessoal na grade, cancelamento e clique simples preservados.
  await navegar("/demandas/");
  const ordemQuadros = async () => (await quadros.quadrosDaConta(app.banco,{id:ana},hoje)).meus.map(q=>q.id);
  const antesQuadros=await ordemQuadros();
  const arrastarQuadro = async (cancelar=false) => {
    const p=await evaluate(`(() => {const g=document.querySelector('[data-ordenar-quadros="meus"]');const a=g.querySelector('[data-quadro-id="${antesQuadros[0]}"] .quadro-capa').getBoundingClientRect();const b=g.querySelector('[data-quadro-id="${antesQuadros[1]}"]').getBoundingClientRect();return {a:{x:a.left+30,y:a.top+30},b:{x:b.right-25,y:b.top+40}};})()`);
    await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...p.a});
    for(let i=1;i<=10;i++) await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:p.a.x+(p.b.x-p.a.x)*i/10,y:p.a.y+(p.b.y-p.a.y)*i/10});
    assert.ok(await evaluate("document.body.classList.contains('ordenando-quadros')"),"Quadro nao iniciou arraste");
    if(!cancelar) await writeFile(path.join(imagens,"quadros-durante-arraste.png"),Buffer.from((await call("Page.captureScreenshot",{format:"png"})).data,"base64"));
    if(cancelar) await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...p.b});
  };
  await arrastarQuadro(true);
  assert.deepEqual(await ordemQuadros(),antesQuadros);
  assert.equal(await evaluate("location.pathname"),"/demandas/");
  await arrastarQuadro();
  const depoisQuadros=[antesQuadros[1],antesQuadros[0],...antesQuadros.slice(2)];
  await esperar(async()=>JSON.stringify(await ordemQuadros())===JSON.stringify(depoisQuadros),"Ordem pessoal dos quadros nao foi salva");
  await navegar("/demandas/");
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-ordenar-quadros=meus]>[data-quadro-id]')).map(q=>Number(q.dataset.quadroId))"),depoisQuadros);
  const cliqueQuadro=await evaluate(`(() => {const r=document.querySelector('[data-quadro-id="${depoisQuadros[0]}"] .quadro-capa').getBoundingClientRect();return {x:r.left+40,y:r.top+30};})()`);
  await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...cliqueQuadro});
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...cliqueQuadro});
  await esperar(()=>evaluate(`location.pathname==='/demandas/${depoisQuadros[0]}/'`),"Clique simples no quadro nao abriu");
  await navegar(`/projetos/${projetoZen}/`);
  const pontosProjeto = await evaluate(`(() => { const a=document.querySelector('[data-cartao="${trabalhoZen}"]').getBoundingClientRect(); const b=document.querySelector('[data-soltar-em="${etapasZen[1].id}"]').getBoundingClientRect();return {a:{x:a.x+80,y:a.y+a.height/2},b:{x:b.x+100,y:b.y+70}} })()`);
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", ...pontosProjeto.a });
  await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...pontosProjeto.a });
  for (let i = 1; i <= 12; i++) await call("Input.dispatchMouseEvent", { type: "mouseMoved", button: "left", buttons: 1, x: pontosProjeto.a.x+(pontosProjeto.b.x-pontosProjeto.a.x)*i/12, y: pontosProjeto.a.y+(pontosProjeto.b.y-pontosProjeto.a.y)*i/12 });
  await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...pontosProjeto.b });
  await esperar(async () => (await app.banco.um("SELECT etapa_id FROM core_trabalho WHERE id = ?", [trabalhoZen])).etapa_id === etapasZen[1].id, "Arrastar no projeto nao gravou a etapa");
  await navegar("/demandas/");
  assert.equal(await evaluate(`(() => { const i=document.querySelector('[data-busca-quadros]');i.value='influenciadores';i.dispatchEvent(new Event('input',{bubbles:true}));return document.querySelectorAll('[data-quadro-nome]:not([hidden])').length })()`), 1);
  await navegar(`/demandas/${quadro}/`);
  const pontos = await evaluate(`(() => { const a=document.querySelector('[data-cartao="${destaque}"] .abrir-cartao').getBoundingClientRect(); const b=document.querySelector('[data-soltar-em="${listas[1]}"]').getBoundingClientRect();return {a:{x:a.x+30,y:a.y+a.height/2},b:{x:b.x+100,y:b.y+70}} })()`);
  await call("Input.dispatchMouseEvent", { type: "mouseMoved", ...pontos.a });
  await call("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", clickCount: 1, ...pontos.a });
  for (let i = 1; i <= 12; i++) await call("Input.dispatchMouseEvent", { type: "mouseMoved", button: "left", buttons: 1, x: pontos.a.x+(pontos.b.x-pontos.a.x)*i/12, y: pontos.a.y+(pontos.b.y-pontos.a.y)*i/12 });
  await call("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", clickCount: 1, ...pontos.b });
  await esperar(async () => (await app.banco.um("SELECT lista_id FROM core_cartao WHERE id = ?", [destaque])).lista_id === listas[1], "Arrastar nao gravou a nova lista");
  // Cancelar o gesto nao navega para o detalhe nem grava uma movimentacao.
  for (const cancelar of ["Escape", "blur", "sem-botao"]) {
    await esperar(() => evaluate("!document.body.classList.contains('arrastando-cartao')"), "Arraste anterior nao encerrou");
    const p=await evaluate(`(() => {const c=document.querySelector('[data-cartao="${destaque}"]');c.scrollIntoView({block:'nearest'});const a=c.querySelector('.abrir-cartao').getBoundingClientRect();const b=document.querySelector('[data-soltar-em="${listas[0]}"]').getBoundingClientRect();return {a:{x:a.left+20,y:a.top+a.height/2},b:{x:b.left+100,y:b.top+80}};})()`);
    await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...p.a});
    await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,...p.b});
    assert.ok(await evaluate("document.body.classList.contains('arrastando-cartao')"),`Nao iniciou arraste: ${cancelar}`);
    if(cancelar==="Escape") await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    else if(cancelar==="blur") await evaluate("window.dispatchEvent(new Event('blur'))");
    else await call("Input.dispatchMouseEvent",{type:"mouseMoved",buttons:0,...p.b});
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...p.b});
    await esperar(() => evaluate("!document.body.classList.contains('arrastando-cartao')&&!document.querySelector('.cartao-fantasma')"),`Nao cancelou: ${cancelar}`);
    assert.equal((await app.banco.um("SELECT lista_id FROM core_cartao WHERE id = ?",[destaque])).lista_id,listas[1]);
    assert.equal(await evaluate("location.pathname"),`/demandas/${quadro}/`);
  }
  await call("Emulation.setDeviceMetricsOverride",{width:1024,height:800,deviceScaleFactor:1,mobile:false});
  await navegar(`/demandas/${quadro}/`);
  const antesDeNavegar=await app.banco.consultar("SELECT id,lista_id,posicao FROM core_cartao ORDER BY id");
  const fundo=await evaluate("(() => {const q=document.querySelector('[data-navegar-quadro]');const r=q.getBoundingClientRect();return {x:r.left+300,y:r.top+5};})()");
  await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...fundo});
  await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:fundo.x-180,y:fundo.y});
  assert.ok(await evaluate("document.body.classList.contains('navegando-quadro')&&document.querySelector('[data-navegar-quadro]').scrollLeft>50"),"O fundo nao navegou com o mouse");
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,x:fundo.x-180,y:fundo.y});
  assert.ok(await evaluate("!document.body.classList.contains('navegando-quadro')&&!document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')"));
  assert.deepEqual(await app.banco.consultar("SELECT id,lista_id,posicao FROM core_cartao ORDER BY id"),antesDeNavegar,"Navegar nao deve alterar os cartoes");
  // Cabecalho reorganiza a lista inteira e nao aciona a navegacao pelo fundo.
  await call("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
  await navegar(`/demandas/${quadro}/`);
  const ordemListas = async () => (await app.banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao,id",[quadro])).map(l=>l.id);
  const iniciarLista = async (de, para) => {
    const p=await evaluate(`(() => {const q=document.querySelector('[data-navegar-quadro]');q.scrollLeft=0;const a=q.querySelector('[data-lista="${de}"]>header').getBoundingClientRect();const b=q.querySelector('[data-lista="${para}"]>header').getBoundingClientRect();return {a:{x:a.left+30,y:a.top+a.height/2},b:{x:b.left+100,y:b.top+b.height/2}};})()`);
    await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...p.a});
    for(let i=1;i<=8;i++) await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:p.a.x+(p.b.x-p.a.x)*i/8,y:p.b.y});
    assert.ok(await evaluate("document.body.classList.contains('arrastando-lista')&&!document.body.classList.contains('navegando-quadro')"),"Cabecalho deve arrastar a lista sem puxar o fundo");
    return p.b;
  };
  const fimLista=await iniciarLista(listas[0],listas[1]);
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.lista-vaga')).borderTopStyle"),"dashed","Vaga da lista deve ficar destacada");
  await writeFile(path.join(imagens,"lista-durante-arraste.png"),Buffer.from((await call("Page.captureScreenshot",{format:"png"})).data,"base64"));
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...fimLista});
  const ordemNova=[listas[1],listas[0],...listas.slice(2)];
  await esperar(async () => JSON.stringify(await ordemListas())===JSON.stringify(ordemNova),"Ordem das colunas nao foi salva");
  await esperar(() => evaluate("!document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')"),"Lista nao liberou o SSE");
  await navegar(`/demandas/${quadro}/`);
  assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-lista]')).map(l=>Number(l.dataset.lista))"),ordemNova,"Recarregar deve preservar a ordem");
  for(const cancelar of ["Escape","blur","sem-botao","fora","captura"]) {
    let fim=await iniciarLista(listas[1],listas[0]);
    if(cancelar==="Escape") await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Escape",code:"Escape",windowsVirtualKeyCode:27});
    else if(cancelar==="blur") await evaluate("window.dispatchEvent(new Event('blur'))");
    else if(cancelar==="sem-botao") await call("Input.dispatchMouseEvent",{type:"mouseMoved",buttons:0,...fim});
    else if(cancelar==="captura") await evaluate("(() => {const q=document.querySelector('[data-navegar-quadro]');q.releasePointerCapture(1);})()");
    else { fim={x:5,y:60};await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,...fim}); }
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...fim});
    await esperar(() => evaluate("!document.querySelector('.lista-fantasma')&&!document.body.classList.contains('arrastando-lista')&&!document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')"),`Lista nao cancelou: ${cancelar}`);
    assert.deepEqual(await ordemListas(),ordemNova);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-lista]')).map(l=>Number(l.dataset.lista))"),ordemNova);
  }
  for(const erro of ["conflito","rede"]) {
    await evaluate(`window.fetchOriginal=window.fetch;window.fetch=(url,opcoes)=>String(url).includes('/listas/')?${erro==="conflito"?"Promise.resolve(new Response('',{status:409}))":"Promise.reject(new TypeError('Failed to fetch'))"}:window.fetchOriginal(url,opcoes)`);
    const fim=await iniciarLista(listas[1],listas[0]);
    await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...fim});
    await esperar(() => evaluate("!document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')&&!!document.querySelector('.toast')"),`Falha nao recuperou a lista: ${erro}`);
    await evaluate("window.fetch=window.fetchOriginal;document.querySelectorAll('.toast').forEach(t=>t.remove())");
    assert.deepEqual(await ordemListas(),ordemNova);
    assert.deepEqual(await evaluate("Array.from(document.querySelectorAll('[data-lista]')).map(l=>Number(l.dataset.lista))"),ordemNova);
  }
  // Enquanto salva, outro gesto nao pode liberar o mesmo bloco nem disputar o arraste.
  await evaluate("window.fetchOriginal=window.fetch;window.fetch=(url,opcoes)=>String(url).includes('/listas/')?new Promise(r=>window.terminarLista=()=>r(new Response('',{status:409}))):window.fetchOriginal(url,opcoes)");
  const aguardando=await iniciarLista(listas[1],listas[0]);
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...aguardando});
  const pCartao=await evaluate(`(() => {const r=document.querySelector('[data-cartao="${destaque}"] .abrir-cartao').getBoundingClientRect();return {x:r.left+20,y:r.top+r.height/2};})()`);
  await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...pCartao});
  const pausa=await evaluate("(() => {const r=document.querySelector('[data-navegar-quadro]').getBoundingClientRect();return {x:r.left+100,y:r.top+4};})()");
  await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,...pausa});
  assert.ok(await evaluate("!document.body.classList.contains('arrastando-cartao')&&document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')"),"Novo gesto nao pode liberar a gravacao pendente");
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...pausa});
  await evaluate("window.terminarLista();window.fetch=window.fetchOriginal");
  await esperar(() => evaluate("!document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')"),"Gravacao pendente nao encerrou");
  // A borda permite levar uma coluna ate o final, mesmo fora da largura inicial.
  await call("Emulation.setDeviceMetricsOverride",{width:1024,height:800,deviceScaleFactor:1,mobile:false});
  await navegar(`/demandas/${quadro}/`);
  await iniciarLista(listas[1],listas[0]);
  const pontoBorda=await evaluate("(() => {const r=document.querySelector('[data-navegar-quadro]').getBoundingClientRect();return {x:r.right-12,y:r.top+35};})()");
  await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,...pontoBorda});
  try {
    await esperar(() => evaluate("(() => {const q=document.querySelector('[data-navegar-quadro]');return q.scrollLeft>100&&q.scrollLeft>=q.scrollWidth-q.clientWidth-2;})()"),"Borda nao rolou o quadro durante o arraste");
  } catch(erro) {
    console.log(JSON.stringify({pontoBorda,estado:await evaluate("(() => {const q=document.querySelector('[data-navegar-quadro]');return {scroll:q.scrollLeft,max:q.scrollWidth-q.clientWidth,rect:q.getBoundingClientRect().toJSON(),classe:document.body.className,ordem:Array.from(q.children).map(e=>e.dataset.lista),fantasma:document.querySelector('.lista-fantasma')?.style.transform};})()") }));
    throw erro;
  }
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...pontoBorda});
  await esperar(async () => (await ordemListas()).at(-1)===listas[1],"Arrastar pela borda nao levou a coluna ao fim");
  await esperar(()=>evaluate(`!document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')&&!document.querySelector('[data-lista="${listas[1]}"] .lista-menu [value=direita]')`),"Ordem das listas nao foi confirmada na interface");
  assert.deepEqual(await app.banco.consultar("SELECT id,lista_id,posicao FROM core_cartao ORDER BY id"),antesDeNavegar,"Ordenar listas nao altera os cartoes");
  const menuLista=await evaluate(`(() => {const s=document.querySelector('[data-lista="${listas[1]}"] .lista-menu>summary');s.scrollIntoView({block:'nearest'});const r=s.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...menuLista});
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...menuLista});
  assert.ok(await evaluate(`document.querySelector('[data-lista="${listas[1]}"] .lista-menu').open&&!document.body.classList.contains('arrastando-lista')`),"Menu continua abrindo");
  await evaluate(`document.querySelector('[data-lista="${listas[1]}"] .lista-menu').open=false`);
  // A alca tambem funciona pelo teclado; o atalho de chat nao inicia um arraste.
  await evaluate(`document.querySelector('[data-lista="${listas[1]}"] [data-alca-lista]').focus()`);
  await call("Input.dispatchKeyEvent",{type:"keyDown",key:"Enter",code:"Enter",text:"\r",windowsVirtualKeyCode:13});
  await call("Input.dispatchKeyEvent",{type:"keyUp",key:"Enter",code:"Enter",windowsVirtualKeyCode:13});
  assert.ok(await evaluate(`document.querySelector('[data-lista="${listas[1]}"] .lista-menu').open&&document.querySelector('[data-lista="${listas[1]}"] [data-alca-lista]').getAttribute('aria-expanded')==='true'`),"Alca deve oferecer menu pelo teclado");
  await evaluate(`document.querySelector('[data-lista="${listas[1]}"] .lista-menu').open=false`);
  const linkLista=await evaluate(`(() => {const a=document.querySelector('[data-lista="${listas[1]}"] .lista-enviar-chat');a.scrollIntoView({block:'nearest'});const r=a.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()`);
  const antesDoAtalho=await ordemListas();
  await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...linkLista});
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...linkLista});
  await esperar(()=>evaluate(`location.pathname==='/demandas/listas/${listas[1]}/enviar-chat/'`),"Atalho da coluna nao abriu o envio no chat");
  assert.deepEqual(await ordemListas(),antesDoAtalho);
  // Toque real na alca: move, salva e cancela sem disputar a rolagem pelo fundo.
  await call("Emulation.setDeviceMetricsOverride",{width:390,height:844,deviceScaleFactor:1,mobile:true});
  await call("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:1});
  await navegar(`/demandas/${quadro}/`);
  const antesDoToque=await ordemListas();
  async function esperarAlcaVisivel() {
    await evaluate("document.querySelector('[data-navegar-quadro]').scrollLeft=0");
    await esperar(()=>evaluate("(() => {const a=document.querySelector('[data-alca-lista]');if(!a)return false;const r=a.getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[data-alca-lista]')===a;})()"),"Alca deve estar visivel e livre da transicao da navegacao mobile");
  }
  await esperarAlcaVisivel();
  const pontosToque=await evaluate("(() => {const q=document.querySelector('[data-navegar-quadro]');q.scrollLeft=0;const r=q.querySelector('[data-alca-lista]').getBoundingClientRect(),b=q.getBoundingClientRect();return {a:{x:r.left+r.width/2,y:r.top+r.height/2},b:{x:b.right-25,y:r.top+r.height/2}};})()");
  await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...pontosToque.a,id:1}]});
  for(let i=1;i<=12;i++) await call("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{id:1,x:pontosToque.a.x+(pontosToque.b.x-pontosToque.a.x)*i/12,y:pontosToque.b.y}]});
  assert.ok(await evaluate("document.body.classList.contains('arrastando-lista')"),"Toque na alca deve mover a coluna");
  await esperar(()=>evaluate("document.querySelector('[data-navegar-quadro]').scrollLeft>70"),"Toque na alca nao rolou pela borda");
  await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  const ordemDepoisToque=await evaluate("Array.from(document.querySelector('[data-navegar-quadro]').children).filter(l=>l.dataset.lista).map(l=>Number(l.dataset.lista))");
  assert.notDeepEqual(ordemDepoisToque,antesDoToque,"Toque deve mudar a ordem das colunas");
  await esperar(async()=>JSON.stringify(await ordemListas())===JSON.stringify(ordemDepoisToque),"Ordem movida pelo toque nao foi salva");
  await navegar(`/demandas/${quadro}/`);
  await esperarAlcaVisivel();
  const alcaToque=await evaluate("(() => {const q=document.querySelector('[data-navegar-quadro]');q.scrollLeft=0;const r=q.querySelector('[data-alca-lista]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2};})()");
  await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...alcaToque,id:1}]});
  await call("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:alcaToque.x+70,y:alcaToque.y,id:1}]});
  assert.ok(await evaluate("document.body.classList.contains('arrastando-lista')"));
  await call("Input.dispatchTouchEvent",{type:"touchCancel",touchPoints:[]});
  await esperar(()=>evaluate("!document.querySelector('.lista-fantasma')&&!document.querySelector('[data-navegar-quadro]').hasAttribute('data-segurar')"),"TouchCancel nao liberou a coluna");
  assert.deepEqual(await ordemListas(),ordemDepoisToque);
  const fundoToque=await evaluate("(() => {const q=document.querySelector('[data-navegar-quadro]');q.scrollLeft=0;const r=q.getBoundingClientRect();return {x:r.left+260,y:r.top+5};})()");
  await call("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{...fundoToque,id:1}]});
  for(let i=1;i<=8;i++) await call("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:fundoToque.x-i*20,y:fundoToque.y,id:1}]});
  await call("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  await esperar(()=>evaluate("document.querySelector('[data-navegar-quadro]').scrollLeft>30&&!document.body.classList.contains('arrastando-lista')"),"Fora da alca deve continuar a rolagem nativa");
  assert.deepEqual(await ordemListas(),ordemDepoisToque);
  await writeFile(path.join(imagens,"colunas-alcas-mobile.png"),Buffer.from((await call("Page.captureScreenshot",{format:"png"})).data,"base64"));
  await call("Emulation.setTouchEmulationEnabled",{enabled:false});
  await call("Emulation.setDeviceMetricsOverride",{width:1024,height:800,deviceScaleFactor:1,mobile:false});
  const abrir=await evaluate(`(() => {const a=document.querySelector('[data-cartao="${destaque}"] .abrir-cartao');a.scrollIntoView({block:'nearest'});const r=a.getBoundingClientRect();return {x:r.left+20,y:r.top+r.height/2};})()`);
  await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...abrir});
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,...abrir});
  await esperar(() => evaluate(`location.pathname==='/demandas/cartoes/${destaque}/'`),"Clique simples deve continuar abrindo o cartao");
  // Uma demanda chega enquanto a pagina do destinatario ja esta aberta.
  const nMatsui = app.navegador(); await nMatsui.entrar("matsui");
  for (const [name, value] of nMatsui.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
  await navegar(`/demandas/${quadro}/`);
  assert.ok(await g.moverLista(listas[0],{antes:null,ordem:await ordemListas(),incluirArquivadas:false}));
  const ordemAoVivo=await ordemListas();
  await esperar(() => evaluate(`JSON.stringify(Array.from(document.querySelectorAll('[data-lista]')).map(l=>Number(l.dataset.lista)))===${JSON.stringify(JSON.stringify(ordemAoVivo))}`),"Ordem das listas nao chegou por SSE");
  await navegar(`/demandas/${quadroEquipe}/`);
  assert.equal(await evaluate("document.querySelectorAll('[data-mover-lista]').length"),0,"Leitor nao recebe cabecalhos para mover");
  const fundoLeitor=await evaluate("(() => {const r=document.querySelector('[data-navegar-quadro]').getBoundingClientRect();return {x:r.left+300,y:r.top+5};})()");
  await call("Input.dispatchMouseEvent",{type:"mousePressed",button:"left",clickCount:1,...fundoLeitor});
  await call("Input.dispatchMouseEvent",{type:"mouseMoved",button:"left",buttons:1,x:fundoLeitor.x-150,y:fundoLeitor.y});
  assert.ok(await evaluate("document.body.classList.contains('navegando-quadro')&&document.querySelector('[data-navegar-quadro]').scrollLeft>0"),"Leitor deve conseguir puxar o fundo");
  await call("Input.dispatchMouseEvent",{type:"mouseReleased",button:"left",clickCount:1,x:fundoLeitor.x-150,y:fundoLeitor.y});
  await navegar("/demandas/");
  const novo = await g.criarCartao({ titulo: "Chegou com a tela aberta", tipo: "demanda", lista: listas[0] }, { id: ana });
  await gravarChat.enviar({ id: ana, username: "Ana" }, { id: conversa, tipo: "direta" }, "Mais uma entrega", { tipo: "cartao", ref_id: novo, ref_edicao: true });
  await esperar(() => evaluate("document.body.textContent.includes('Chegou com a tela aberta')"), "Recebimento por SSE nao atualizou a tela");
  await navegar("/");
  const maisUm = await g.criarCartao({ titulo: "Entrega recebida no seu resumo", tipo: "demanda", lista: listas[0] }, { id: ana });
  await gravarChat.enviar({ id: ana, username: "Ana" }, { id: conversa, tipo: "direta" }, "Veja tambem no seu resumo", { tipo: "cartao", ref_id: maisUm });
  await esperar(() => evaluate("document.querySelector('.metricas-secao[data-area=demandas]').textContent.includes('Entrega recebida no seu resumo')"), "Visao geral nao recebeu a demanda por SSE");
  await navegar(`/projetos/${projetoZen}/`);
  await navegador.get(`/projetos/${projetoZen}/`);
  assert.equal((await navegador.post(`/esteira/novo/?projeto=${projetoZen}`,{titulo:"Entrega ao vivo no projeto",tipo:"post",etapa:etapasZen[0].id,prioridade:"media",equipe:"",responsavel:"",aprovacao:"",descricao:"",prazo:""})).status,302);
  await esperar(() => evaluate("document.body.textContent.includes('Entrega ao vivo no projeto')"), "Projeto nao recebeu trabalho por SSE");
  await navegar(`/demandas/listas/${listaRecebida}/`);
  assert.equal(await evaluate("document.querySelectorAll('[data-lista]').length"),1,"Lista recebida deve mostrar uma unica coluna");
  assert.equal(await evaluate("document.querySelectorAll('[data-mover-lista],.lista-nova,.quadro-pessoas').length"),0);
  await evaluate("const f=document.querySelector('.lista-criar form');f.querySelector('textarea').value='Criada na lista recebida';f.requestSubmit()");
  await esperar(()=>evaluate("document.readyState==='complete'&&document.body?.textContent.includes('Criada na lista recebida')"),"Criar cartao na lista recebida nao funcionou");
  assert.equal(await evaluate("location.pathname"),`/demandas/listas/${listaRecebida}/`);
  // Os tres niveis tambem podem ser enviados pelo seletor da conversa individual.
  for(const [name,value] of navegador.cookies) await call("Network.setCookie",{name,value,url:app.base,httpOnly:true});
  await navegar(`/chat/${conversa}/`);
  for(const [tipo,ref] of [["quadro",quadroLista],["lista",listaRecebida],["cartao",destaque]]) {
    await evaluate("document.querySelector('[data-abrir=compartilhar]').click()");
    await esperar(()=>evaluate(`!!document.querySelector('[data-compartilhar-tipo="${tipo}"][data-compartilhar-id="${ref}"]')`),`Seletor nao encontrou ${tipo}`);
    await evaluate(`document.querySelector('[data-compartilhar-papel]').value='editor';document.querySelector('[data-compartilhar-tipo="${tipo}"][data-compartilhar-id="${ref}"]').click()`);
    await esperar(()=>evaluate(`document.querySelector('[data-chat-mensagens] .tipo-${tipo}')!==null&&document.querySelector('[data-seletor=compartilhar]').hidden`),`Compartilhamento de ${tipo} nao concluiu`);
  }
  assert.equal((await app.banco.um("SELECT pode_editar FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?",[quadroLista,matsui])).pode_editar,1);
  assert.equal((await app.banco.um("SELECT pode_editar FROM core_listamembro WHERE lista_id = ? AND usuario_id = ?",[listaRecebida,matsui])).pode_editar,1);
  for(const [width,height] of [[390,844],[360,740],[844,390]]) {
    await call("Emulation.setDeviceMetricsOverride",{width,height,deviceScaleFactor:1,mobile:true});
    await navegar(`/chat/${conversa}/`);
    await evaluate("document.querySelector('[data-abrir=compartilhar]').click()");
    await esperar(()=>evaluate("!!document.querySelector('[data-compartilhar-tipo=quadro]')"),"Seletor mobile nao carregou");
    const r=await evaluate("document.querySelector('[data-seletor=compartilhar]').getBoundingClientRect().toJSON()");
    assert.ok(r.left>=0&&r.right<=width+1&&r.top>=0&&r.bottom<=height+1,`Seletor mobile fora da tela: ${JSON.stringify({width,height,r})}`);
    await evaluate("new Promise(r=>setTimeout(r,220))");
    assert.ok(await evaluate("(() => {const b=document.querySelector('[data-fechar-seletor]'),r=b.getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)?.closest('[data-fechar-seletor]')===b;})()"),"Cabecalho nao pode cobrir o seletor mobile");
    await writeFile(path.join(imagens,`chat-compartilhar-${width}.png`),Buffer.from((await call("Page.captureScreenshot",{format:"png"})).data,"base64"));
    await evaluate("document.querySelector('[data-fechar-seletor]').click()");
    assert.ok(await evaluate("document.querySelector('[data-seletor=compartilhar]').hidden&&document.activeElement.matches('[data-abrir=compartilhar]')"));
  }
  assert.deepEqual(erros, []);
  console.log(JSON.stringify({ imagens, resultados, verificacoes: ["Estrelas no login e pedido de acesso nos dois temas", "Movimento reduzido preserva estrelas paradas", "Botoes sem quadrado com seta e login centralizado", "Temas com fundos da referencia e botao pelo teclado", "Escolha do tema persistida", "Sino com agenda e um resumo do chat por SSE", "Ler avisos preserva o chat; ler chat em outra aba atualiza o sino", "Preferencia pessoal persistida", "Visao geral e demandas atualizadas por SSE", "Busca de quadros", "Ordem pessoal dos quadros persistida", "Quadro, lista e cartao enviados pelo chat", "Lista recebida isolada com criacao de cartoes", "Seletor mobile visivel e com botao de fechar", "Cartoes entre listas e etapas do projeto", "Colunas pelo cabecalho: persistencia, cancelamentos, falhas e rolagem nas bordas", "Ordem das colunas atualizada por SSE", "Alca das colunas por mouse e toque; teclado e atalho de chat", "Toque cancelado e rolagem nativa preservada", "Fundo navegavel para editores e leitores", somenteGestos ? "Capturas reduzidas para repetir os gestos" : "Cinco combinacoes de tela e tema, incluindo celular na horizontal", "Sem erros de JavaScript"] }, null, 2));
  await cdp("Browser.close");
} finally {
  if (ws?.readyState === 1) ws.close();
  chrome?.kill();
  await app.encerrar();
}
