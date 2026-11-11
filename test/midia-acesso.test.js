// Quem abre cada arquivo de media/ (revisão de segurança de 11/11/2026): o link de um arquivo
// vaza, então cada pasta com dono confere o dono — documento de outra equipe, anexo de conversa
// alheia e capa de quadro alheio dão 404 mesmo para quem tem o endereço.

import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as repositorio from "../backend/dominio/repositorio.js";
import { abrirEventos, subir } from "./apoio-web.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");

let app;
let ana;
let bia;
let caio;
let chefe;
let equipeA;

function gravarArquivo(relativo, conteudo) {
  mkdirSync(path.join(app.config.pastaMidia, path.dirname(relativo)), { recursive: true });
  writeFileSync(path.join(app.config.pastaMidia, relativo), conteudo);
}

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await app.criarConta("ana", "Marketing", { pessoa: "Ana" });
  await app.criarConta("bia", "Marketing", { pessoa: "Bia" });
  await app.criarConta("caio", "Marketing", { pessoa: "Caio" });
  await app.criarConta("chefe", "Administracao", { pessoa: "Chefe" });
  equipeA = await app.equipeDeTeste("Equipe A", ["ana"]);
  await app.equipeDeTeste("Equipe B", ["bia", "caio"]);
  await liberarAba(app.banco, "chat", true);
  [ana, bia, caio, chefe] = await Promise.all(["ana", "bia", "caio", "chefe"].map(async (login) => {
    const nav = app.navegador();
    await nav.entrar(login);
    return nav;
  }));
});
after(() => app.encerrar());

describe("arquivos de media/ conferem o dono", () => {
  test("o documento anexado a um arquivo da equipe A não abre para a equipe B, nem pelo link direto", async () => {
    const rel = "arquivos/docs/2026/11/11111111-2222-3333-4444-555555555555.pdf";
    gravarArquivo(rel, "%PDF-1.4 contrato da equipe A");
    const id = await repositorio.inserir(app.banco, "arquivo", { nome: "Contrato A", tipo: "contrato", projeto: null, equipe: equipeA, url: "", observacoes: "" });
    await app.banco.executar("UPDATE core_arquivo SET arquivo = ?, arquivo_nome = 'c.pdf' WHERE id = ?", [rel, id]);

    assert.equal((await ana.get(`/media/${rel}`)).status, 200, "a equipe dona abre");
    assert.equal((await chefe.get(`/media/${rel}`)).status, 200, "quem administra abre");
    const outra = await bia.get(`/media/${rel}`);
    assert.equal(outra.status, 404, "a outra equipe não abre pelo link direto");
    assert.doesNotMatch(outra.texto, /contrato/);
  });

  test("a capa de um arquivo da equipe A não abre para a equipe B", async () => {
    const rel = "arquivos/2026/11/22222222-2222-3333-4444-555555555555.png";
    gravarArquivo(rel, PNG);
    await repositorio.inserir(app.banco, "arquivo", { nome: "Arte A", tipo: "arte", projeto: null, equipe: equipeA, url: "", observacoes: "", capa: rel });
    assert.equal((await ana.get(`/media/${rel}`)).status, 200);
    assert.equal((await bia.get(`/media/${rel}`)).status, 404);
  });

  test("o anexo de uma conversa a dois só abre para os dois", async () => {
    await bia.get("/chat/1/");
    const r = await bia.post(`/chat/com/${(await app.banco.um("SELECT id FROM auth_user WHERE username = 'caio'")).id}/`);
    const conversa = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
    await bia.get(`/chat/${conversa}/`);
    const form = new FormData();
    form.set("_csrf", bia.csrf);
    form.set("texto", "");
    form.append("arquivo", new Blob([PNG], { type: "image/png" }), "segredo.png");
    const envio = await bia.pedir(`/chat/${conversa}/anexar/`, { metodo: "POST", corpo: form, cabecalhos: { "X-Requested-With": "fetch" } });
    assert.ok([200, 204].includes(envio.status), `anexo enviado (${envio.status})`);
    const { arquivo } = await app.banco.um("SELECT arquivo FROM core_mensagem WHERE conversa_id = ? AND arquivo <> '' ORDER BY id DESC", [conversa]);

    assert.equal((await bia.get(`/media/${arquivo}`)).status, 200, "quem mandou abre");
    assert.equal((await caio.get(`/media/${arquivo}`)).status, 200, "quem recebeu abre");
    assert.equal((await ana.get(`/media/${arquivo}`)).status, 404, "uma terceira pessoa não abre");
    assert.equal((await chefe.get(`/media/${arquivo}`)).status, 404, "nem quem administra lê a conversa alheia");
  });

  test("arquivo solto numa pasta com dono, sem registro, não abre", async () => {
    const rel = "chat/2026/11/33333333-2222-3333-4444-555555555555.pdf";
    gravarArquivo(rel, "%PDF-1.4 sem dono");
    assert.equal((await ana.get(`/media/${rel}`)).status, 404);
  });

  test("ajustar o enquadramento de uma imagem que a conta não vê dá 404", async () => {
    const rel = "arquivos/2026/11/44444444-2222-3333-4444-555555555555.png";
    gravarArquivo(rel, PNG);
    await repositorio.inserir(app.banco, "arquivo", { nome: "Arte A2", tipo: "arte", projeto: null, equipe: equipeA, url: "", observacoes: "", capa: rel });
    assert.equal((await bia.get(`/imagens/ajustar/?arquivo=${rel}`)).status, 404);
    await bia.get("/mural/");
    const post = await bia.post("/imagens/ajustar/", { arquivo: rel, foco_x: "10", foco_y: "10", zoom: "120" });
    assert.equal(post.status, 404);
    assert.ok(!(await app.banco.um("SELECT * FROM core_ajusteimagem WHERE arquivo = ?", [rel])), "nada gravado");
    assert.equal((await ana.get(`/imagens/ajustar/?arquivo=${rel}`)).status, 200, "a equipe dona ajusta");
  });
});

describe("o tempo real não leva títulos de outra equipe", () => {
  test("a equipe B é avisada que Projetos mudou, mas sem o nome do projeto da equipe A", async () => {
    const sse = await abrirEventos(app.base, bia.cookies, "assuntos=projetos,visao,arquivos&editando=projeto:999999");
    await ana.get("/cadastro/projeto/novo/");
    const r = await ana.post("/cadastro/projeto/novo/", { nome: "Projeto Secreto da Equipe A", equipe: String(equipeA), status: "planejamento", cor: "azul", borda: "fina", fonte: "padrao", progresso: "0", descricao: "" });
    assert.equal(r.status, 302);
    assert.ok(await sse.esperar((eventos) => eventos.some((e) => e.evento === "mudou" && e.dados.assunto === "projetos")), "o aviso de que Projetos mudou chegou");
    await sse.fechar();
    const texto = JSON.stringify(sse.eventos);
    assert.doesNotMatch(texto, /Projeto Secreto/, "o título não vai para quem não vê o projeto");
  });

  test("quem não vê o projeto não consegue se registrar como editando nele", async () => {
    const id = (await app.banco.um("SELECT id FROM core_projeto WHERE nome = 'Projeto Secreto da Equipe A'")).id;
    const sse = await abrirEventos(app.base, bia.cookies, `assuntos=projeto:${id}&editando=projeto:${id}`);
    await new Promise((pronto) => setTimeout(pronto, 150));
    assert.deepEqual(app.hub.quemEdita(`projeto:${id}`, 0), [], "a outra equipe não aparece como editando");
    await sse.fechar();
  });
});

describe("um envio não enche a memória", () => {
  test("seis imagens de 7,5 MB (45 MB) são recusadas pelo teto de 40 MB e nada é criado", async () => {
    await ana.get("/cadastro/projeto/novo/");
    const form = new FormData();
    form.set("_csrf", ana.csrf);
    for (const [k, v] of Object.entries({ nome: "Projeto Pesado", equipe: String(equipeA), status: "planejamento", cor: "azul", borda: "fina", fonte: "padrao", progresso: "0" })) form.set(k, v);
    const imagem = Buffer.concat([PNG, Buffer.alloc(7.5 * 1024 * 1024)]);
    for (let i = 0; i < 6; i++) form.append("capa", new Blob([imagem], { type: "image/png" }), `capa${i}.png`);
    const r = await ana.pedir("/cadastro/projeto/novo/", { metodo: "POST", corpo: form });
    assert.notEqual(r.status, 302, "não salvou");
    assert.match(r.texto, /O envio passa de 40 MB/);
    assert.ok(!(await app.banco.um("SELECT id FROM core_projeto WHERE nome = 'Projeto Pesado'")));
  });

  test("uma imagem de 9 MB é recusada pelo teto da imagem", async () => {
    await ana.get("/cadastro/projeto/novo/");
    const form = new FormData();
    form.set("_csrf", ana.csrf);
    for (const [k, v] of Object.entries({ nome: "Projeto Imagem Grande", equipe: String(equipeA), status: "planejamento", cor: "azul", borda: "fina", fonte: "padrao", progresso: "0" })) form.set(k, v);
    form.append("capa", new Blob([Buffer.concat([PNG, Buffer.alloc(9 * 1024 * 1024)])], { type: "image/png" }), "grande.png");
    const r = await ana.pedir("/cadastro/projeto/novo/", { metodo: "POST", corpo: form });
    assert.notEqual(r.status, 302);
    assert.match(r.texto, /A imagem passa de 8 MB/);
  });
});
