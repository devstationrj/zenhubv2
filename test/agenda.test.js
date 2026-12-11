// O item da agenda com imagens (como o cartao dos quadros) e o arrastar de um
// dia para outro. (O arrastar dos quadros das Demandas esta em quadros.test.js.)

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import * as repo from "../backend/dominio/repositorio.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==",
  "base64",
);

let app;
let pasta;
let editor;
let leitor;
let hoje;

const html = (t) => t.replace(/\s+/g, " ");
const arquivosNaPasta = (dir = pasta) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? arquivosNaPasta(path.join(dir, e.name)) : [path.join(dir, e.name)])
    : [];
const item = (id) => app.banco.um("SELECT * FROM core_itemagenda WHERE id = ?", [id]);
const anexos = (id) => app.banco.consultar("SELECT * FROM core_anexoagenda WHERE item_id = ? ORDER BY id", [id]);
const novoItem = (extra = {}) => repo.inserir(app.banco, "itemagenda", { titulo: "Post do dia", data: hoje, tipo: "publicacao", ...extra });

async function anexar(quem, id, nomes) {
  await quem.get(`/agenda/${id}/`);
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  for (const nome of nomes) form.append("imagem", new Blob([PNG], { type: "image/png" }), nome);
  return quem.pedir(`/agenda/${id}/imagens/`, { metodo: "POST", corpo: form });
}

/** O que o quadro.js manda ao soltar o cartao. */
async function arrastar(quem, caminho, dados) {
  await quem.get("/agenda/");
  return quem.post(caminho, dados, { cabecalhos: { "X-Requested-With": "fetch" } });
}

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-agenda-"));
  app = await subir({ config: { pastaMidia: pasta } });
  hoje = hojeNoFuso(app.config.fuso);
  await app.criarConta("editor", "Marketing");
  await app.criarConta("leitor", "Diretoria");
  editor = app.navegador();
  await editor.entrar("editor");
  leitor = app.navegador();
  await leitor.entrar("leitor");
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

test("Evento pode ser criado e editado, e aparece com o mesmo tipo nas visoes da agenda", async () => {
  const tela = await editor.get("/agenda/nova/");
  assert.match(tela.texto, /<option value="evento"[^>]*>Evento<\/option>/);
  const dados = { titulo: "Evento de lançamento", data: hoje, hora: "10:00", tipo: "evento", canal: "", visibilidade: "todos", equipe: "", observacoes: "" };
  assert.equal((await editor.post("/agenda/nova/", dados)).status, 302);
  const criado = await app.banco.um("SELECT * FROM core_itemagenda WHERE titulo = ?", [dados.titulo]);
  assert.equal(criado.tipo, "evento");
  for (const ver of ["mes", "semana", "lista"]) {
    const agenda = await editor.get(`/agenda/?ver=${ver}`);
    assert.match(agenda.texto, /Evento de lançamento/);
    assert.match(agenda.texto, /tipo-evento/);
  }
  const editar = await editor.get(`/agenda/${criado.id}/editar/`);
  assert.match(editar.texto, /<option value="evento" selected>Evento<\/option>/);
  assert.equal((await editor.post(`/agenda/${criado.id}/editar/`, { ...dados, titulo: "Evento confirmado" })).status, 302);
  assert.equal((await item(criado.id)).tipo, "evento");
});

describe("imagens do item da agenda", () => {
  test("imagem ao criar vira capa, fica em media/agenda/ e aparece no cartao da semana", async () => {
    await editor.get(`/agenda/nova/?data=${hoje}`);
    const form = new FormData();
    form.set("_csrf", editor.csrf);
    for (const [k, v] of Object.entries({ titulo: "Gravacao com arte", data: hoje, hora: "", tipo: "gravacao", canal: "", visibilidade: "todos", equipe: "", observacoes: "" })) form.set(k, v);
    form.set("imagem", new Blob([PNG], { type: "image/png" }), "roteiro.png");
    assert.equal((await editor.pedir("/agenda/nova/", { metodo: "POST", corpo: form })).status, 302);

    const criado = await app.banco.um("SELECT * FROM core_itemagenda WHERE titulo = 'Gravacao com arte'");
    assert.match(criado.imagem, /^agenda\/\d{4}\/\d{2}\/[0-9a-f-]+\.png$/);
    assert.equal((await anexos(criado.id))[0].nome, "roteiro.png");

    const semana = html((await editor.get("/agenda/?ver=semana")).texto);
    assert.match(semana, new RegExp(`<a class="card-capa" href="/agenda/${criado.id}/"[^>]*> <img src="/media/${criado.imagem}"`));
    assert.match(semana, new RegExp(`data-cartao="${criado.id}" data-arrastar data-mover="/agenda/${criado.id}/mover/" data-de="${hoje}"`));
  });

  test("anexar varias: a capa continua a primeira; trocar capa e remover apagam do jeito certo", async () => {
    const id = await novoItem({ titulo: "Live com prints" });
    assert.equal((await anexar(editor, id, ["a.png", "b.png"])).status, 302);
    const [a, b] = await anexos(id);
    assert.equal((await item(id)).imagem, a.arquivo, "a primeira vira capa");

    const detalhe = (await editor.get(`/agenda/${id}/`)).texto;
    assert.equal((detalhe.match(/data-previa data-previa-nome/g) ?? []).length, 2, "as duas na galeria, com pre-visualizacao");
    assert.match(detalhe, /data-soltar-imagens/);

    await editor.post(`/agenda/${id}/imagens/${b.id}/capa/`, { acao: "por" });
    assert.equal((await item(id)).imagem, b.arquivo);

    await editor.post(`/agenda/${id}/imagens/${b.id}/excluir/`);
    assert.equal((await item(id)).imagem, "", "removeu a capa: o cartao fica sem capa");
    assert.ok(!existsSync(path.join(pasta, b.arquivo)), "o arquivo sai do disco");
    assert.ok(existsSync(path.join(pasta, a.arquivo)));

    // Imagem de outro item nao vira capa deste.
    const outro = await novoItem({ titulo: "Outro" });
    assert.equal((await editor.post(`/agenda/${outro}/imagens/${a.id}/capa/`, { acao: "por" })).status, 404);
  });

  test("excluir o item leva as imagens do disco junto", async () => {
    await editor.get("/agenda/nova/");
    assert.equal((await editor.post("/agenda/nova/", { titulo: "Vai sumir", data: hoje, tipo: "evento", visibilidade: "pessoal", hora: "", canal: "", observacoes: "" })).status, 302);
    const id = (await app.banco.um("SELECT id FROM core_itemagenda WHERE titulo=?", ["Vai sumir"])).id;
    await anexar(editor, id, ["x.png"]);
    const [x] = await anexos(id);
    await editor.get(`/agenda/${id}/excluir/`);
    assert.equal((await editor.post(`/agenda/${id}/excluir/`)).status, 302);
    assert.equal(await item(id), undefined);
    assert.ok(!existsSync(path.join(pasta, x.arquivo)));
  });

  test("a Diretoria abre o item e ve as imagens, mas nao anexa, nao troca capa e nao arrasta", async () => {
    const id = await novoItem({ titulo: "Para a diretoria" });
    await anexar(editor, id, ["arte.png"]);
    const [a] = await anexos(id);

    const detalhe = (await leitor.get(`/agenda/${id}/`)).texto;
    assert.match(detalhe, /data-previa/);
    assert.ok(!detalhe.includes("data-soltar-imagens"));
    assert.ok(!detalhe.includes("Pôr de capa") && !detalhe.includes("Tirar capa"));

    for (const ver of ["mes", "semana"]) {
      const tela = (await leitor.get(`/agenda/?ver=${ver}`)).texto;
      assert.ok(!tela.includes("data-arrastar") && !tela.includes("data-soltar-em"), ver);
      assert.match(tela, new RegExp(`<a\\b[^>]*class="t abrir-cartao"[^>]*href="/agenda/${id}/(?:\\?[^"]*)?"`), `${ver}: o cartao abre o detalhe`);
    }

    assert.equal((await anexar(leitor, id, ["b.png"])).status, 403);
    assert.equal((await leitor.post(`/agenda/${id}/imagens/${a.id}/excluir/`)).status, 403);
    assert.equal((await arrastar(leitor, `/agenda/${id}/mover/`, { data: somarDias(hoje, 1), de: hoje })).status, 403);
    assert.equal((await item(id)).data, hoje);
  });

  test("item que nao existe: 404", async () => {
    assert.equal((await editor.get("/agenda/999999/")).status, 404);
  });
});

describe("arrastar o cartao", () => {
  test("para outro dia: 204 e o item muda de dia", async () => {
    const id = await novoItem({ titulo: "Arrastado" });
    const amanha = somarDias(hoje, 1);
    const r = await arrastar(editor, `/agenda/${id}/mover/`, { data: amanha, de: hoje });
    assert.equal(r.status, 204);
    assert.equal((await item(id)).data, amanha);
  });

  test("se outra pessoa ja mudou o dia, nao anda: 409", async () => {
    const id = await novoItem({ titulo: "Disputado" });
    await app.banco.executar("UPDATE core_itemagenda SET data = ? WHERE id = ?", [somarDias(hoje, 3), id]);
    const r = await arrastar(editor, `/agenda/${id}/mover/`, { data: somarDias(hoje, 1), de: hoje });
    assert.equal(r.status, 409);
    assert.equal((await item(id)).data, somarDias(hoje, 3), "fica onde a outra pessoa pos");
  });

  test("dia invalido nao grava nada", async () => {
    const id = await novoItem({ titulo: "Dia ruim" });
    for (const data of ["lixo", "2026-02-30", "", "%00"]) {
      assert.equal((await arrastar(editor, `/agenda/${id}/mover/`, { data, de: hoje })).status, 409, data);
    }
    assert.equal((await item(id)).data, hoje);
  });

  test("sem JavaScript (formulario comum), volta para a agenda", async () => {
    const id = await novoItem({ titulo: "Sem script" });
    await editor.get("/agenda/");
    const r = await editor.post(`/agenda/${id}/mover/`, { data: somarDias(hoje, 2), de: hoje });
    assert.equal(r.status, 302);
    assert.equal(r.local, "/agenda/");
  });
});
