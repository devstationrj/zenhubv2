// Compartilhar com a equipe da propria conta, sem abrir os demais quadros.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import * as equipes from "../backend/dominio/equipes.js";
import * as quadros from "../backend/dominio/quadros.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app, gravar, contas, pessoas, design, video, fora, ana, bia, caio, raiz;
const membros = (id) => app.banco.consultar("SELECT usuario_id, pode_editar FROM core_quadromembro WHERE quadro_id = ? ORDER BY usuario_id", [id]);
const compartilhar = async (id, equipe, papel = "leitor", quem = ana) => {
  await quem.get(`/demandas/${id}/compartilhar/`);
  return quem.post(`/demandas/${id}/compartilhar/`, { destino: "equipe", equipe: String(equipe), papel });
};
const criar = (nome) => gravar.criarQuadro({ id: contas.ana }, nome);
before(async () => {
  app = await subir();
  gravar = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  contas = {}; pessoas = {};
  for (const nome of ["ana", "bia", "caio", "dani", "inativo", "pessoa-inativa", "raiz"]) {
    contas[nome] = await app.criarConta(nome, "Marketing", { pessoa: nome, superusuario: nome === "raiz" });
    pessoas[nome] = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [contas[nome]])).id;
  }
  const semConta = await app.banco.inserir("core_responsavel", { nome: "Sem conta", area: "", ativo: 1, atualizado_em: "2026-10-22 10:00:00" });
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", lider: pessoas.ana, membros: [pessoas.bia, pessoas.inativo, pessoas["pessoa-inativa"], semConta] });
  video = await equipes.salvarEquipe(app.banco, { nome: "Vídeo", cor: "ciano", lider: pessoas.caio, membros: [pessoas.ana, pessoas.bia] });
  fora = await equipes.salvarEquipe(app.banco, { nome: "Equipe de fora", cor: "verde", lider: pessoas.dani, membros: [] });
  await app.banco.executar("UPDATE auth_user SET is_active = 0 WHERE id = ?", [contas.inativo]);
  await app.banco.executar("UPDATE core_responsavel SET ativo = 0 WHERE id = ?", [pessoas["pessoa-inativa"]]);
  [ana, bia, caio, raiz] = await Promise.all(["ana", "bia", "caio", "raiz"].map(async (nome) => { const n = app.navegador(); await n.entrar(nome); return n; }));
});
after(() => app.encerrar());

test("a tela oferece somente as equipes da conta e a quantidade de membros elegiveis", async () => {
  const id = await criar("Da equipe");
  const t = (await ana.get(`/demandas/${id}/compartilhar/`)).texto;
  assert.match(t, /Compartilhar com minha equipe/);
  assert.match(t, /Design · 1 pessoa com conta ativa/);
  assert.match(t, /Vídeo · 2 pessoas com conta ativa/);
  assert.doesNotMatch(t, /Equipe de fora/);
  assert.equal((t.match(/id="id_equipe_papel"/g) ?? []).length, 1);
  const disponiveis = await quadros.equipesParaCompartilhar(app.banco, contas.ana);
  assert.deepEqual(disponiveis.find((e) => e.id === design.id).contas, [contas.bia]);
  const tRaiz = (await raiz.get(`/demandas/${await gravar.criarQuadro({ id: contas.raiz }, "Da raiz")}/compartilhar/`)).texto;
  assert.match(tRaiz, /Sua conta ainda não está vinculada a uma equipe/);
});

test("equipe recebe o quadro como leitura; contas inativas, dono e pessoas de fora nao entram", async () => {
  const id = await criar("Para Design");
  const r = await compartilhar(id, design.id);
  assert.equal(r.status, 302);
  assert.equal(r.local, `/demandas/${id}/compartilhar/?equipe=${design.id}`);
  assert.deepEqual(await membros(id), [{ usuario_id: contas.bia, pode_editar: 0 }]);
  assert.equal((await bia.get(`/demandas/${id}/`)).status, 200);
  assert.equal((await bia.get(`/demandas/${id}/listas/nova/`)).status, 403);
  assert.equal((await caio.get(`/demandas/${id}/`)).status, 404);
  assert.match((await ana.get(r.local)).texto, /Quadro compartilhado com as contas ativas da equipe <b>Design<\/b>/);
});

test("repetir e compartilhar outra equipe nao duplica; edicao pode ser concedida sem reduzir acessos", async () => {
  const id = await criar("Com permissões");
  await gravar.definirMembro(id, contas.bia, true);
  await gravar.definirMembro(id, contas.dani, false);
  for (let i = 0; i < 2; i++) assert.equal((await compartilhar(id, video.id)).status, 302);
  assert.deepEqual(await membros(id), [
    { usuario_id: contas.bia, pode_editar: 1 }, { usuario_id: contas.caio, pode_editar: 0 }, { usuario_id: contas.dani, pode_editar: 0 },
  ]);
  assert.equal((await compartilhar(id, video.id, "editor")).status, 302);
  assert.equal((await app.banco.um("SELECT pode_editar FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?", [id, contas.caio])).pode_editar, 1);
  await compartilhar(id, design.id);
  assert.equal((await membros(id)).length, 3);
  await caio.get(`/demandas/${id}/listas/nova/`);
  assert.equal((await caio.post(`/demandas/${id}/listas/nova/`, { nome: "Criada pela equipe" })).status, 302);
  assert.equal((await compartilhar(id, video.id, "leitor", caio)).status, 403, "editor nao compartilha");
});

test("corpo forjado, equipes de fora, outros donos e falta de CSRF sao recusados", async () => {
  const id = await criar("Protegido");
  for (const [equipe, papel] of [[fora.id, "editor"], [999999, "editor"], [design.id, "dono"], ["", "editor"]]) {
    assert.equal((await compartilhar(id, equipe, papel)).status, 200);
    assert.deepEqual(await membros(id), []);
  }
  assert.equal((await compartilhar(id, design.id, "editor", raiz)).status, 404);
  assert.deepEqual(await gravar.compartilharComEquipe(id, { id: contas.raiz }, design.id, true), { ok: false });
  assert.deepEqual(await gravar.compartilharComEquipe(id, { id: contas.ana }, fora.id, true), { ok: false });
  const n = app.navegador(); await n.entrar("ana");
  assert.equal((await n.pedir(`/demandas/${id}/compartilhar/`, { metodo: "POST", corpo: new URLSearchParams({ destino: "equipe", equipe: String(design.id), papel: "editor" }) })).status, 403);
  assert.deepEqual(await membros(id), []);
});

test("os membros sao conferidos no envio; equipe vazia e perda do vinculo nao compartilham", async () => {
  const id = await criar("Membros atuais");
  await ana.get(`/demandas/${id}/compartilhar/`);
  await app.banco.executar("DELETE FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [design.id, pessoas.bia]);
  const r = await compartilhar(id, design.id);
  assert.equal(r.status, 200); assert.match(r.texto, /ainda não tem outras pessoas com conta ativa/);
  assert.deepEqual(await membros(id), []);
  await app.banco.inserir("core_equipemembro", { equipe_id: design.id, pessoa_id: pessoas.dani });
  await compartilhar(id, design.id);
  assert.deepEqual(await membros(id), [{ usuario_id: contas.dani, pode_editar: 0 }]);
  await app.banco.executar("DELETE FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [design.id, pessoas.ana]);
  assert.equal((await compartilhar(id, design.id)).status, 200);
  assert.deepEqual(await membros(id), [{ usuario_id: contas.dani, pode_editar: 0 }]);
});

test("compartilhar atualiza a lista de quadros do destinatario por SSE, sem notificacao no sino", async () => {
  const id = await criar("Equipe ao vivo");
  const eventos = await abrirEventos(caio.base, caio.cookies, `assuntos=meus-quadros:${contas.caio}`);
  try {
    assert.equal((await compartilhar(id, video.id)).status, 302);
    assert.ok(await eventos.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === `meus-quadros:${contas.caio}`), 3000));
    assert.match((await caio.get("/demandas/?parcial=principal")).texto, /Equipe ao vivo/);
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_notificacao")).n, 0);
  } finally { await eventos.fechar(); }
});
