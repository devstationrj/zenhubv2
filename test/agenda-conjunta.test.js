import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { subir, abrirEventos } from "./apoio-web.js";
import { salvarEquipe, excluirEquipe } from "../backend/dominio/equipes.js";
import * as repo from "../backend/dominio/repositorio.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";

let app, pasta, hoje, equipes, contas, pessoas;
const ITEM = { hora: "10:00", tipo: "reuniao", canal: "", equipe: "", observacoes: "", visibilidade: "conjunta" };
const criar = async (titulo, dados = {}) => {
  await contas.ana.get("/agenda/nova/");
  const r = await contas.ana.post("/agenda/nova/", { ...ITEM, titulo, data: hoje, equipes: equipes.slice(0, 2), ...dados });
  assert.equal(r.status, 302, r.texto.slice(-1000));
  return app.banco.um("SELECT * FROM core_itemagenda WHERE titulo = ?", [titulo]);
};
const editar = async (quem, item, dados = {}) => {
  const rota = `/agenda/${item.id}/editar/`;
  await quem.get(rota);
  return quem.post(rota, { ...ITEM, titulo: item.titulo, data: item.data, equipes: equipes.slice(0, 2), ...dados });
};
before(async () => {
  pasta = await mkdtemp(path.join(os.tmpdir(), "central-agenda-teste-"));
  app = await subir({ config: { pastaMidia: pasta } });
  hoje = hojeNoFuso(app.config.fuso); pessoas = {}; contas = {};
  for (const [nome, grupo] of [["ana", "Marketing"], ["bia", "Marketing"], ["caio", "Marketing"], ["leitor", "Diretoria"], ["admin", "Administracao"]]) {
    await app.criarConta(nome, grupo, { pessoa: nome });
    pessoas[nome] = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
    contas[nome] = app.navegador(); await contas[nome].entrar(nome);
  }
  equipes = [];
  for (const [nome, membros] of [["Marketing", [pessoas.ana]], ["Corporativo", [pessoas.bia, pessoas.leitor]], ["Financeiro", [pessoas.caio]]]) equipes.push((await salvarEquipe(app.banco, { nome, cor: "azul", membros })).id);
});
after(async () => { await app?.encerrar(); if (pasta) await rm(pasta, { recursive: true, force: true }); });

test("três modos e três apresentações filtram sem duplicar ou abrir outra equipe", async () => {
  const conjunto = await criar("Encontro entre equipes");
  const particular = await criar("Compromisso particular", { visibilidade: "pessoal", equipes: [] });
  await criar("Planejamento de Marketing", { visibilidade: "equipe", equipe: equipes[0], equipes: [] });
  await repo.inserir(app.banco, "itemagenda", { titulo: "Restrito ao Corporativo", data: hoje, visibilidade: "equipe", equipe: equipes[1], responsavel: pessoas.bia });
  for (const ver of ["mes", "semana", "lista"]) {
    const conjunta = await contas.ana.get(`/agenda/?modo=conjunta&equipes=${equipes[0]},${equipes[1]}&ver=${ver}`);
    assert.equal(conjunta.status, 200);
    assert.match(conjunta.texto, /Encontro entre equipes/);
    assert.match(conjunta.texto, /Compromisso particular/);
    assert.doesNotMatch(conjunta.texto, /Restrito ao Corporativo/);
    const equipe = await contas.ana.get(`/agenda/?modo=equipe&equipes=${equipes[0]}&ver=${ver}`);
    assert.match(equipe.texto, /Encontro entre equipes/);
    assert.match(equipe.texto, /Planejamento de Marketing/);
    assert.doesNotMatch(equipe.texto, /Compromisso particular/);
    const pessoal = await contas.ana.get(`/agenda/?modo=pessoal&ver=${ver}`);
    assert.match(pessoal.texto, /Compromisso particular/);
    assert.match(pessoal.texto, /Encontro entre equipes/); // próprio organizador: não exige aceite
    assert.match(pessoal.texto, /Planejamento de Marketing/);
    assert.doesNotMatch(pessoal.texto, /Restrito ao Corporativo/);
    assert.match((await contas.bia.get(`/agenda/?modo=equipe&equipes=${equipes[1]}&ver=${ver}`)).texto, /Encontro entre equipes/);
    const parcial = await contas.ana.get(`/agenda/?modo=conjunta&equipes=${equipes[0]},${equipes[1]}&ver=${ver}&parcial=principal`);
    assert.equal((parcial.texto.match(/Encontro entre equipes/g) || []).length, ver === "mes" ? 2 : 1, "um só cartão, mesmo compartilhado com duas equipes");
  }
  for (const nome of ["bia", "caio", "admin", "leitor"]) assert.equal((await contas[nome].get(`/agenda/${particular.id}/`)).status, 404);
  assert.equal((await contas.caio.get(`/agenda/${conjunto.id}/`)).status, 404);
  assert.equal((await contas.ana.get(`/agenda/?modo=equipe&equipes=${equipes[1]}`)).status, 404);
  assert.equal((await contas.admin.get(`/agenda/?modo=equipe&equipes=${equipes[1]}`)).status, 200);
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_itemagenda WHERE titulo = ?", [conjunto.titulo])).n, 1);
});

test("formulário sugere o modo, preserva seleção e mantém filtros nos links", async () => {
  const rota = `/agenda/nova/?modo=conjunta&equipes=${equipes[0]},${equipes[1]}&data=${hoje}`;
  const form = await contas.ana.get(rota);
  assert.match(form.texto, /value="conjunta" selected/);
  for (const id of equipes.slice(0, 2)) assert.match(form.texto, new RegExp(`name="equipes" value="${id}" checked`));
  const pessoal = await contas.ana.get("/agenda/nova/?modo=pessoal");
  assert.match(pessoal.texto, /value="pessoal" selected/);
  assert.doesNotMatch(pessoal.texto, /<option value="todos"/);
  const pagina = await contas.ana.get(`/agenda/?modo=equipe&equipes=${equipes[0]}`);
  assert.match(pagina.texto, new RegExp(`href="\\?ver=semana&amp;modo=equipe&amp;equipes=${equipes[0]}"`));
  assert.match(pagina.texto, new RegExp(`data=${hoje}&amp;next=[^"]+&amp;modo=equipe&amp;equipes=${equipes[0]}`));
  const item = await criar("Pré-seleção na edição");
  const edicao = await contas.bia.get(`/agenda/${item.id}/editar/`);
  for (const id of equipes.slice(0, 2)) assert.match(edicao.texto, new RegExp(`name="equipes" value="${id}" checked`));
});

test("validação rejeita equipes inexistentes e conflito não altera os vínculos", async () => {
  for (const ids of [[], [999999], ["abc"]]) {
    await contas.ana.get("/agenda/nova/");
    const r = await contas.ana.post("/agenda/nova/", { ...ITEM, titulo: "Não gravar", data: hoje, equipes: ids });
    assert.equal(r.status, 200); assert.match(r.texto, /com-erro/);
  }
  assert.equal(await app.banco.um("SELECT id FROM core_itemagenda WHERE titulo = 'Não gravar'"), undefined);
  const item = await criar("Transação dos vínculos");
  const conflito = await editar(contas.ana, item, { equipes: [equipes[2]], versao: "2000-01-01 00:00:00" });
  assert.equal(conflito.status, 200); assert.match(conflito.texto, /Não salvei/);
  assert.equal((await contas.caio.get(`/agenda/${item.id}/`)).status, 404);
  const valido = await editar(contas.ana, item, { visibilidade: "pessoal" });
  assert.equal(valido.status, 302);
  assert.deepEqual((await repo.obter(app.banco, "itemagenda", item.id)).equipes, []);
});

// pg-mem aceita BEGIN/ROLLBACK, mas não desfaz gravações. O driver PostgreSQL
// tem seu protocolo de transação testado em banco.test.js; aqui usamos SQLite.
test("rollback preserva evento e equipes se a gravação dos vínculos falhar", { skip: process.env.TESTE_BANCO === "pg" ? "pg-mem não implementa rollback" : false }, async () => {
  const item = await criar("Rollback do compartilhamento");
  await assert.rejects(repo.atualizar(app.banco, "itemagenda", item.id, { titulo: "Perdido", equipes: [999999] }));
  assert.equal((await repo.obter(app.banco, "itemagenda", item.id)).titulo, item.titulo);
  assert.deepEqual((await repo.obter(app.banco, "itemagenda", item.id)).equipes.sort(), equipes.slice(0, 2).sort());
});

test("equipes editam um compromisso único, preservando o criador e as regras de leitura", async () => {
  const item = await criar("Criador fora das equipes escolhidas", { equipes: [equipes[1]] });
  assert.equal((await editar(contas.bia, item, { equipes: [equipes[1]], titulo: "Atualizado pelo Corporativo" })).status, 302);
  assert.equal((await repo.obter(app.banco, "itemagenda", item.id)).responsavel_id, pessoas.ana);
  assert.match((await contas.ana.get(`/agenda/${item.id}/`)).texto, /Atualizado pelo Corporativo/);
  assert.equal((await contas.leitor.post(`/agenda/${item.id}/mover/`, { data: hoje })).status, 403);
  const movido = await contas.bia.post(`/agenda/${item.id}/mover/`, { data: somarDias(hoje, 1), de: hoje }, { cabecalhos: { "X-Requested-With": "fetch" } });
  assert.equal(movido.status, 204);
  assert.equal((await repo.obter(app.banco, "itemagenda", item.id)).data, somarDias(hoje, 1));
});

test("mídias, detalhes e ações deixam de ser acessíveis ao retirar uma equipe", async () => {
  const item = await criar("Fotos da reunião");
  const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
  await contas.ana.get(`/agenda/${item.id}/`);
  assert.equal((await contas.ana.postArquivo(`/agenda/${item.id}/imagens/`, {}, { buffer: PNG, nome: "foto.png" })).status, 302);
  const imagem = (await repo.obter(app.banco, "itemagenda", item.id)).imagem;
  assert.ok(imagem.startsWith("agenda/"));
  for (const nome of ["ana", "bia", "leitor"]) assert.equal((await contas[nome].get(`/media/${imagem}`)).status, 200);
  assert.equal((await contas.caio.get(`/media/${imagem}`)).status, 404);
  assert.match((await contas.bia.get(`/media/${imagem}`)).cabecalhos.get("cache-control"), /no-store/);
  assert.equal((await editar(contas.ana, item, { equipes: [equipes[0]] })).status, 302);
  for (const rota of [`/agenda/${item.id}/`, `/agenda/${item.id}/editar/`, `/agenda/${item.id}/excluir/`, `/media/${imagem}`]) assert.equal((await contas.bia.get(rota)).status, 404, rota);
  assert.equal((await contas.bia.post(`/agenda/${item.id}/mover/`, { data: hoje })).status, 404);
});

test("sino avisa a união das equipes, sem duplicatas, e remove títulos após revogação", async () => {
  const item = await criar("Notificação conjunta reservada");
  const avisos = () => app.banco.consultar("SELECT u.username, n.texto FROM core_notificacao n JOIN auth_user u ON u.id = n.usuario_id WHERE n.link = ?", [`/agenda/${item.id}/`]);
  assert.deepEqual((await avisos()).map((n) => n.username).sort(), ["bia", "leitor"]);
  assert.equal((await editar(contas.bia, item, { hora: "11:00" })).status, 302);
  assert.equal((await avisos()).filter((n) => n.username === "ana").length, 1, "criador também acompanha alterações");
  const antes = (await avisos()).length;
  assert.equal((await editar(contas.bia, item, { hora: "11:00" })).status, 302);
  assert.equal((await avisos()).length, antes, "salvar sem mudança não notifica novamente");
  assert.equal((await editar(contas.ana, item, { equipes: [equipes[0]] })).status, 302);
  assert.equal((await avisos()).filter((n) => ["bia", "leitor"].includes(n.username)).length, 0);
  assert.doesNotMatch((await contas.bia.get("/notificacoes/")).texto, /Notificação conjunta reservada/);
});

test("SSE não permite espiar item privado nem divulga título pela agenda global", async () => {
  const item = await criar("Título reservado ao compartilhamento");
  const fora = await abrirEventos(app.base, contas.caio.cookies, `assuntos=itemagenda:${item.id}&editando=agenda:${item.id}`);
  const global = await abrirEventos(app.base, contas.caio.cookies, "assuntos=agenda,visao");
  try {
    assert.equal(app.hub.temInteressados(`itemagenda:${item.id}`), false);
    assert.equal((await editar(contas.ana, item, { titulo: "Título secreto alterado" })).status, 302);
    assert.ok(await global.esperar((ev) => ev.some((e) => e.evento === "mudou")));
    assert.doesNotMatch(JSON.stringify(global.eventos), /Título secreto|reservado/);
    assert.doesNotMatch(JSON.stringify(fora.eventos), /Título secreto|reservado|Ana/);
  } finally { await fora.fechar(); await global.fechar(); }
});

test("formulário multipart preserva autor, notifica e revoga a sessão aberta", async () => {
  await contas.ana.get("/agenda/nova/");
  const form = new FormData();
  for (const [campo, valor] of Object.entries({ ...ITEM, titulo: "Multipart compartilhado", data: hoje, _csrf: contas.ana.csrf })) form.set(campo, valor);
  for (const id of equipes.slice(0, 2)) form.append("equipes", String(id));
  assert.equal((await contas.ana.pedir("/agenda/nova/", { metodo: "POST", corpo: form })).status, 302);
  const item = await app.banco.um("SELECT * FROM core_itemagenda WHERE titulo = 'Multipart compartilhado'");
  const aviso = await app.banco.um("SELECT texto FROM core_notificacao WHERE link = ? AND usuario_id = (SELECT id FROM auth_user WHERE username = 'bia')", [`/agenda/${item.id}/`]);
  assert.match(aviso.texto, /ana adicionou.*Multipart compartilhado/);
  const fluxo = await abrirEventos(app.base, contas.bia.cookies, `assuntos=itemagenda:${item.id}`);
  try {
    form.delete("equipes"); form.append("equipes", String(equipes[0]));
    assert.equal((await contas.ana.pedir(`/agenda/${item.id}/editar/`, { metodo: "POST", corpo: form })).status, 302);
    assert.ok(await fluxo.esperar((ev) => ev.some((e) => e.evento === "permissoes")));
    assert.equal((await contas.bia.get(`/agenda/${item.id}/`)).status, 404);
  } finally { await fluxo.fechar(); }
});

test("excluir equipe não torna o compromisso público e excluir item limpa os vínculos", async () => {
  const temporaria = (await salvarEquipe(app.banco, { nome: "Temporária", cor: "verde", membros: [pessoas.bia] })).id;
  const item = await criar("Sem equipe após exclusão", { equipes: [temporaria] });
  assert.equal(await excluirEquipe(app.banco, temporaria), true);
  assert.equal((await contas.ana.get(`/agenda/${item.id}/`)).status, 200);
  assert.equal((await contas.bia.get(`/agenda/${item.id}/`)).status, 404);
  assert.equal((await contas.caio.get(`/agenda/${item.id}/`)).status, 404);
  const apagar = await criar("Apagar vínculos");
  assert.equal(await repo.excluir(app.banco, "itemagenda", apagar.id), true);
  assert.deepEqual(await app.banco.consultar("SELECT * FROM core_agendaequipe WHERE item_id = ?", [apagar.id]), []);
});

test("agenda por colaboradores, grupos privados reutilizáveis e integração Google sem janela externa",async()=>{
 const uid=async nome=>(await app.banco.um("SELECT id FROM auth_user WHERE username=?",[nome])).id;
 const bia=await uid("bia"),caio=await uid("caio");
 await contas.ana.get("/agenda/");
 const saved=await contas.ana.post("/agenda/grupos/",{acao:"salvar",nome:"Projeto transversal",colaboradores:[bia,caio],ver:"lista"});
 assert.equal(saved.status,302);assert.match(saved.local,/grupo=/);
 assert.equal((await contas.bia.get(saved.local)).status,404);
 const page=await contas.ana.get(saved.local);assert.match(page.texto,/Projeto transversal/);
 const event=await criar("Compromisso grupo transversal",{visibilidade:"grupo",equipes:[],colaboradores:[bia,caio]});
 for(const n of ["ana","bia","caio"]){assert.equal((await contas[n].get("/agenda/"+event.id+"/")).status,200);const detalhe=(await contas[n].get("/agenda/"+event.id+"/")).texto;assert.match(detalhe,/enviados automaticamente/);assert.doesNotMatch(detalhe,/Adicionar ao Google Agenda/);}
 for(const n of ["admin","leitor"]){assert.equal((await contas[n].get("/agenda/"+event.id+"/")).status,404);assert.equal((await contas[n].get("/agenda/"+event.id+"/google/")).status,404);}
 assert.match((await contas.ana.get(saved.local)).texto,/Compromisso grupo transversal/);
 const google=await contas.bia.get("/agenda/"+event.id+"/google/");
 assert.equal(google.status,303);assert.equal(google.local,"/contas/perfil/#google-agenda");
 await editar(contas.ana,event,{visibilidade:"grupo",equipes:[],colaboradores:[bia]});
 assert.equal((await contas.caio.get("/agenda/"+event.id+"/")).status,404);
});
