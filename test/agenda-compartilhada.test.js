// A agenda compartilhada (22/10/2026): cada item diz quem o ve — todo mundo, uma
// equipe ou so quem criou — e a regra vale em todas as rotas (quem nao ve recebe
// 404). Tambem as tres visoes: mes (o padrao), semana e lista.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as equipes from "../backend/dominio/equipes.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==",
  "base64",
);

let app;
let hoje;
let ana;
let bia;
let caio;
let admin;
let leitor;
let design;

const html = (t) => t.replace(/\s+/g, " ");
const porTitulo = (titulo) => app.banco.um("SELECT * FROM core_itemagenda WHERE titulo = ?", [titulo]);
const ITEM = { titulo: "", data: "", hora: "", tipo: "reuniao", canal: "", visibilidade: "todos", equipe: "", observacoes: "" };

async function criar(quem, dados) {
  await quem.get("/agenda/nova/");
  return quem.post("/agenda/nova/", { ...ITEM, data: hoje, ...dados });
}

async function anexar(quem, id) {
  await quem.get("/agenda/");
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  form.append("imagem", new Blob([PNG], { type: "image/png" }), "a.png");
  return quem.pedir(`/agenda/${id}/imagens/`, { metodo: "POST", corpo: form });
}

before(async () => {
  app = await subir();
  hoje = hojeNoFuso(app.config.fuso);
  await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("bia", "Marketing", { pessoa: "Bia Costa" });
  await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" });
  await app.criarConta("leitor", "Diretoria", { pessoa: "Leitor Atento" });
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  design = await equipes.salvarEquipe(app.banco, {
    nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("Ana Lima"), membros: [await pessoa("Bia Costa")],
  });
  [ana, bia, caio, admin, leitor] = await Promise.all(["ana", "bia", "caio", "admin", "leitor"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(() => app.encerrar());

describe("quem ve o que", () => {
  test("o formulario so oferece as equipes da pessoa; quem administra escolhe qualquer uma", async () => {
    const opcao = new RegExp(`<option value="${design.id}"[^>]*>Design</option>`);
    assert.match((await ana.get("/agenda/nova/")).texto, opcao);
    assert.match((await admin.get("/agenda/nova/")).texto, opcao);
    assert.ok(!opcao.test((await caio.get("/agenda/nova/")).texto), "Caio nao e do Design");
  });

  test("item de uma equipe: a equipe e quem administra veem; quem esta fora recebe 404 em tudo", async () => {
    assert.equal((await criar(ana, { titulo: "Reunião de pauta", hora: "10:00", visibilidade: "equipe", equipe: String(design.id) })).status, 302);
    const item = await porTitulo("Reunião de pauta");
    assert.equal(item.visibilidade, "equipe");
    assert.equal(item.equipe_id, design.id);

    for (const [quem, nome] of [[bia, "bia"], [ana, "ana"], [admin, "admin"]]) {
      for (const ver of ["mes", "semana", "lista"]) assert.match((await quem.get(`/agenda/?ver=${ver}`)).texto, /Reunião de pauta/, `${nome} ${ver}`);
      assert.equal((await quem.get(`/agenda/${item.id}/`)).status, 200, nome);
    }
    assert.match(html((await bia.get(`/agenda/${item.id}/`)).texto), /Quem vê<\/dt> <dd><span class="etiqueta etiqueta-equipe cor-rosa">Design<\/span>/);
    assert.match((await bia.get("/agenda/?ver=semana")).texto, /class="etiqueta etiqueta-equipe cor-rosa"/);

    for (const [quem, nome] of [[caio, "caio"], [leitor, "leitor"]]) {
      for (const ver of ["mes", "semana", "lista"]) assert.ok(!(await quem.get(`/agenda/?ver=${ver}`)).texto.includes("Reunião de pauta"), `${nome} ${ver}`);
      assert.equal((await quem.get(`/agenda/${item.id}/`)).status, 404, nome);
    }
    assert.equal((await caio.get(`/agenda/${item.id}/editar/`)).status, 404);
    assert.equal((await caio.get(`/agenda/${item.id}/excluir/`)).status, 404);
    await caio.get("/agenda/");
    assert.equal((await caio.post(`/agenda/${item.id}/mover/`, { data: somarDias(hoje, 1), de: hoje }, { cabecalhos: { "X-Requested-With": "fetch" } })).status, 404);
    assert.equal((await anexar(caio, item.id)).status, 404);
    assert.equal((await porTitulo("Reunião de pauta")).data, hoje, "nada mudou");

    // Quem e da equipe mexe normalmente.
    assert.equal((await anexar(bia, item.id)).status, 302);
    assert.equal((await bia.post(`/agenda/${item.id}/mover/`, { data: somarDias(hoje, 1), de: hoje }, { cabecalhos: { "X-Requested-With": "fetch" } })).status, 204);
  });

  test("item pessoal: so quem criou — nem quem administra", async () => {
    assert.equal((await criar(ana, { titulo: "Dentista", visibilidade: "pessoal" })).status, 302);
    const item = await porTitulo("Dentista");
    assert.equal(item.visibilidade, "pessoal");
    assert.equal(item.equipe_id, null);

    assert.match(html((await ana.get(`/agenda/${item.id}/`)).texto), /Quem vê<\/dt> <dd>Só você<\/dd>/);
    assert.match((await ana.get("/agenda/")).texto, /Dentista/);
    for (const [quem, nome] of [[bia, "bia"], [admin, "admin"], [caio, "caio"]]) {
      assert.ok(!(await quem.get("/agenda/")).texto.includes("Dentista"), nome);
      assert.equal((await quem.get(`/agenda/${item.id}/`)).status, 404, nome);
    }
    // A Visao geral acompanha: a agenda de hoje e a de quem olha.
    assert.match((await ana.get("/")).texto, /Dentista/);
    assert.ok(!(await admin.get("/")).texto.includes("Dentista"));
    assert.match(html((await bia.get("/")).texto), /suas equipes: <span class="etiqueta etiqueta-equipe cor-rosa">Design<\/span>/);
  });

  test("validacao: 'So uma equipe' pede a equipe; outra escolha apaga a equipe; equipe de fora nao vale", async () => {
    const semEquipe = await criar(ana, { titulo: "Sem equipe", visibilidade: "equipe" });
    assert.equal(semEquipe.status, 200);
    assert.match(semEquipe.texto, /Escolha a equipe que vê este item\./);
    assert.equal(await porTitulo("Sem equipe"), undefined);

    assert.equal((await criar(ana, { titulo: "Para todos", visibilidade: "todos", equipe: String(design.id) })).status, 302);
    assert.equal((await porTitulo("Para todos")).equipe_id, null, "a equipe nao faz sentido em 'todo mundo' e sai");

    const deFora = await criar(caio, { titulo: "Intruso", visibilidade: "equipe", equipe: String(design.id) });
    assert.equal(deFora.status, 200);
    assert.match(deFora.texto, /Sua escolha não é uma das disponíveis/);
    assert.equal(await porTitulo("Intruso"), undefined);
  });
});

describe("mes, semana e lista", () => {
  test("o padrao e o mes, com a grade de semanas inteiras e o seletor", async () => {
    const t = (await bia.get("/agenda/")).texto;
    assert.match(t, /<nav class="segmento"[^>]*>\s*<a href="\?ver=mes" aria-current="true">Mês<\/a>/);
    assert.match(t, /class="mes-cabecalho"/);
    assert.match(t, /Hoje/);
    const dias = (t.match(/class="mes-dia /g) ?? []).length;
    assert.ok(dias >= 28 && dias <= 42 && dias % 7 === 0, `grade com ${dias} dias`);
    assert.match(t, new RegExp(`/agenda/nova/\\?data=${hoje}&amp;next=`), "o + de cada dia leva o dia");
  });

  test("navega por mes, e um ?mes= estranho cai no mes de hoje", async () => {
    const marco = (await bia.get("/agenda/?ver=mes&mes=2026-03")).texto;
    assert.match(marco, /março de 2026/);
    assert.match(marco, /href="\?ver=mes&amp;mes=2026-02"/);
    assert.match(marco, /href="\?ver=mes&amp;mes=2026-04"/);
    assert.equal((marco.match(/class="mes-dia /g) ?? []).length, 35, "marco de 2026 ocupa cinco semanas");
    assert.ok(!marco.includes("Reunião de pauta"), "o item de hoje nao esta em marco de 2026");

    const [, ano, mes] = /^(\d{4})-(\d{2})/.exec(hoje);
    for (const ruim of ["lixo", "2026-13", "1999-01", "%00", ""]) {
      const r = await bia.get(`/agenda/?ver=mes&mes=${ruim}`);
      assert.equal(r.status, 200, ruim);
      assert.match(r.texto, new RegExp(`href="\\?ver=mes&amp;mes=${mes === "12" ? Number(ano) + 1 : ano}-`), ruim);
    }
  });

  test("semana e lista; uma visao desconhecida vira o mes; ?semana= sozinho abre a semana", async () => {
    assert.match((await bia.get("/agenda/?ver=semana")).texto, /class="week"/);
    const lista = (await bia.get("/agenda/?ver=lista")).texto;
    assert.match(lista, /class="agenda-lista"/);
    assert.match(lista, /Reunião de pauta/);
    assert.match(lista, /class="lista-item cartao-clicavel cor-rosa"/);
    assert.match((await bia.get("/agenda/?ver=xyz")).texto, /class="mes"/);
    assert.match((await bia.get("/agenda/?semana=0")).texto, /class="week"/);
  });
});
