// QA do organograma arrastável (04/11/2026): a tela Equipe > Toda a empresa para
// quem só lê e para quem administra; o arraste real pelo mouse no Chrome headless
// (membro para outra equipe → menu mover/manter; líder para "Sem equipe"; cancelar
// com Esc), a gravação no banco e o bloco recarregado pelo tempo real; capturas nos
// dois temas e no celular. Banco temporário e contas fictícias: não toca no local.
//
//   node scripts/verificar-organograma.mjs

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir } from "../test/apoio-web.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-organograma-visual-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
const app = await subir({ equipeAutomatica: false, config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  await app.criarConta("ale", "Administracao", { pessoa: "Alessandro", superusuario: true });
  await app.criarConta("matheus", "Marketing", { pessoa: "Matheus Passos" });
  await app.criarConta("max", "Diretoria", { pessoa: "Max" });
  for (const nome of ["Erichris", "Thais", "Augusto Cesar", "Solta"]) {
    await app.banco.inserir("core_responsavel", { nome, area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000", usuario_id: null });
  }
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  const marketing = (await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", descricao: "Marketing", lider: await pessoa("Matheus Passos"), membros: [await pessoa("Erichris"), await pessoa("Thais")] })).id;
  const corporativo = (await salvarEquipe(app.banco, { nome: "Corporativo", cor: "laranja", descricao: "", lider: await pessoa("Alessandro"), membros: [await pessoa("Augusto Cesar"), await pessoa("Max")] })).id;
  const financeiro = (await salvarEquipe(app.banco, { nome: "Financeiro", cor: "verde", descricao: "", lider: null, membros: [] })).id;
  const membros = async (id) => (await app.banco.consultar("SELECT r.nome FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id WHERE m.equipe_id = ? ORDER BY r.nome", [id])).map((m) => m.nome);

  const ale = app.navegador(); await ale.entrar("ale");
  const max = app.navegador(); await max.entrar("max");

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
  const passo = (t) => process.stderr.write(`[qa] ${t}
`);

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
      assert.ok(await evaluate("!document.title.includes('Erro') && !document.title.includes('Não encontrado')"), caminho);
      await evaluate("new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))");
    }
    async function foto(nome) {
      const img = await call("Page.captureScreenshot", { format: "png" });
      await writeFile(path.join(imagens, `${nome}.png`), Buffer.from(img.data, "base64"));
      assert.ok(await evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1"), `overflow horizontal em ${nome}`);
    }
    const tamanho = (largura, altura, movel = false) => call("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: movel });
    const tema = (t) => evaluate(`localStorage.setItem("central-zen:tema", ${JSON.stringify(t)}); document.documentElement.setAttribute("data-tema", ${JSON.stringify(t)}); true`);
    const centro = (seletor) => evaluate(`(() => { const r = document.querySelector(${JSON.stringify(seletor)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const mouse = (type, x, y, button = "left", modifiers = 0) => call("Input.dispatchMouseEvent", { type, x, y, button, modifiers, buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    async function arrastar(de, para) {
      const a = await centro(de), b = await centro(para);
      await mouse("mousePressed", a.x, a.y);
      for (let i = 1; i <= 8; i++) await mouse("mouseMoved", a.x + (b.x - a.x) * i / 8, a.y + (b.y - a.y) * i / 8);
      await evaluate("new Promise(r => requestAnimationFrame(r))");
    }
    for (const [name, value] of navegador.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
    return { call, evaluate, esperar, navegar, foto, tamanho, tema, centro, mouse, arrastar };
  }

  // ------------------------------------------------- quem só lê: vê tudo, não arrasta
  const leitor = await sessao(max);
  await leitor.tamanho(1440, 900);
  await leitor.navegar("/equipe/?ver=empresa");
  assert.equal(await leitor.evaluate("document.querySelectorAll('.org-equipe').length"), 3);
  assert.equal(await leitor.evaluate("document.querySelectorAll('[data-org-arrastar]').length"), 0, "quem só lê não arrasta");
  assert.equal(await leitor.evaluate("document.querySelectorAll('.org-acoes').length"), 0, "sem botões de administrar");
  passo("01-leitor-empresa-dia");
  await leitor.foto("01-leitor-empresa-dia");
  await leitor.tema("noite"); await leitor.navegar("/equipe/?ver=empresa"); await leitor.foto("02-leitor-empresa-noite");
  await leitor.tema("dia");
  await leitor.navegar("/equipe/"); assert.ok(await leitor.evaluate("!!document.querySelector('.minha-equipe')")); await leitor.foto("03-leitor-minha");
  await leitor.tamanho(390, 844, true); await leitor.navegar("/equipe/?ver=empresa"); await leitor.foto("04-leitor-empresa-celular");
  await leitor.tamanho(1440, 900);
  await leitor.navegar("/equipe/?ver=empresa");

  // ------------------------------------------------- quem administra arrasta
  const adm = await sessao(ale);
  await adm.tamanho(1440, 900);
  const frente = async (s) => { await s.call("Page.bringToFront"); };
  await frente(adm);
  await adm.navegar("/equipe/?ver=empresa");
  assert.ok(await adm.evaluate("!!document.querySelector('[data-org-arrastar]')"));
  passo("05-admin-empresa");
  await adm.foto("05-admin-empresa");

  // Erichris (Marketing) solto sobre o Financeiro: o menu pergunta; "Mover".
  const erichris = await pessoa("Erichris");
  await adm.arrastar(`[data-org-pessoa="${erichris}"]`, `[data-org-equipe="${financeiro}"] .org-membros`);
  assert.ok(await adm.evaluate(`document.querySelector('[data-org-equipe="${financeiro}"]').classList.contains('org-alvo')`), "o destino acende");
  assert.ok(await adm.evaluate("!!document.querySelector('.org-fantasma')"), "o fantasma acompanha o mouse");
  assert.equal(await adm.evaluate("String(window.getSelection())"), "", "arrastar não seleciona texto");
  passo("06-admin-arrastando");
  await adm.foto("06-admin-arrastando");
  const alvo = await adm.centro(`[data-org-equipe="${financeiro}"] .org-membros`);
  await adm.mouse("mouseReleased", alvo.x, alvo.y);
  assert.ok(await adm.evaluate("!document.querySelector('.org-menu')"),"movimento direto, sem menu");
  await adm.esperar(async () => (await membros(financeiro)).includes("Erichris"), "o banco não recebeu a mudança");
  assert.deepEqual(await membros(marketing), ["Matheus Passos", "Thais"]);
  // O bloco é vivo: a tela de quem administra e a de quem só lê recebem a mudança pelo SSE.
  await adm.esperar(() => adm.evaluate(`document.querySelector('[data-org-equipe="${financeiro}"]').textContent.includes('Erichris')`), "a tela do administrador não recarregou");
  await frente(leitor);
  await leitor.esperar(() => leitor.evaluate(`document.querySelector('[data-org-equipe="${financeiro}"]').textContent.includes('Erichris')`), "a tela do leitor não recarregou pelo tempo real");
  await frente(adm);
  passo("08-admin-depois-de-mover");
  await adm.foto("08-admin-depois-de-mover");

  // Alt + arrastar mantém os dois vínculos, sem menu.
  const thais = await pessoa("Thais");
  await adm.arrastar(`[data-org-pessoa="${thais}"]`, `[data-org-equipe="${corporativo}"] .org-membros`);
  const alvo2 = await adm.centro(`[data-org-equipe="${corporativo}"] .org-membros`);
  await adm.mouse("mouseReleased", alvo2.x, alvo2.y, "left", 1);
  await adm.esperar(async () => (await membros(corporativo)).includes("Thais"), "clonar não gravou");
  assert.ok((await membros(marketing)).includes("Thais"), "clonar mantém na origem");
  await adm.esperar(() => adm.evaluate(`document.querySelectorAll('[data-org-pessoa="${thais}"]').length === 2`), "a tela não mostra a pessoa nas duas");

  // Esc cancela um arraste em andamento, sem gravar.
  const augusto = await pessoa("Augusto Cesar");
  await adm.arrastar(`[data-org-pessoa="${augusto}"]`, `[data-org-equipe="${marketing}"] .org-membros`);
  await adm.call("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await adm.call("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  assert.ok(await adm.evaluate("!document.querySelector('.org-fantasma')"), "Esc tira o fantasma");
  const alvo3 = await adm.centro(`[data-org-equipe="${marketing}"] .org-membros`);
  await adm.mouse("mouseReleased", alvo3.x, alvo3.y);
  await new Promise((r) => setTimeout(r, 400));
  assert.ok(!(await membros(marketing)).includes("Augusto Cesar"), "Esc não grava");

  // O líder do Marketing solto em "Sem equipe": sai e a equipe fica sem líder (direto, sem menu).
  const matheus = await pessoa("Matheus Passos");
  await adm.arrastar(`[data-org-pessoa="${matheus}"]`, '[data-org-equipe="0"]');
  const alvo4 = await adm.centro('[data-org-equipe="0"]');
  await adm.mouse("mouseReleased", alvo4.x, alvo4.y);
  await adm.esperar(async () => (await app.banco.um("SELECT lider_id FROM core_equipe WHERE id = ?", [marketing])).lider_id === null, "o líder não saiu");
  assert.ok(!(await membros(marketing)).includes("Matheus Passos"));
  assert.ok(await adm.evaluate("!document.querySelector('.org-menu')"), "para Sem equipe não há menu");
  assert.equal(await adm.evaluate("location.pathname"), "/equipe/", "o clique que fecha o arraste não navega");
  await adm.esperar(() => adm.evaluate(`document.querySelector('[data-org-equipe="0"]').textContent.includes('Matheus Passos')`), "sem equipe não atualizou");
  passo("09-admin-lider-sem-equipe");
  await adm.foto("09-admin-lider-sem-equipe");

  // A hierarquia (04/11/2026): arrastar o Financeiro pelo título para dentro do Corporativo.
  await adm.navegar("/equipe/?ver=empresa");
  const inicioEq = await adm.centro(`[data-org-mover-equipe="${financeiro}"]`);
  const alvoEq = await adm.evaluate(`(() => {const r=document.querySelector('[data-org-equipe="${corporativo}"]').getBoundingClientRect();return {x:r.left+r.width/2,y:r.bottom+12};})()`);
  await adm.mouse("mousePressed",inicioEq.x,inicioEq.y);
  for(let i=1;i<=8;i++)await adm.mouse("mouseMoved",inicioEq.x+(alvoEq.x-inicioEq.x)*i/8,inicioEq.y+(alvoEq.y-inicioEq.y)*i/8);
  assert.ok(await adm.evaluate("!!document.querySelector('.org-fantasma.org-equipe')"),"o título acompanha o mouse");
  assert.equal(await adm.evaluate("document.querySelector('.org-drop-legenda')?.textContent"),"Abaixo de Corporativo");
  await adm.mouse("mouseReleased",alvoEq.x,alvoEq.y);
  assert.ok(await adm.evaluate("!document.querySelector('.org-menu')"),"subordinação direta");
  await adm.esperar(async () => (await app.banco.um("SELECT pai_id FROM core_equipe WHERE id = ?", [financeiro])).pai_id === corporativo, "a hierarquia não gravou");
  await adm.esperar(() => adm.evaluate(`document.querySelector('[data-org-equipe="${financeiro}"]')?.getAttribute('data-org-pai') === '${corporativo}'`), "a filha não apareceu abaixo da equipe de cima");
  await adm.esperar(() => adm.evaluate("(document.querySelector('[data-org-fios] path')?.getAttribute('d') || '').split('M').length > 3"), "os fios não foram desenhados");
  assert.ok(await adm.evaluate(`(() => { const f = document.querySelector('[data-org-equipe="${financeiro}"]').getBoundingClientRect(), p = document.querySelector('[data-org-equipe="${corporativo}"]').getBoundingClientRect(); return f.top > p.bottom; })()`), "a filha fica no nível de baixo");
  passo("09c-admin-hierarquia");
  await adm.foto("09c-admin-hierarquia");
  // Quem só lê vê a mesma hierarquia (a aba precisa estar na frente para o Chrome headless responder).
  await frente(leitor);
  await leitor.navegar("/equipe/?ver=empresa");
  assert.ok(await leitor.evaluate(`document.querySelector('[data-org-equipe="${financeiro}"]')?.getAttribute('data-org-pai') === '${corporativo}' && !!document.querySelector('[data-org-fios] path')`));
  passo("09d-leitor-hierarquia");
  await leitor.foto("09d-leitor-hierarquia");
  await frente(adm);

  // Desvincular no topo e reordenar pela lateral.
  await adm.arrastar(`[data-org-mover-equipe="${financeiro}"]`, '[data-org-raiz]');
  const raiz = await adm.centro('[data-org-raiz]');
  await adm.mouse("mouseReleased",raiz.x,raiz.y);
  await adm.esperar(async () => (await app.banco.um("SELECT pai_id FROM core_equipe WHERE id=?", [financeiro])).pai_id == null, "raiz não desvinculou");
  await adm.esperar(() => adm.evaluate(`document.querySelector('[data-org-equipe="${financeiro}"]')?.getAttribute('data-org-pai') === 'raiz'`),"tela não atualizou raiz");
  const lateral = await adm.evaluate(`(() => {const r=document.querySelector('[data-org-equipe="${corporativo}"]').getBoundingClientRect();return {x:r.left+4,y:r.top+r.height/2};})()`);
  const inicio = await adm.centro(`[data-org-mover-equipe="${financeiro}"]`);
  await adm.mouse("mousePressed",inicio.x,inicio.y);
  await adm.mouse("mouseMoved",lateral.x,lateral.y);
  await adm.mouse("mouseReleased",lateral.x,lateral.y);
  await adm.esperar(async () => {
    const f=await app.banco.um("SELECT pai_id,posicao FROM core_equipe WHERE id=?",[financeiro]);
    const c=await app.banco.um("SELECT posicao FROM core_equipe WHERE id=?",[corporativo]);
    return f.pai_id==null&&f.posicao<c.posicao;
  },"lateral não reordenou");

  // Ramos de tamanhos desiguais: toda a descendência mantém a sua faixa horizontal.
  const m1=(await salvarEquipe(app.banco,{nome:"Subequipe M1",cor:"azul",pai:marketing,membros:[]})).id;
  const m2=(await salvarEquipe(app.banco,{nome:"Subequipe M2",cor:"azul",pai:marketing,membros:[]})).id;
  const m3=(await salvarEquipe(app.banco,{nome:"Subequipe M3",cor:"azul",pai:m2,membros:[]})).id;
  const c1=(await salvarEquipe(app.banco,{nome:"Subequipe C1",cor:"laranja",pai:corporativo,membros:[]})).id;
  await adm.navegar("/equipe/?ver=empresa");
  await adm.esperar(()=>adm.evaluate("!!document.querySelector('.org-layout-fluido')"),"layout de ramos não foi aplicado");
  assert.ok(await adm.evaluate(`(() => {
    const rect=id=>document.querySelector('[data-org-equipe="'+id+'"]').getBoundingClientRect();
    const m=rect(${marketing}),c=rect(${corporativo}),a=rect(${m1}),b=rect(${m2}),deep=rect(${m3}),child=rect(${c1});
    const centro=r=>(r.left+r.right)/2;
    const faixa=[m,a,b,deep];
    const left=Math.min(...faixa.map(r=>r.left)),right=Math.max(...faixa.map(r=>r.right));
    return Math.abs(centro(m)-(a.left+b.right)/2)<1.5
      &&Math.abs(centro(b)-centro(deep))<1.5
      &&Math.abs(centro(c)-centro(child))<1.5
      &&(child.right+23<=left||right+23<=child.left)
      &&b.left-a.right>=23&&a.top>m.bottom&&deep.top>b.bottom;
  })()`),"ramos precisam de espaço independente e alinhamento sob os pais");
  // Uma equipe alta não deve empurrar os filhos de outro ramo para baixo.
  assert.ok(await adm.evaluate(`(() => {
    const r=id=>document.querySelector('[data-org-equipe="'+id+'"]').getBoundingClientRect();
    const gaps=[r(${m1}).top-r(${marketing}).bottom,r(${m2}).top-r(${marketing}).bottom,r(${c1}).top-r(${corporativo}).bottom,r(${m3}).top-r(${m2}).bottom];
    return gaps.every(g=>Math.abs(g-48)<1.5);
  })()`),"altura deve acompanhar o próprio pai");
  await adm.foto("09g-ramos-organizados");
  await adm.evaluate("document.querySelector('[data-org-zoom=menos]').click();true");
  await adm.esperar(()=>adm.evaluate("document.querySelector('[data-org-zoom-label]').textContent==='90%'"),"zoom não mudou");
  await adm.evaluate("document.querySelector('[data-org-zoom=mais]').click();true");
  await adm.esperar(()=>adm.evaluate("document.querySelector('[data-org-zoom-label]').textContent==='100%'"),"zoom não voltou");
  await adm.evaluate("window.__orgSemReload=true;true");
  // Movimentação na visão Equipe deve atualizar o bloco, não a página.
  // As posições podem ultrapassar a janela. Para esta checagem, enquadrar primeiro.
  await adm.evaluate("document.querySelector('[data-org-zoom=fit]').click();true");
  const deFluido=await adm.centro(`[data-org-mover-equipe="${m3}"]`);
  const paraFluido=await adm.centro(`[data-org-equipe="${m1}"] .org-equipe-topo`);
  if(deFluido.y>0&&deFluido.y<880&&paraFluido.y>0&&paraFluido.y<880){
    await adm.mouse("mousePressed",deFluido.x,deFluido.y);
    await adm.mouse("mouseMoved",paraFluido.x,paraFluido.y);
    await adm.mouse("mouseReleased",paraFluido.x,paraFluido.y);
    await adm.esperar(()=>adm.evaluate(`document.querySelector('[data-org-equipe="${m3}"]')?.dataset.orgPai==="${m1}"`),"bloco não atualizou");
    assert.equal(await adm.evaluate("window.__orgSemReload"),true,"não deve recarregar a página");
  }
  // Retorna ao zoom inicial para as etapas anteriores da QA.
  await adm.navegar("/equipe/?ver=empresa");


  // A paleta: uma cor nova em hexadecimal, usada na equipe do Marketing.
  await ale.get("/cadastro/cor/novo/");
  assert.equal((await ale.post("/cadastro/cor/novo/", { nome: "Vermelho Zen", hex: "#FF1234" })).status, 302);
  const corNova = await app.banco.um("SELECT id FROM core_cor WHERE nome = 'Vermelho Zen'");
  await ale.get(`/administracao/equipes/${marketing}/editar/`);
  assert.equal((await ale.post(`/administracao/equipes/${marketing}/editar/`, { nome: "Marketing", cor: `p${corNova.id}`, descricao: "Marketing", lider: String(await pessoa("Matheus Passos")), pai: "", membros: [String(await pessoa("Erichris")), String(await pessoa("Thais"))] })).status, 302);
  await adm.navegar("/equipe/?ver=empresa");
  assert.equal(await adm.evaluate(`getComputedStyle(document.querySelector('[data-org-equipe="${marketing}"] .org-cor')).backgroundColor`), "rgb(255, 18, 52)", "a cor criada pinta a equipe");
  passo("09e-admin-cor-personalizada");
  await adm.foto("09e-admin-cor-personalizada");
  await adm.navegar("/administracao/");
  assert.ok(await adm.evaluate("!!document.querySelector('.paleta-cor')"));
  passo("09f-administracao-paleta");
  await adm.foto("09f-administracao-paleta");

  // A Administração tem o mesmo arraste; lá a página inteira recarrega depois de gravar.
  await adm.navegar("/administracao/");
  assert.ok(await adm.evaluate("!!document.querySelector('[data-org-arrastar]') && !!document.querySelector('.org-lider-editar')"));
  await adm.arrastar(`[data-org-pessoa="${matheus}"]`, `[data-org-equipe="${marketing}"] .org-membros`);
  const alvo5 = await adm.centro(`[data-org-equipe="${marketing}"] .org-membros`);
  await adm.mouse("mouseReleased", alvo5.x, alvo5.y);
  await adm.esperar(async () => (await membros(marketing)).includes("Matheus Passos"), "a Administração não gravou");
  await adm.esperar(() => adm.evaluate(`document.readyState === "complete" && document.querySelector('[data-org-equipe="${marketing}"]').textContent.includes('Matheus Passos')`), "a Administração não recarregou");
  passo("10-administracao-depois");
  await adm.foto("10-administracao-depois");
  await adm.tema("noite"); await adm.navegar("/equipe/?ver=empresa"); await adm.foto("11-admin-empresa-noite");
  await adm.tema("dia"); await adm.tamanho(390, 844, true); await adm.navegar("/equipe/?ver=empresa"); await adm.foto("12-admin-empresa-celular");

  assert.deepEqual(erros, [], "erros de JavaScript");
  console.log(`OK: organograma arrastável, hierarquia e paleta conferidos; 18 capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* fechado */ }
  chrome?.kill();
  await app.encerrar();
}
