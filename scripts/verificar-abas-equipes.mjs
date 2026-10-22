// QA isolado: controle de abas, organograma próprio e revogação com duas sessões reais.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { subir } from "../test/apoio-web.js";
import { equipePorId, salvarEquipe } from "../backend/dominio/equipes.js";
import { acessosDaEquipe, salvarAbasDaEquipe } from "../backend/dominio/configuracao.js";
import { inserir } from "../backend/dominio/repositorio.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-abas-visual-")), imagens = path.join(pasta, "imagens");
await mkdir(imagens); const app = await subir({ config: { pastaMidia: path.join(pasta, "media") } });
let chrome, ws;
try {
  const ids = {};
  for (const [login, nome, superusuario] of [["dono", "Guilherme", true], ["ana", "Ana Lima", false], ["bruno", "Bruno Santos", false]]) {
    await app.criarConta(login, "Marketing", { pessoa: nome, superusuario });
    ids[login] = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  }
  const demais = [];
  for (const [nome, area] of [["Thais Souza", "Design"], ["Matheus Passos", "Conteúdo e planejamento"], ["Erichris", "Audiovisual"], ["João Guilherme de Albuquerque", "Relacionamento e campanhas"]]) demais.push(await inserir(app.banco, "responsavel", { nome, area, ativo: true, bio: "Ideias, criação e colaboração no dia a dia da equipe." }));
  const marketing = (await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", descricao: "Conteúdo, campanhas e boas ideias que conectam nossa equipe.", lider: ids.ana, membros: [ids.dono, ...demais] })).id;
  const corporativo = (await salvarEquipe(app.banco, { nome: "Corporativo", cor: "verde", descricao: "Presença institucional e comunicação com nossos parceiros.", lider: ids.bruno, membros: [ids.ana] })).id;
  await salvarAbasDaEquipe(app.banco, corporativo, ["visao", "equipe", "perfis"], (await acessosDaEquipe(app.banco, corporativo)).versao);
  const privado = await inserir(app.banco, "responsavel", { nome: "SEGREDO FINANCEIRO", ativo: true });
  await salvarEquipe(app.banco, { nome: "Financeiro", cor: "roxo", membros: [privado] });
  await salvarEquipe(app.banco, { nome: "Equipe sem integrantes", cor: "laranja", membros: [] });
  const nAdmin = app.navegador(); await nAdmin.entrar("dono"); const nAna = app.navegador(); await nAna.entrar("ana");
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
    const ir = async (rota) => {
      // A mesma rota com outra query/tema também precisa carregar o documento novo.
      await ev("window.__qaDocumentoAnterior = true");
      await call("Page.navigate", { url: app.base + rota });
      await esperar(`location.href === ${JSON.stringify(app.base + rota)} && !window.__qaDocumentoAnterior && document.readyState === 'complete'`);
      await ev("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))");
    };
    async function clicar(s) { await ev(`document.querySelector(${JSON.stringify(s)}).scrollIntoView({block:'center'})`); await ev("new Promise(r=>requestAnimationFrame(r))"); const p = await ev(`(() => {const r=document.querySelector(${JSON.stringify(s)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`); for (const type of ["mousePressed", "mouseReleased"]) await call("Input.dispatchMouseEvent", { type, button: "left", clickCount: 1, ...p }); }
    const captura = async (nome) => writeFile(path.join(imagens, nome + ".png"), Buffer.from((await call("Page.captureScreenshot", { format: "png" })).data, "base64"));
    return { call, ev, esperar, ir, clicar, captura };
  }
  const admin = await navegador(nAdmin), ana = await navegador(nAna);
  for (const n of [admin, ana]) await n.call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  const rotaLider = `/administracao/equipes/${marketing}/editar/`;
  await admin.ir("/administracao/");
  await admin.clicar(`.org-lider-editar[href="${rotaLider}#id_lider"]`);
  await admin.esperar(`location.pathname===${JSON.stringify(rotaLider)} && document.readyState==='complete'`);
  assert.equal(await admin.ev("document.querySelector('[name=lider]').value"), String(ids.ana), "edição recupera o líder já salvo");
  await admin.captura("lider-setor-atual-selecionado");
  await admin.ev(`document.querySelector('[name=lider]').value=${JSON.stringify(String(ids.bruno))}`);
  await admin.clicar('.form-acoes button[type="submit"]');
  await admin.esperar("location.pathname==='/administracao/' && document.readyState==='complete'");
  assert.equal((await equipePorId(app.banco, marketing)).lider.id, ids.bruno);
  await admin.ir(rotaLider);
  assert.equal(await admin.ev("document.querySelector('[name=lider]').value"), String(ids.bruno));
  await admin.captura("lider-setor-novo-selecionado");
  await admin.clicar('.form-acoes button[type="submit"]');
  await admin.esperar("location.pathname==='/administracao/' && document.readyState==='complete'");
  assert.equal((await equipePorId(app.banco, marketing)).lider.id, ids.bruno, "salvar novamente conserva a liderança");
  await ana.ir(`/equipe/?equipe=${marketing}`);
  assert.equal(await ana.ev("document.querySelector('.minha-equipe-lider b').textContent"), "Bruno Santos");
  await ana.captura("lider-setor-no-organograma");
  // Restaurar a equipe fictícia mantém os demais cenários independentes.
  await admin.ir(rotaLider);
  await admin.ev(`document.querySelector('[name=lider]').value=${JSON.stringify(String(ids.ana))}`);
  await admin.clicar(`[name=membros][value="${ids.bruno}"]`);
  assert.equal(await admin.ev(`document.querySelector('[name=membros][value="${ids.bruno}"]').checked`), false);
  await admin.clicar('.form-acoes button[type="submit"]');
  await admin.esperar("location.pathname==='/administracao/' && document.readyState==='complete'");
  const rotaFoto = `/administracao/${ids.ana}/foto/`;
  await admin.ir("/administracao/");
  await admin.clicar(`a[href="${rotaFoto}"]`);
  await admin.esperar(`location.pathname===${JSON.stringify(rotaFoto)} && document.readyState==='complete'`);
  const { root } = await admin.call("DOM.getDocument");
  const { nodeId } = await admin.call("DOM.querySelector", { nodeId: root.nodeId, selector: '[name="foto"]' });
  await admin.call("DOM.setFileInputFiles", { nodeId, files: [fileURLToPath(new URL("../backend/banco/equipe/fotos/thais.jpg", import.meta.url))] });
  await admin.esperar("document.querySelector('img[data-perfil-retrato]')?.src.startsWith('data:image/')");
  await admin.captura("foto-usuario-previa-desktop");
  await admin.clicar('.form-acoes button[type="submit"]');
  await admin.esperar("location.search.includes('foto=salva') && document.readyState==='complete'");
  const fotoSalva = (await app.banco.um("SELECT foto FROM core_responsavel WHERE id = ?", [ids.ana])).foto;
  assert.ok(fotoSalva.startsWith("equipe/"));
  await ana.ir("/contas/perfil/");
  await ana.esperar(`document.querySelector('img[data-perfil-retrato]')?.getAttribute('src')===${JSON.stringify('/media/' + fotoSalva)} && document.querySelector('img[data-perfil-retrato]').naturalWidth>0`);
  await ana.captura("foto-recebida-no-perfil");
  await ana.ir("/metricas/"); await ana.esperar("!!document.querySelector('.navtopo-abas a[href=\"/metricas/\"]')");
  const rota = `/administracao/equipes/${marketing}/abas/`;
  await admin.ir(rota);
  await admin.clicar('[name=abas][value=metricas]');
  await admin.clicar('[name=abas][value=perfis]');
  await admin.clicar('[name=acao][value=salvar]');
  await admin.esperar("location.search.includes('salvo=1') && document.readyState === 'complete'");
  await ana.esperar("document.body?.textContent.includes('Esta página não está disponível para sua equipe.')");
  assert.equal(await ana.ev("!!document.querySelector('.navtopo-abas a[href=\"/metricas/\"]')"), false, "SSE atualiza o menu da sessão aberta");
  await admin.captura("acessos-salvos-desktop");
  for (const [width, height, tema] of [[1440,1000,"noite"],[1440,1000,"dia"],[390,844,"noite"],[360,740,"dia"],[844,390,"noite"]]) {
    await admin.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
    await admin.ir("/administracao/"); await admin.ev(`localStorage.setItem('central-zen:tema',${JSON.stringify(tema)})`); await admin.ir("/administracao/");
    await admin.esperar("document.querySelectorAll('.org-acoes .acao-icone').length >= 2");
    assert.ok(await admin.ev(`document.documentElement.scrollWidth<=${width}+1`), `Administração ${width} tem overflow`);
    assert.ok(await admin.ev(`Array.from(document.querySelectorAll('.org-acoes .btn')).every(botao => {
      const b=botao.getBoundingClientRect(), c=botao.closest('.org-equipe').getBoundingClientRect();
      return b.left>=c.left && b.right<=c.right && b.top>=c.top && b.bottom<=c.bottom && b.height>=${width <= 700 ? 44 : 36}-1;
    })`), `Ações devem caber no cartão em ${width}, depois do React`);
    assert.ok(await admin.ev("Array.from(document.querySelectorAll('.org-equipe')).some(e => e.textContent.includes('Equipe sem integrantes') && e.textContent.includes('Nenhuma pessoa atribuída ainda.') && !e.textContent.includes('Só o líder por enquanto.'))"));
    await admin.ev("document.querySelector('.organograma').scrollIntoView({block:'start'})");
    await admin.captura(`organograma-admin-${width}-${tema}`);
    for (const [nome, n, caminho] of [["permissoes", admin, rota], ["foto-usuario", admin, rotaFoto], ["minha-equipe", ana, `/equipe/?equipe=${marketing}`], ["corporativo", ana, `/equipe/?equipe=${corporativo}`]]) {
      await n.call("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 900 });
      await n.ir(caminho); await n.ev(`localStorage.setItem('central-zen:tema',${JSON.stringify(tema)})`); await n.ir(caminho);
      await n.ev("new Promise(r=>setTimeout(r,200))");
      assert.ok(await n.ev(`document.documentElement.scrollWidth<=${width}+1`), `${nome} ${width} tem overflow`);
      if (nome !== "permissoes") assert.equal(await n.ev("document.querySelector('main').textContent.includes('SEGREDO FINANCEIRO')"), false);
      await n.captura(`${nome}-${width}-${tema}`);
    }
  }
  await ana.call("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
  await ana.ir(`/equipe/?equipe=${marketing}`); await ana.clicar(`.minhas-equipes-seletor a[href="/equipe/?equipe=${corporativo}"]`);
  try { await ana.esperar(`location.search.includes('equipe=${corporativo}') && !!document.querySelector('[aria-label="Organograma de Corporativo"]')`); }
  catch (erro) { await ana.captura("erro-trocar-equipe"); console.log(JSON.stringify({ imagens, diagnostico: await ana.ev(`({url:location.href,texto:document.querySelector('main')?.textContent,nav:document.querySelector('.minhas-equipes-seletor')?.outerHTML})`) })); throw erro; }
  await ana.captura("trocar-equipe-mobile");
  // Restaurar o padrão pelo formulário mantém as pessoas e volta a liberar Métricas.
  await admin.call("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await admin.ir(rota); await admin.clicar('[name=acao][value=restaurar]'); await admin.esperar("location.search.includes('salvo=1') && document.readyState === 'complete'");
  await ana.ir("/metricas/"); assert.equal(await ana.ev("document.title.includes('Métricas')"), true);
  assert.equal((await equipePorId(app.banco, marketing)).total, 6);
  assert.deepEqual(erros, []);
  console.log(JSON.stringify({ imagens, verificacoes: ["Definir líder pelo organograma da Administração", "Recuperar seleção e conservar líder ao salvar novamente", "Exibir novo líder no organograma da equipe", "Salvar foto de outra pessoa pelo formulário real", "Prévia e foto recebida no perfil da conta", "Salvar abas pelo formulário real", "Revogar sessão aberta via SSE sem deslogar", "Menu e URL bloqueados", "Corporativo liberado por equipe", "Organogramas isolados", "Trocar equipe no celular", "Restaurar padrão preserva pessoas", "Ações do organograma contidas nos cartões após React", "Equipe vazia sem mensagem de liderança incorreta", "32 capturas em cinco tamanhos/temas sem overflow ou erros JS"] }));
} finally { ws?.close(); chrome?.kill(); await app.encerrar(); }
