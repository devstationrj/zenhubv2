// A tela Equipe > Toda a empresa (o organograma inteiro para qualquer conta) e o
// arraste de pessoas entre equipes (POST /equipe/mover/), 04/11/2026.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { subir } from "./apoio-web.js";
import { moverPessoa, salvarEquipe } from "../backend/dominio/equipes.js";

let app;
let admin;
let editor;
let leitor;
let marketing;
let financeiro;
const pessoas = {};
const FETCH = { cabecalhos: { "x-requested-with": "fetch" } };

const membros = async (equipeId) => (await app.banco.consultar(
  "SELECT r.nome FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id WHERE m.equipe_id = ? ORDER BY r.nome", [equipeId],
)).map((m) => m.nome);
const liderDe = async (equipeId) => (await app.banco.um("SELECT lider_id FROM core_equipe WHERE id = ?", [equipeId])).lider_id;

before(async () => {
  app = await subir();
  await app.criarConta("admin", "Administracao", { pessoa: "Ana", superusuario: true });
  await app.criarConta("bia", "Marketing", { pessoa: "Bia" });
  await app.criarConta("dir", "Diretoria", { pessoa: "Dora" });
  for (const nome of ["Caio", "Solto"]) {
    await app.banco.inserir("core_responsavel", { nome, area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000", usuario_id: null });
  }
  for (const p of await app.banco.consultar("SELECT id, nome FROM core_responsavel")) pessoas[p.nome] = p.id;
  marketing = (await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", membros: [pessoas.Bia, pessoas.Caio], lider: pessoas.Bia })).id;
  financeiro = (await salvarEquipe(app.banco, { nome: "Financeiro", cor: "verde", membros: [pessoas.Dora], lider: null })).id;
  admin = app.navegador();
  await admin.entrar("admin");
  editor = app.navegador();
  await editor.entrar("bia");
  leitor = app.navegador();
  await leitor.entrar("dir");
});
after(() => app.encerrar());

describe("tela Equipe: minha equipe e toda a empresa", () => {
  test("qualquer conta ve o organograma inteiro em ?ver=empresa, sem botoes de administrar nem arraste", async () => {
    const r = await leitor.get("/equipe/?ver=empresa");
    assert.equal(r.status, 200);
    for (const nome of ["Marketing", "Financeiro", "Bia", "Caio", "Dora", "Solto", "Ana"]) assert.ok(r.texto.includes(nome), nome);
    assert.ok(r.texto.includes('class="org-sem-equipe"'));
    assert.ok(!r.texto.includes("data-org-arrastar"));
    assert.ok(!r.texto.includes("Editar a equipe"));
    assert.ok(!r.texto.includes("org-lider-editar"));
    assert.ok(!r.texto.includes("Abas da equipe"));
  });

  test("a visao padrao continua sendo a minha equipe, com o seletor das duas visoes", async () => {
    const r = await leitor.get("/equipe/");
    assert.equal(r.status, 200);
    assert.match(r.texto,/href="\/equipe\/\?ver=empresa"[^>]*>Organograma da empresa<\/a>/);
    assert.ok(r.texto.includes("Minha equipe"));
    assert.ok(r.texto.includes("Financeiro"));
    assert.ok(!r.texto.includes('class="organograma"'));
  });

  test("quem administra recebe o arraste na tela Equipe e na Administracao", async () => {
    const e = await admin.get("/equipe/?ver=empresa");
    assert.ok(e.texto.includes('data-org-arrastar="/equipe/mover/"'));
    assert.ok(e.texto.includes(`data-org-equipe="${marketing}"`));
    assert.ok(e.texto.includes(`data-org-pessoa="${pessoas.Caio}"`));
    assert.ok(e.texto.includes(`data-org-pessoa="${pessoas.Bia}"`), "o lider tambem se arrasta");
    assert.ok(e.texto.includes('data-org-equipe="0"'), "sem equipe e destino");
    assert.ok(e.texto.includes("js/organograma.js"));
    const a = await admin.get("/administracao/?secao=equipes");
    assert.ok(a.texto.includes('data-org-arrastar="/equipe/mover/"'));
    assert.ok(a.texto.includes("org-lider-editar"), "a Administracao continua com o link do lider");
    assert.ok(a.texto.includes("js/organograma.js"));
  });

  test("editor nao arrasta: a rota recusa com 403", async () => {
    await editor.get("/equipe/?ver=empresa");
    const r = await editor.post("/equipe/mover/", { pessoa: pessoas.Caio, de: marketing, para: financeiro, modo: "mover" }, FETCH);
    assert.equal(r.status, 403);
    assert.deepEqual(await membros(marketing), ["Bia", "Caio"]);
  });

  test("sem CSRF a rota recusa", async () => {
    const r = await admin.post("/equipe/mover/", { pessoa: pessoas.Caio, de: marketing, para: financeiro, modo: "mover" }, { ...FETCH, comCsrf: false });
    assert.equal(r.status, 403);
  });
});

describe("mover e clonar", () => {
  test("mover tira da equipe de origem e poe na de destino", async () => {
    await admin.get("/equipe/?ver=empresa");
    const r = await admin.post("/equipe/mover/", { pessoa: pessoas.Caio, de: marketing, para: financeiro, modo: "mover" }, FETCH);
    assert.equal(r.status, 204);
    assert.deepEqual(await membros(marketing), ["Bia"]);
    assert.deepEqual(await membros(financeiro), ["Caio", "Dora"]);
  });

  test("clonar mantem na origem e acrescenta no destino", async () => {
    const r = await admin.post("/equipe/mover/", { pessoa: pessoas.Caio, de: financeiro, para: marketing, modo: "clonar" }, FETCH);
    assert.equal(r.status, 204);
    assert.deepEqual(await membros(marketing), ["Bia", "Caio"]);
    assert.deepEqual(await membros(financeiro), ["Caio", "Dora"]);
  });

  test("quem esta sem equipe entra numa; soltar em Sem equipe tira da equipe", async () => {
    assert.equal((await admin.post("/equipe/mover/", { pessoa: pessoas.Solto, de: "", para: financeiro, modo: "mover" }, FETCH)).status, 204);
    assert.deepEqual(await membros(financeiro), ["Caio", "Dora", "Solto"]);
    assert.equal((await admin.post("/equipe/mover/", { pessoa: pessoas.Solto, de: financeiro, para: "", modo: "mover" }, FETCH)).status, 204);
    assert.deepEqual(await membros(financeiro), ["Caio", "Dora"]);
  });

  test("o lider que sai da equipe deixa de lidera-la; clonado, continua lider", async () => {
    assert.equal(await liderDe(marketing), pessoas.Bia);
    assert.equal((await admin.post("/equipe/mover/", { pessoa: pessoas.Bia, de: marketing, para: financeiro, modo: "clonar" }, FETCH)).status, 204);
    assert.equal(await liderDe(marketing), pessoas.Bia);
    assert.equal((await admin.post("/equipe/mover/", { pessoa: pessoas.Bia, de: marketing, para: "", modo: "mover" }, FETCH)).status, 204);
    assert.equal(await liderDe(marketing), null);
    assert.deepEqual(await membros(marketing), ["Caio"]);
  });

  test("tela desatualizada (a pessoa ja nao esta na origem) responde 409 e nao muda nada", async () => {
    const r = await admin.post("/equipe/mover/", { pessoa: pessoas.Bia, de: marketing, para: financeiro, modo: "mover" }, FETCH);
    assert.equal(r.status, 409);
    assert.match(JSON.parse(r.texto).erro, /já não está em Marketing/);
    assert.deepEqual(await membros(marketing), ["Caio"]);
  });

  test("pessoa ou equipe inexistente: 404; sem origem nem destino: 400; sem JavaScript volta para a tela", async () => {
    assert.equal((await admin.post("/equipe/mover/", { pessoa: 99999, de: "", para: financeiro, modo: "mover" }, FETCH)).status, 404);
    assert.equal((await admin.post("/equipe/mover/", { pessoa: pessoas.Caio, de: "", para: 99999, modo: "mover" }, FETCH)).status, 404);
    assert.equal((await admin.post("/equipe/mover/", { pessoa: pessoas.Caio, de: "", para: "", modo: "mover" }, FETCH)).status, 400);
    const r = await admin.post("/equipe/mover/", { pessoa: pessoas.Caio, de: marketing, para: financeiro, modo: "clonar", next: "/administracao/" });
    assert.equal(r.status, 303);
    assert.equal(r.local, "/administracao/");
    assert.deepEqual(await membros(marketing), ["Caio"]);
  });

  test("pessoa inativa nao entra em equipe", async () => {
    await app.banco.executar("UPDATE core_responsavel SET ativo = 0 WHERE id = ?", [pessoas.Solto]);
    await assert.rejects(moverPessoa(app.banco, { pessoa: pessoas.Solto, para: marketing }), (e) => e.status === 409);
  });
});
