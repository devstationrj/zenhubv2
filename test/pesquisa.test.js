// Pesquisa anônima (10/11/2026): página pública, linha sem identificação,
// um envio por mês pelo cookie e painel só para quem administra, com mínimo de 3.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { cicloAtual } from "../backend/dominio/pesquisa.js";
import { subir } from "./apoio-web.js";

const RESPOSTA = { satisfacao: "4", enps: "9", clima: "5", lideranca: "3", reconhecimento: "4", plano: "Quero participar", plano_obs: " Incluir dependentes. ", comentario: "  Mais reuniões curtas.  " };

async function colunas(banco) {
  if (banco.dialeto === "sqlite") return (await banco.consultar("PRAGMA table_info(core_respostapesquisa)")).map((c) => c.name).sort();
  return (await banco.consultar("SELECT column_name FROM information_schema.columns WHERE table_name = 'core_respostapesquisa'"))
    .map((c) => c.column_name).sort();
}

describe("pesquisa anônima", () => {
  let app;
  before(async () => {
    app = await subir();
    await app.criarConta("chefe", "Administracao");
    await app.criarConta("ana", "Marketing");
  });
  after(() => app.encerrar());

  test("a tela de entrar tem o link, sem script inline", async () => {
    for (const caminho of ["/contas/entrar/", "/contas/pedir-acesso/"]) {
      const r = await app.navegador().get(caminho);
      assert.match(r.texto, /class="login-pesquisa" href="\/pesquisa\/"/);
      assert.doesNotMatch(r.texto, /<script(?![^>]*\bsrc=)[^>]*>/);
      assert.doesNotMatch(r.texto, /\son[a-z]+="/);
    }
  });

  test("a tabela não tem nenhuma coluna que identifique ou date a resposta", async () => {
    assert.deepEqual(await colunas(app.banco),
      ["ciclo", "clima", "comentario", "enps", "id", "lideranca", "plano", "plano_obs", "reconhecimento", "satisfacao"]);
  });

  test("abre sem login, recusa sem CSRF e grava uma linha anônima", async () => {
    const nav = app.navegador();
    const tela = await nav.get("/pesquisa/");
    assert.equal(tela.status, 200);
    assert.match(tela.texto, /data-pesquisa-react/);
    assert.match(tela.texto, /Anônima/);
    assert.match(tela.texto, /Temporária/);

    const semCsrf = await nav.post("/pesquisa/", RESPOSTA, { comCsrf: false });
    assert.equal(semCsrf.status, 403);

    const antes = Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_respostapesquisa")).n);
    const r = await nav.post("/pesquisa/", RESPOSTA);
    assert.equal(r.status, 200);
    assert.match(r.texto, /Missão cumprida/);
    assert.match(r.cabecalhos.get("set-cookie"), /pesquisa_respondida=\d{4}-\d{2};.*HttpOnly/);
    const linhas = await app.banco.consultar("SELECT * FROM core_respostapesquisa");
    assert.equal(linhas.length, antes + 1);
    const ultima = linhas.at(-1);
    assert.equal(ultima.ciclo, cicloAtual(app.config.fuso));
    assert.equal(ultima.comentario, "Mais reuniões curtas.");
    assert.equal(ultima.plano, "Quero participar");
    assert.equal(ultima.plano_obs, "Incluir dependentes.");
    assert.equal(Number(ultima.enps), 9);

    const de_novo = await nav.get("/pesquisa/");
    assert.match(de_novo.texto, /Você já respondeu este mês/);
    const repetido = await nav.post("/pesquisa/", RESPOSTA);
    assert.match(repetido.texto, /Você já respondeu este mês/);
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes + 1);
  });

  test("valores fora da faixa e plano desconhecido são recusados", async () => {
    const nav = app.navegador();
    await nav.get("/pesquisa/");
    const antes = (await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length;
    const r = await nav.post("/pesquisa/", { ...RESPOSTA, satisfacao: "6", enps: "11", plano: "Participo", comentario: "x".repeat(1501) });
    assert.equal(r.status, 400);
    assert.match(r.texto, /Escolha de 1 a 5 estrelas/);
    assert.match(r.texto, /Escolha uma nota de 0 a 10/);
    assert.match(r.texto, /plano de saúde/);
    assert.match(r.texto, /no máximo 1500/);
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes);
  });

  test("o painel exige Administração e só mostra números com 3 respostas", async () => {
    const ciclo = "2026-01";
    const anonimo = await app.navegador().get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    assert.equal(anonimo.status, 302);
    const ana = app.navegador();
    await ana.entrar("ana");
    assert.equal((await ana.get("/pesquisa/resultados/")).status, 403);
    assert.equal((await ana.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`)).status, 403);

    const chefe = app.navegador();
    await chefe.entrar("chefe");
    const inserir = (c) => app.banco.inserir("core_respostapesquisa", {
      ciclo, satisfacao: 4, enps: 10, clima: 4, lideranca: 4, reconhecimento: 4, plano: "Quero participar", plano_obs: c ? `obs ${c}` : null, comentario: c,
    });
    await inserir("um comentário");
    await inserir(null);
    let r = await chefe.get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    assert.equal(r.status, 200);
    assert.match(r.texto, /Poucas respostas para mostrar sem identificar ninguém/);
    assert.doesNotMatch(r.texto, /eNPS/);
    assert.doesNotMatch(r.texto, /um comentário/);
    assert.equal((await chefe.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`)).status, 404);

    await inserir("outro comentário");
    r = await chefe.get(`/pesquisa/resultados/?ciclo=${ciclo}`);
    assert.match(r.texto, /eNPS/);
    assert.match(r.texto, /\+100/);
    assert.match(r.texto, /um comentário/);
    assert.match(r.texto, /Plano de saúde/);
    assert.match(r.texto, /obs um comentário/);
    const csv = await chefe.get(`/pesquisa/resultados/dados.csv?ciclo=${ciclo}`);
    assert.equal(csv.status, 200);
    assert.match(csv.texto, /satisfacao;enps/);
    assert.doesNotMatch(csv.texto, /comentário/);
  });

  test("quem administra oculta e mostra a pesquisa; oculta, nada é gravado", async () => {
    const ana = app.navegador();
    await ana.entrar("ana");
    await ana.get("/administracao/");
    assert.equal((await ana.post("/administracao/pesquisa/", { aberta: "0" })).status, 403);

    const chefe = app.navegador();
    await chefe.entrar("chefe");
    const adm = await chefe.get("/administracao/");
    assert.match(adm.texto, /Ocultar pesquisa/);
    assert.equal((await chefe.post("/administracao/pesquisa/", { aberta: "0" }, { comCsrf: false })).status, 403);
    assert.equal((await chefe.post("/administracao/pesquisa/", { aberta: "0" })).status, 302);
    assert.match((await chefe.get("/administracao/")).texto, /Mostrar pesquisa/);

    const visitante = app.navegador();
    for (const caminho of ["/contas/entrar/", "/contas/pedir-acesso/"]) {
      assert.doesNotMatch((await visitante.get(caminho)).texto, /login-pesquisa/);
    }
    const fechada = await visitante.get("/pesquisa/");
    assert.match(fechada.texto, /A pesquisa está fechada/);
    const antes = (await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length;
    const r = await visitante.post("/pesquisa/", RESPOSTA);
    assert.match(r.texto, /A pesquisa está fechada/);
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes);
    assert.equal((await chefe.get("/pesquisa/resultados/")).status, 200);

    await chefe.post("/administracao/pesquisa/", { aberta: "1", volta: "resultados" });
    assert.match((await app.navegador().get("/contas/entrar/")).texto, /login-pesquisa/);
  });

  test("o escritório inteiro responde do mesmo endereço: dez pessoas seguidas não são barradas", async () => {
    // Todos os navegadores dos testes saem do mesmo IP, como a equipe no mesmo Wi-Fi.
    const antes = (await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length;
    for (let i = 0; i < 10; i++) {
      const pessoa = app.navegador();
      await pessoa.get("/pesquisa/");
      const r = await pessoa.post("/pesquisa/", RESPOSTA);
      assert.equal(r.status, 200, `a pessoa ${i + 1} foi barrada`);
    }
    assert.equal((await app.banco.consultar("SELECT id FROM core_respostapesquisa")).length, antes + 10);
  });
});
