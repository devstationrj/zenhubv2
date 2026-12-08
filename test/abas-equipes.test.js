import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { subir, abrirEventos } from "./apoio-web.js";
import { ABAS_DO_PAINEL, acessosDaEquipe, liberarAba, salvarAbasDaEquipe } from "../backend/dominio/configuracao.js";
import { equipePorId, excluirEquipe, salvarEquipe } from "../backend/dominio/equipes.js";
import { criarGravacoesDosQuadros } from "../backend/dominio/quadros.js";
import { criarGravacoesDoChat } from "../backend/dominio/chat.js";
import { inserir } from "../backend/dominio/repositorio.js";
import { hojeNoFuso } from "../backend/dominio/tempo.js";

let app, conta, pessoa, times, nav;
const todas = ABAS_DO_PAINEL.map((a) => a.aba);
before(async () => {
  app = await subir({ equipeAutomatica: false }); conta = {}; pessoa = {}; nav = {};
  for (const [nome, grupo, superusuario] of [["dono", null, true], ["ana", "Marketing", false], ["bruno", "Marketing", false], ["admin", "Administracao", false], ["leitor", "Diretoria", false], ["solto", "Marketing", false]]) {
    conta[nome] = await app.criarConta(nome, grupo, { pessoa: `Pessoa ${nome}`, superusuario });
    pessoa[nome] = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [conta[nome]])).id;
    nav[nome] = app.navegador(); await nav[nome].entrar(nome); await nav[nome].get("/demandas/");
  }
  const m = await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", lider: pessoa.ana, membros: [pessoa.admin, pessoa.leitor] });
  const c = await salvarEquipe(app.banco, { nome: "Corporativo", cor: "verde", lider: pessoa.bruno });
  times = { marketing: m.id, corporativo: c.id };
});
after(() => app.encerrar());
beforeEach(async () => {
  await app.banco.executar("DELETE FROM core_equipeaba");
  await app.banco.executar("DELETE FROM core_configuracao WHERE chave LIKE 'aba_%_visivel'");
  await app.banco.executar("DELETE FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [times.corporativo, pessoa.ana]);
});
async function configurar(abas, equipe = times.marketing) {
  const estado = await acessosDaEquipe(app.banco, equipe);
  assert.equal((await salvarAbasDaEquipe(app.banco, equipe, abas, estado.versao)).ok, true);
}
const menu = (t) => t.slice(t.indexOf('<nav class="navtopo-abas"'), t.indexOf('<div class="navtopo-conta"'));

test("sem personalização, acessos atuais continuam e abas em desenvolvimento permanecem restritas", async () => {
  assert.equal((await nav.ana.get("/agenda/")).status, 200);
  assert.equal((await nav.ana.get("/perfis/")).status, 404);
  assert.equal((await nav.dono.get("/perfis/")).status, 200);
  assert.equal((await nav.ana.get("/administracao/")).status, 403);
});

test("Administração oferece todas as abas, agrupadas, e controle de Corporativo por equipe", async () => {
  const pagina = await nav.dono.get(`/administracao/equipes/${times.marketing}/abas/`);
  assert.equal(pagina.status, 200);
  for (const aba of todas) assert.ok(pagina.texto.includes(`name="abas" value="${aba}"`), aba);
  assert.match(pagina.texto, /Corpora/); assert.match(pagina.texto, /várias equipes/);
  assert.match((await nav.dono.get("/administracao/?secao=permissoes")).texto, /Abas por equipe/);
});

test("só superusuário configura; POST exige CSRF, equipe válida, aba conhecida e versão atual", async () => {
  const rota = `/administracao/equipes/${times.marketing}/abas/`;
  const estado = await acessosDaEquipe(app.banco, times.marketing);
  assert.equal((await nav.admin.get(rota)).status, 403);
  assert.equal((await nav.ana.post(rota, { abas: todas, versao: estado.versao })).status, 403);
  assert.equal((await nav.dono.post(rota, { abas: todas, versao: estado.versao }, { comCsrf: false })).status, 403);
  assert.equal((await nav.dono.post(rota, { abas: ["inventada"], versao: estado.versao })).status, 400);
  assert.equal((await nav.dono.post(rota, { abas: todas })).status, 409);
  assert.equal((await nav.dono.get("/administracao/equipes/999999/abas/")).status, 404);
  assert.equal((await app.banco.consultar("SELECT * FROM core_equipeaba")).length, 0);
});

test("liberar Corporativo para uma equipe não libera a outra; bloquear remove do menu e URL direta", async () => {
  await configurar(["visao", "equipe", "perfis"]);
  assert.equal((await nav.ana.get("/perfis/")).status, 200);
  assert.equal((await nav.bruno.get("/perfis/")).status, 404);
  assert.equal((await nav.ana.get("/cadastro/perfil/novo/")).status, 200);
  const t = (await nav.ana.get("/")).texto;
  assert.match(menu(t), /href="\/perfis\/"/); assert.doesNotMatch(menu(t), /href="\/agenda\/"|href="\/projetos\/"|href="\/demandas\/"/);
  assert.doesNotMatch(t, /data-rotulo="Nova demanda"|Criar meu primeiro quadro/);
});

test("rotas de ação, formas genéricas, aliases, maiúsculas e HTML parcial obedecem ao bloqueio", async () => {
  await configurar(["visao", "equipe"]);
  for (const caminho of ["/agenda/", "/agenda/nova/", "/demandas/", "/demandas/importar/trello/", "/DEMANDAS/", "/esteira/", "/pauta/", "/fluxo/", "/canais/", "/metricas/", "/cadastro/projeto/novo/", "/cadastro/arquivo/novo/", "/cadastro/influenciador/novo/", "/demandas/?parcial=principal"]) assert.equal((await nav.ana.get(caminho)).status, 404, caminho);
  assert.equal((await nav.ana.post("/demandas/novo/", { nome: "Não criar" })).status, 404);
  assert.equal(await app.banco.um("SELECT id FROM core_quadro WHERE nome = 'Não criar'"), undefined);
});

test("restrição não concede Administração ou edição e superusuário mantém o painel completo", async () => {
  await configurar(todas);
  assert.equal((await nav.ana.get("/administracao/")).status, 403);
  assert.equal((await nav.leitor.get("/agenda/nova/")).status, 403);
  await configurar([]);
  for (const caminho of ["/", "/agenda/", "/perfis/", "/equipe/", "/administracao/"]) assert.equal((await nav.dono.get(caminho)).status, 200, caminho);
});

test("múltiplas equipes combinam liberações; remover vínculo retira permissões da equipe antiga", async () => {
  await configurar(["visao", "equipe"]);
  await configurar(["perfis"], times.corporativo);
  await app.banco.inserir("core_equipemembro", { equipe_id: times.corporativo, pessoa_id: pessoa.ana });
  assert.equal((await nav.ana.get("/perfis/")).status, 200);
  await app.banco.executar("DELETE FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [times.corporativo, pessoa.ana]);
  assert.equal((await nav.ana.get("/perfis/")).status, 404);
});

test("conta sem equipe não vê nada e cai no perfil; raiz redireciona ao primeiro destino permitido", async () => {
  // Chamados e Mural são abas gerais; Chamados é a primeira no menu atual.
  await configurar(["equipe"]);
  assert.equal((await nav.ana.get("/")).local, "/chamados/");
  assert.equal((await nav.ana.get("/equipe/")).status, 200);
  // Conta sem equipe nao ve aba nenhuma (05/11/2026): a raiz cai no perfil.
  assert.equal((await nav.solto.get("/agenda/")).status, 404);
  assert.equal((await nav.solto.get("/mural/")).status, 404);
  assert.equal((await nav.solto.get("/chamados/")).status, 404);
  assert.equal((await nav.solto.get("/")).local, "/contas/perfil/");
  assert.match((await nav.solto.get("/contas/perfil/")).texto, /ainda não está em uma equipe/);
  await configurar([]);
  assert.equal((await nav.ana.get("/")).local, "/chamados/");
  assert.equal((await nav.ana.get("/mural/")).status, 200);
  assert.equal((await nav.ana.get("/contas/perfil/")).status, 200);
  assert.equal((await nav.ana.get("/contas/senha/")).local, "/contas/sessoes/#senha");
  assert.equal((await nav.ana.get("/contas/sessoes/")).status, 200);
});

test("Equipe mostra só o organograma próprio; query não entra na equipe de outra pessoa", async () => {
  const t = (await nav.ana.get("/equipe/")).texto;
  assert.match(t, /Organograma de Marketing/); assert.match(t, /Pessoa ana/); assert.match(t, /Pessoa leitor/);
  assert.doesNotMatch(t, /Pessoa bruno|Organograma de Corporativo/);
  assert.equal((await nav.ana.get(`/equipe/?equipe=${times.corporativo}`)).status, 404);
  assert.equal((await nav.ana.get("/equipe/?equipe=abc")).status, 404);
  assert.equal((await nav.solto.get("/equipe/")).status, 404, "sem equipe, nem a aba Equipe");
});

test("pessoa de várias equipes escolhe organograma sem misturar membros nem liderança", async () => {
  await app.banco.inserir("core_equipemembro", { equipe_id: times.corporativo, pessoa_id: pessoa.ana });
  const t = (await nav.ana.get(`/equipe/?equipe=${times.corporativo}&parcial=principal`)).texto;
  assert.match(t, /Suas equipes/); assert.match(t, /Organograma de Corporativo/); assert.match(t, /Pessoa bruno/);
  assert.doesNotMatch(t, /Pessoa leitor|Pessoa admin/);
});

test("Visão geral e notificações não revelam agenda, projetos, quadros ou números bloqueados", async () => {
  const hoje = hojeNoFuso(app.config.fuso);
  await inserir(app.banco, "itemagenda", { titulo: "AGENDA RESTRITA", data: hoje, tipo: "reuniao", visibilidade: "todos" });
  await inserir(app.banco, "projeto", { nome: "PROJETO RESTRITO", status: "andamento" });
  const g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub }); await g.criarQuadro({ id: conta.ana }, "QUADRO RESTRITO");
  await app.banco.inserir("core_notificacao", { usuario_id: conta.ana, tipo: "agenda", texto: "NOTIFICAÇÃO RESTRITA", link: "/agenda/1/", lida: 0, criado_em: "2026-10-22 12:00:00.000000" });
  await configurar(["visao", "equipe"]);
  const t = (await nav.ana.get("/")).texto;
  assert.doesNotMatch(t, /AGENDA RESTRITA|PROJETO RESTRITO|QUADRO RESTRITO|data-fonte="vendas"|data-fonte="anuncios"/);
  assert.doesNotMatch((await nav.ana.get("/notificacoes/")).texto, /NOTIFICAÇÃO RESTRITA/);
  assert.equal((await nav.ana.get("/notificacoes/1/abrir/")).status, 404);
  assert.equal((await nav.ana.post("/visao/preferencia/", { prioridade: "demandas" })).status, 400);
});

test("agenda permitida com projetos bloqueados mostra os compromissos e omite os projetos", async () => {
  await configurar(["visao", "agenda"]);
  const t = (await nav.ana.get("/")).texto;
  assert.match(t, /AGENDA RESTRITA/); assert.doesNotMatch(t, /PROJETO RESTRITO|Projetos em andamento/);
});

test("SSE não entrega frases de módulos bloqueados e mudança de permissão encerra a conexão antiga", async () => {
  await configurar(["visao", "equipe"]);
  const f = await abrirEventos(app.base, nav.ana.cookies, "assuntos=agenda,canais,equipe,chat,administracao");
  try {
    app.hub.publicar("agenda", { privado: "agenda" }); app.hub.publicar("canais", { privado: "métricas" }); app.hub.publicar("chat", { privado: "chat" });
    app.hub.publicar("equipe");
    assert.ok(await f.esperar((eventos) => eventos.some((e) => e.evento === "mudou" && e.dados.assunto === "equipe")));
    assert.equal(f.eventos.filter((e) => e.dados?.privado).length, 0);
    const estado = await acessosDaEquipe(app.banco, times.marketing);
    const r = await nav.dono.post(`/administracao/equipes/${times.marketing}/abas/`, { versao: estado.versao, abas: ["equipe"] });
    assert.equal(r.status, 303);
    assert.ok(await f.esperar((eventos) => eventos.some((e) => e.evento === "permissoes")));
  } finally { await f.fechar(); }
});

test("chat não expõe referências nem oferece compartilhamento de módulos bloqueados", async () => {
  await liberarAba(app.banco, "chat", true);
  const g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  const q = await g.criarQuadro({ id: conta.ana }, "QUADRO SECRETO NO CHAT");
  const gc = criarGravacoesDoChat({ banco: app.banco, hub: app.hub }); const conversa = await gc.abrirDireta({ id: conta.ana }, conta.bruno);
  await gc.enviar({ id: conta.ana }, { id: conversa, tipo: "direta" }, "", { tipo: "quadro", ref_id: q });
  await configurar(["chat", "visao", "equipe"]);
  const t = (await nav.ana.get(`/chat/${conversa}/?parcial=mensagens`)).texto;
  assert.doesNotMatch(t, /QUADRO SECRETO NO CHAT/);
  const lista = JSON.parse((await nav.ana.get("/chat/compartilhaveis/")).texto);
  for (const chave of ["quadros", "listas", "cartoes", "trabalhos"]) assert.deepEqual(lista[chave], []);
  assert.equal((await nav.ana.post(`/chat/${conversa}/compartilhar/`, { tipo: "quadro", ref: q })).status, 404);
});

test("duas telas de configuração não sobrescrevem decisões; restaurar padrão preserva a equipe", async () => {
  const estado = await acessosDaEquipe(app.banco, times.marketing);
  assert.equal((await salvarAbasDaEquipe(app.banco, times.marketing, ["equipe"], estado.versao)).ok, true);
  assert.equal((await salvarAbasDaEquipe(app.banco, times.marketing, todas, estado.versao)).conflito, true);
  const atual = await acessosDaEquipe(app.banco, times.marketing);
  assert.equal((await salvarAbasDaEquipe(app.banco, times.marketing, [], atual.versao, true)).ok, true);
  assert.equal((await nav.ana.get("/agenda/")).status, 200);
  assert.ok(await equipePorId(app.banco, times.marketing));
});

test("excluir equipe limpa regras sem apagar pessoas ou contas", async () => {
  const e = await salvarEquipe(app.banco, { nome: "Temporária para permissões", cor: "cinza", membros: [pessoa.solto] });
  await configurar(["equipe"], e.id); await excluirEquipe(app.banco, e.id);
  assert.equal((await app.banco.consultar("SELECT * FROM core_equipeaba WHERE equipe_id = ?", [e.id])).length, 0);
  assert.ok(await app.banco.um("SELECT id FROM auth_user WHERE id = ?", [conta.solto]));
});


test("05.7.5: ler todas preserva avisos de abas não autorizadas e de outras contas",async()=>{
  const add=(uid,tipo,texto,link)=>app.banco.inserir("core_notificacao",{usuario_id:uid,tipo,texto,link,lida:0,criado_em:"2026-12-08 10:00:00"});
  const visible=await add(conta.ana,"agenda","Auditoria agenda","/agenda/");
  const hidden=await add(conta.ana,"demanda","Auditoria demanda","/demandas/");
  const other=await add(conta.bruno,"agenda","Auditoria outra conta","/agenda/");
  const lida=async id=>Number((await app.banco.um("SELECT lida FROM core_notificacao WHERE id=?",[id])).lida);
  await configurar(["agenda"]);
  assert.equal((await nav.ana.get("/agenda/")).status,200);
  assert.equal((await nav.ana.get("/demandas/")).status,404);
  const before=await nav.ana.get("/notificacoes/");
  assert.match(before.texto,/Auditoria agenda/);assert.doesNotMatch(before.texto,/Auditoria demanda/);
  assert.equal((await nav.ana.post("/notificacoes/ler-todas/",{},{cabecalhos:{"X-Requested-With":"fetch"}})).status,204);
  assert.equal(await lida(visible),1);assert.equal(await lida(hidden),0);assert.equal(await lida(other),0);
  await configurar(["agenda","demandas"]);
  assert.match((await nav.ana.get("/notificacoes/")).texto,/Auditoria demanda/);
  assert.equal((await nav.ana.post("/notificacoes/ler-todas/",{},{cabecalhos:{"X-Requested-With":"fetch"}})).status,204);
  assert.equal(await lida(hidden),1);assert.equal(await lida(other),0);
});
