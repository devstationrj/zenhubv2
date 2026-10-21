// O Mural (22/10/2026): avisos para toda a empresa ou para uma equipe; quem ve,
// quem escreve, quem mexe e quem fixa.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import { subir } from "./apoio-web.js";

let app;
let ana;
let caio;
let admin;
let leitor;
let design;

const porTitulo = (titulo) => app.banco.um("SELECT * FROM core_aviso WHERE titulo = ?", [titulo]);
const html = (t) => t.replace(/\s+/g, " ");

async function escrever(quem, dados) {
  await quem.get("/mural/novo/");
  return quem.post("/mural/novo/", { titulo: "", texto: "", equipe: "", ...dados });
}

before(async () => {
  app = await subir();
  await liberarAba(app.banco, "mural", true);
  await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" });
  await app.criarConta("leitor", "Diretoria", { pessoa: "Leitor Atento" });
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("Ana Lima"), membros: [] });
  [ana, caio, admin, leitor] = await Promise.all(["ana", "caio", "admin", "leitor"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(() => app.encerrar());

describe("mural", () => {
  test("aviso para toda a empresa: todo mundo ve; so o autor e quem administra mexem", async () => {
    assert.equal((await escrever(ana, { titulo: "Reunião geral na sexta", texto: "Às 10h, na sala grande.\n\nLevem as pautas." })).status, 302);
    const a = await porTitulo("Reunião geral na sexta");
    assert.equal(a.equipe_id, null);
    assert.equal(a.criado_por_id, (await app.banco.um("SELECT id FROM auth_user WHERE username = 'ana'")).id);

    for (const quem of [ana, caio, admin, leitor]) assert.match((await quem.get("/mural/")).texto, /Reunião geral na sexta/);
    assert.match((await leitor.get("/mural/")).texto, /<p>Às 10h, na sala grande\.<\/p>/);
    assert.ok(!(await leitor.get("/mural/")).texto.includes("/mural/novo/"), "a Diretoria nao escreve");
    assert.equal((await leitor.get("/mural/novo/")).status, 403);

    assert.ok((await caio.get("/mural/")).texto.indexOf(`/mural/${a.id}/editar/`) < 0, "Caio nao e o autor");
    assert.equal((await caio.get(`/mural/${a.id}/editar/`)).status, 404);
    assert.equal((await caio.get(`/mural/${a.id}/excluir/`)).status, 404);
    assert.equal((await ana.get(`/mural/${a.id}/editar/`)).status, 200);
    assert.equal((await admin.get(`/mural/${a.id}/editar/`)).status, 200);
  });

  test("aviso de uma equipe: so os membros e quem administra veem; quem esta fora nem escolhe a equipe", async () => {
    assert.equal((await escrever(ana, { titulo: "Só pro Design", texto: "Novo template.", equipe: String(design.id) })).status, 302);
    const a = await porTitulo("Só pro Design");
    assert.equal(a.equipe_id, design.id);
    assert.match((await ana.get("/mural/")).texto, /Só pro Design/);
    assert.match((await admin.get("/mural/")).texto, /Só pro Design/);
    assert.ok(!(await caio.get("/mural/")).texto.includes("Só pro Design"));
    assert.ok(!(await leitor.get("/mural/")).texto.includes("Só pro Design"));
    assert.equal((await admin.get(`/mural/${a.id}/editar/`)).status, 200);

    const intruso = await escrever(caio, { titulo: "Intruso", texto: "x", equipe: String(design.id) });
    assert.equal(intruso.status, 200);
    assert.match(intruso.texto, /Sua escolha não é uma das disponíveis/);

    // O filtro por equipe e por "toda a empresa".
    assert.ok(!(await ana.get("/mural/?equipe=empresa")).texto.includes("Só pro Design"));
    assert.match((await ana.get("/mural/?equipe=empresa")).texto, /Reunião geral/);
    const soDesign = (await ana.get(`/mural/?equipe=${design.id}`)).texto;
    assert.match(soDesign, /Só pro Design/);
    assert.ok(!soDesign.includes("Reunião geral"));
  });

  test("fixar poe no topo e so quem administra fixa; o campo nem aparece para quem edita", async () => {
    assert.ok(!(await ana.get("/mural/novo/")).texto.includes('name="fixado"'));
    assert.match((await admin.get("/mural/novo/")).texto, /name="fixado"/);
    const velho = await porTitulo("Reunião geral na sexta");
    await escrever(ana, { titulo: "Mais novo", texto: "chegou depois" });
    let t = (await ana.get("/mural/")).texto;
    assert.ok(t.indexOf("Mais novo") < t.indexOf("Reunião geral"), "o mais novo em cima");

    await ana.get("/mural/");
    assert.equal((await ana.post(`/mural/${velho.id}/fixar/`)).status, 403);
    await admin.get("/mural/");
    assert.equal((await admin.post(`/mural/${velho.id}/fixar/`)).status, 302);
    assert.equal((await porTitulo("Reunião geral na sexta")).fixado, 1);
    t = (await ana.get("/mural/")).texto;
    assert.ok(t.indexOf("Reunião geral") < t.indexOf("Mais novo"), "fixado vai para o topo");
    assert.match(t, /class="aviso fixado/);
    assert.equal((await admin.post("/mural/999999/fixar/")).status, 404);

    // A Visao geral mostra os ultimos avisos que a conta ve.
    const visao = html((await caio.get("/")).texto);
    assert.match(visao, /data-fonte="tudo mural"[\s\S]*Reunião geral na sexta/);
    assert.ok(!visao.includes("Só pro Design"));
  });

  test("excluir some para todo mundo", async () => {
    const a = await porTitulo("Mais novo");
    await ana.get(`/mural/${a.id}/excluir/`);
    assert.equal((await ana.post(`/mural/${a.id}/excluir/`)).status, 302);
    assert.equal(await porTitulo("Mais novo"), undefined);
  });
});
