// QA da lista de pessoas: servidor, banco em memória, fotos e Chrome temporários.
// node scripts/verificar-administracao.mjs (CHROME_BIN permite outro Chrome).
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

import { criarUsuario } from "../backend/dominio/contas.js";
import { guardarImagem } from "../backend/web/uploads.js";
import { subir } from "../test/apoio-web.js";

const pasta = await mkdtemp(path.join(os.tmpdir(), "central-administracao-visual-"));
const imagens = path.join(pasta, "imagens");
await mkdir(imagens, { recursive: true });
process.stderr.write(`[qa] Capturas em ${imagens}\n`);
const app = await subir({ equipeAutomatica: false, config: { pastaMidia: path.join(pasta, "media") } });
const secao = "#pessoas-acessos";
const linhas = `${secao} tr[data-pessoa]`;
const agora = "2026-11-12 12:00:00.000000";
let chrome, ws;
try {
  const adminId = await app.criarConta("qa-admin", "Administracao", { pessoa: "Ana Administração", email: "ana@example.test" });
  const senhaHash = (await app.banco.um("SELECT password FROM auth_user WHERE id = ?", [adminId])).password;
  const pessoas = [];
  async function pessoa(nome, login, grupo = "Marketing", { superusuario = false, ativo = true, bloqueada = false, area = "", email = "" } = {}) {
    const usuarioId = login ? await criarUsuario(app.banco, { username: login, senhaHash, grupo, superusuario, email: email || `${login}@example.test` }) : null;
    const id = await app.banco.inserir("core_responsavel", { nome, area, ativo, atualizado_em: agora, usuario_id: usuarioId });
    if (usuarioId) await app.banco.executar("UPDATE auth_user SET is_active = ?, date_joined = ? WHERE id = ?", [!bloqueada, agora, usuarioId]);
    const criada = { id, usuarioId, nome, login, ativo, bloqueada };
    pessoas.push(criada);
    return criada;
  }
  const admin = await app.banco.um("SELECT id, nome FROM core_responsavel WHERE usuario_id = ?", [adminId]);
  pessoas.push({ ...admin, usuarioId: adminId, login: "qa-admin", ativo: true, bloqueada: false });
  const nomeLongo = `Bárbara Comunicação ${"Relacionamento institucional ".repeat(5).trim()}`;
  const emailLongo = "barbara+comunicacao.institucional.muito.longo@example.test";
  const barbara = await pessoa(nomeLongo, "qa-barbara", "Marketing", { area: "Comunicação estratégica", email: emailLongo });
  const socorro = await pessoa("Carlos Socorro", "qa-socorro", "Administracao", { superusuario: true });
  const bloqueada = await pessoa("Dora Bloqueada", "qa-bloqueada", "Marketing", { bloqueada: true });
  const leitora = await pessoa("Eduarda Leitura", "qa-leitora", "Diretoria");
  for (let i = 1; i <= 22; i++) await pessoa(`Fábio Colaborador ${String(i).padStart(2, "0")}`, `qa-pessoa-${i}`);
  const inativa = await pessoa("Úrsula Inativa", "qa-inativa", "Marketing", { ativo: false });
  const semAcesso = await pessoa("Zélia Sem Acesso", null);
  await app.equipeDeTeste("Relações Institucionais", [barbara.login]);
  await app.equipeDeTeste(`Comunicação ${"e relacionamento ".repeat(7).trim()}`, [barbara.login]);
  await app.equipeDeTeste("Projetos especiais", [barbara.login]);
  await app.equipeDeTeste("Diretoria de teste", [leitora.login]);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
  const fotoPerfil = await guardarImagem(app.config.pastaMidia, png, "png", new Date("2026-11-12T12:00:00Z"), "equipe");
  await app.banco.executar("UPDATE core_responsavel SET foto = ? WHERE id = ?", [fotoPerfil, barbara.id]);
  const administrador = app.navegador();
  const leitura = app.navegador();
  const superAdministrador = app.navegador();
  await administrador.entrar("qa-admin");
  await leitura.entrar(leitora.login);
  await superAdministrador.entrar(socorro.login);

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
    const pedido = pedidos.get(r.id);
    if (!pedido) return;
    pedidos.delete(r.id);
    if (r.error) pedido.reject(new Error(JSON.stringify(r.error))); else pedido.resolve(r.result);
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
  const evaluate = async (expression) => {
    const r = await call("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const pausa = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function esperar(condicao, mensagem) {
    for (let i = 0; i < 100; i++) { if (await condicao()) return; await pausa(100); }
    throw new Error(mensagem);
  }
  async function sessao(navegador) {
    await call("Network.clearBrowserCookies");
    for (const [name, value] of navegador.cookies) await call("Network.setCookie", { name, value, url: app.base, httpOnly: true });
  }
  async function navegar(caminho = "/administracao/#pessoas-acessos") {
    const destino = new URL(caminho, app.base);
    const antes = carregamentos;
    const navegacao = await call("Page.navigate", { url: destino.href });
    if (navegacao.errorText) throw new Error(`Não abriu ${caminho}: ${navegacao.errorText}`);
    // Ao trocar cookies, navegar à mesma URL pode só alterar o fragmento. A resposta
    // deve ser pedida de novo para conferir as permissões da nova sessão.
    if (!navegacao.loaderId) await call("Page.reload", { ignoreCache: true });
    await esperar(() => carregamentos > antes && evaluate(`document.readyState === 'complete' && location.pathname === ${JSON.stringify(destino.pathname)} && location.search === ${JSON.stringify(destino.search)} && location.hash === ${JSON.stringify(destino.hash)}`), `Não abriu ${caminho}`);
    assert.ok(await evaluate("!document.title.includes('Não encontrado') && !document.title.includes('Algo deu errado')"), caminho);
    await evaluate("document.fonts.ready.then(() => true)");
  }
  async function pronta() {
    await esperar(() => evaluate(`!!document.querySelector('${secao} .acao-icone')`), "Os botões React da lista não montaram.");
  }
  async function tamanho(width) {
    await call("Emulation.setDeviceMetricsOverride", { width, height: width < 900 ? 844 : 1000, deviceScaleFactor: 1, mobile: width < 900 });
  }
  async function clicar(seletor) {
    const ponto = await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(seletor)});
      if (!el) throw new Error('Elemento ausente: ' + ${JSON.stringify(seletor)});
      el.scrollIntoView({ block: 'center', inline: 'center' });
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, width: r.width, height: r.height };
    })()`);
    assert.ok(ponto.width > 0 && ponto.height > 0, `Elemento visível: ${seletor}`);
    await call("Input.dispatchMouseEvent", { type: "mousePressed", x: ponto.x, y: ponto.y, button: "left", clickCount: 1 });
    await call("Input.dispatchMouseEvent", { type: "mouseReleased", x: ponto.x, y: ponto.y, button: "left", clickCount: 1 });
  }
  async function mudou(antes, campos) {
    await esperar(() => carregamentos > antes && evaluate(`document.readyState === 'complete' && ${JSON.stringify(Object.entries(campos))}.every(([k,v]) => new URLSearchParams(location.search).get(k) === v)`), `O formulário não aplicou ${JSON.stringify(campos)}`);
    await pronta();
  }
  async function selecionar(nome, valor) {
    const antes = carregamentos;
    await evaluate(`(() => {
      const campo = document.querySelector('${secao} select[name=${nome}]');
      campo.value = ${JSON.stringify(valor)};
      campo.dispatchEvent(new Event('change', { bubbles: true }));
      return true;
    })()`);
    await mudou(antes, { [nome]: valor });
  }
  async function buscar(valor) {
    const antes = carregamentos;
    await evaluate(`(() => {
      const campo = document.querySelector('${secao} input[name=q]');
      campo.value = ${JSON.stringify(valor)};
      campo.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    })()`);
    await clicar(`${secao} form:has(input[name=q]) button[type=submit]`);
    await mudou(antes, { q: valor });
  }
  const ids = () => evaluate(`[...document.querySelectorAll('${linhas}')].map(tr => Number(tr.dataset.pessoa))`);
  const linha = (pessoaId) => `${linhas}[data-pessoa="${pessoaId}"]`;
  async function foto(nome, seletor = secao) {
    await evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))");
    assert.ok(await evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), `Overflow horizontal da página: ${nome}`);
    const clip = await evaluate(`(() => {
      const r = document.querySelector(${JSON.stringify(seletor)}).getBoundingClientRect();
      const x = Math.max(0, Math.floor(r.left + scrollX - 8));
      return { x, y: Math.max(0, Math.floor(r.top + scrollY - 8)), width: Math.min(innerWidth - x, Math.ceil(r.width + 16)), height: Math.ceil(r.height + 16), scale: 1 };
    })()`);
    const captura = await call("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip });
    await writeFile(path.join(imagens, `${++capturas}-${nome}.png`), Buffer.from(captura.data, "base64"));
    process.stderr.write(`[qa] ${nome}\n`);
  }
  async function menuInteiro(seletor) {
    assert.ok(await evaluate(`(() => {
      const el = document.querySelector(${JSON.stringify(seletor)});
      if (!el) return false;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      for (let pai = el.parentElement; pai; pai = pai.parentElement) {
        const s = getComputedStyle(pai), p = pai.getBoundingClientRect();
        if (/(auto|scroll|hidden|clip)/.test(s.overflowY) && (r.top < p.top - 1 || r.bottom > p.bottom + 1)) return false;
        if (/(auto|scroll|hidden|clip)/.test(s.overflowX) && (r.left < p.left - 1 || r.right > p.right + 1)) return false;
      }
      return true;
    })()`), `Menu cortado pelo contêiner: ${seletor}`);
  }

  await tamanho(1440);
  await sessao(administrador);
  await navegar();
  await pronta();
  assert.equal((await ids()).length, 6, "A primeira página deve mostrar seis pessoas.");
  assert.equal(await evaluate(`document.querySelector('${secao} select[name=por_pagina]').value`), "6");
  assert.deepEqual(await evaluate(`[...document.querySelectorAll('${secao} thead th')].map(th => th.textContent.trim())`), ["Nome", "Perfil", "Setor", "E-mail", "Registro", "Opções"]);
  const primeiraPagina = await ids();
  const antesDaPagina = carregamentos;
  await clicar(`${secao} .usuarios-paginacao a[href*="pagina=2"]`);
  await mudou(antesDaPagina, { pagina: "2" });
  assert.equal((await ids()).length, 6);
  assert.ok((await ids()).every((id) => !primeiraPagina.includes(id)), "Paginar não repete a página anterior.");
  assert.equal(await evaluate("location.hash"), "#pessoas-acessos");
  await selecionar("por_pagina", "20");
  assert.equal((await ids()).length, 20, "A troca de tamanho volta à primeira página.");

  // Os quatro estados são enviados pelo formulário, e não apenas escondidos no navegador.
  for (const [situacao, esperadas] of [
    ["bloqueados", [bloqueada.id]], ["inativos", [inativa.id]], ["sem_acesso", [semAcesso.id]],
  ]) {
    await selecionar("situacao", situacao);
    assert.deepEqual(await ids(), esperadas, situacao);
  }
  await selecionar("por_pagina", "50");
  await selecionar("situacao", "ativos");
  assert.deepEqual(new Set(await ids()), new Set(pessoas.filter((p) => p.ativo && !p.bloqueada).map((p) => p.id)));
  await selecionar("situacao", "todos");
  assert.equal((await ids()).length, pessoas.length);
  for (const termo of ["barbara comunicacao", emailLongo, "relacoes institucionais", "comunicacao estrategica"]) {
    await buscar(termo);
    assert.deepEqual(await ids(), [barbara.id], `Busca sem acentos e com +: ${termo}`);
    assert.equal(await evaluate(`document.querySelector('${secao} input[name=q]').value`), termo);
  }
  await buscar("nome que não existe na equipe");
  assert.deepEqual(await ids(), []);
  await foto("busca-sem-resultados");
  await buscar("fabio");
  await selecionar("por_pagina", "6");
  await selecionar("situacao", "ativos");
  const antesDaPaginaFiltrada = carregamentos;
  await clicar(`${secao} .usuarios-paginacao a[href*="pagina=2"]`);
  await mudou(antesDaPaginaFiltrada, { pagina: "2", q: "fabio", situacao: "ativos", por_pagina: "6" });
  assert.equal((await ids()).length, 6, "Paginar preserva busca e situação.");
  await buscar("");
  await selecionar("situacao", "todos");

  // Foto real e iniciais usam o mesmo lugar, imediatamente à esquerda do nome.
  await esperar(() => evaluate(`document.querySelector('${linha(barbara.id)} img.usuarios-foto')?.complete && document.querySelector('${linha(barbara.id)} img.usuarios-foto')?.naturalWidth > 0`), "A foto de perfil não carregou.");
  assert.ok(await evaluate(`(() => {
    const tr = document.querySelector('${linha(barbara.id)}');
    const foto = tr.querySelector('.usuarios-avatar').getBoundingClientRect();
    const nome = tr.querySelector('.usuarios-nome').getBoundingClientRect();
    return foto.right <= nome.left + 1 && Math.abs((foto.top + foto.height / 2) - (nome.top + nome.height / 2)) < 25;
  })()`), "Foto à esquerda do nome, na mesma linha.");
  assert.ok(await evaluate(`document.querySelector('${linha(admin.id)} .usuarios-iniciais')?.textContent.trim().length >= 1`), "Pessoa sem foto exibe iniciais.");
  assert.equal(await evaluate(`document.querySelector('${linha(barbara.id)} .usuarios-nome').textContent.trim()`), nomeLongo, "O nome completo permanece no DOM.");
  assert.equal(await evaluate(`document.querySelector('${linha(barbara.id)} time').getAttribute('datetime')`), "2026-11-12", "Registro usa a data da conta.");

  // A administração comum mantém os limites da própria conta e da conta de socorro.
  assert.ok(await evaluate(`!document.querySelector('${linha(admin.id)} .acao-excluir') && !document.querySelector('${linha(admin.id)} form[action$="/acesso/"]')`), "Não pode excluir nem bloquear a própria conta.");
  assert.ok(await evaluate(`!document.querySelector('${linha(socorro.id)} a.usuarios-avatar') && !document.querySelector('${linha(socorro.id)} .acao-editar') && !document.querySelector('${linha(socorro.id)} .acao-excluir') && !document.querySelector('${linha(socorro.id)} .usuarios-opcoes')`), "Conta de socorro protegida do administrador comum.");
  assert.ok(await evaluate(`!!document.querySelector('${linha(leitora.id)} .acao-editar') && !!document.querySelector('${linha(leitora.id)} .acao-excluir')`), "Administrador pode gerenciar conta de leitura.");

  for (const width of [1440, 1024, 390, 360]) {
    await tamanho(width);
    await evaluate(`document.querySelector('${secao} .usuarios-rolagem').scrollLeft = 0; true`);
    for (const tema of ["dia", "noite"]) {
      await evaluate(`document.documentElement.dataset.tema = ${JSON.stringify(tema)}; true`);
      await foto(`lista-${width}-${tema}`);
    }
    await clicar(`${linha(barbara.id)} .usuarios-opcoes > summary`);
    assert.ok(await evaluate(`(() => {
      const tr = document.querySelector('${linha(barbara.id)}');
      return [...tr.querySelectorAll('.acao-editar, .acao-excluir, .usuarios-opcoes > summary')].every(el => {
        const r = el.getBoundingClientRect();
        const td = el.closest('td').getBoundingClientRect();
        return r.width > 0 && r.height > 0 && r.left >= td.left - 1 && r.right <= td.right + 1;
      });
    })()`), `Ações cabem na célula em ${width}px.`);
    await menuInteiro(`${linha(barbara.id)} .usuarios-menu`);
    await clicar(`${linha(barbara.id)} .usuarios-opcoes > summary`);
  }

  // Menus na última linha precisam expandir o contêiner sem cortar os itens.
  await buscar("barbara comunicacao");
  for (const width of [390, 360]) {
    await tamanho(width);
    await clicar(`${linha(barbara.id)} .usuarios-equipes-mais > summary`);
    await menuInteiro(`${linha(barbara.id)} .usuarios-equipes-lista`);
    await foto(`setores-abertos-${width}`);
    await clicar(`${linha(barbara.id)} .usuarios-equipes-mais > summary`);
    await clicar(`${linha(barbara.id)} .usuarios-opcoes > summary`);
    await menuInteiro(`${linha(barbara.id)} .usuarios-menu`);
    await foto(`opcoes-abertas-${width}`);
    await clicar(`${linha(barbara.id)} .usuarios-opcoes > summary`);
  }

  // Usa o botão real React; Cancelar fecha o diálogo e não envia a exclusão.
  await clicar(`${linha(barbara.id)} .usuarios-opcoes > summary`);
  await clicar(`${linha(barbara.id)} .acao-excluir`);
  await esperar(() => evaluate("!!document.querySelector('dialog.acao-dialogo-excluir[open]')"), "A confirmação React não abriu.");
  assert.equal(await evaluate("document.activeElement?.textContent.trim()"), "Cancelar");
  await foto("confirmacao-excluir-360", "dialog.acao-dialogo-excluir");
  await clicar("dialog.acao-dialogo-excluir button[type=button]");
  await esperar(() => evaluate("!document.querySelector('dialog.acao-dialogo-excluir[open]')"), "Cancelar não fechou o diálogo.");
  assert.ok(await app.banco.um("SELECT id FROM core_responsavel WHERE id = ?", [barbara.id]), "Cancelar preserva a pessoa.");
  assert.ok(await app.banco.um("SELECT id FROM auth_user WHERE id = ?", [barbara.usuarioId]), "Cancelar preserva a conta.");

  // A conta de socorro pode administrar as demais e mantém as proteções próprias.
  await sessao(superAdministrador);
  await navegar();
  await pronta();
  assert.ok(await evaluate(`!!document.querySelector('${linha(admin.id)} .acao-excluir') && !!document.querySelector('${linha(socorro.id)} .usuarios-opcoes') && !document.querySelector('${linha(socorro.id)} .acao-excluir') && !document.querySelector('${linha(socorro.id)} form[action$="/acesso/"]')`), "Superusuário gerencia outras contas sem excluir ou bloquear a própria.");

  // Uma conta de leitura não alcança nem a tabela nem os controles por URL direta.
  assert.equal((await leitura.get("/administracao/")).status, 403);
  await sessao(leitura);
  await navegar();
  assert.ok(await evaluate(`!document.querySelector('${secao}') && document.body.textContent.includes('Sem permissão')`), "A lista não vaza para a conta de leitura.");
  assert.deepEqual(erros, [], "Erros JavaScript no Chrome.");
  console.log(`OK: filtros, paginação, busca, fotos, permissões e cancelamento; ${capturas} capturas em ${imagens}`);
} finally {
  try { ws?.close(); } catch { /* Já fechado. */ }
  chrome?.kill();
  await app.encerrar();
}
