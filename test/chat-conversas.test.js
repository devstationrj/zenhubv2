// A lista do chat no jeito do WhatsApp (22/10/2026): a conversa mais recente
// primeiro, as abas Tudo / Pessoas / Grupos, e apagar ou limpar a conversa SO
// PARA MIM (a outra parte continua com tudo).

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as chat from "../backend/dominio/chat.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import { subir } from "./apoio-web.js";

let app;
let ana;
let caio;
let contas;
let design;
let direta;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const html = (t) => t.replace(/\s+/g, " ");
const nomes = (t) => [...t.matchAll(/data-conversa-item="\d+"[\s\S]*?<b>([^<]+)<\/b>/g)].map((m) => m[1]);

before(async () => {
  app = await subir();
  await liberarAba(app.banco, "chat", true);
  contas = {
    ana: await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" }),
    caio: await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" }),
  };
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("Ana Lima"), membros: [await pessoa("Caio Reis")] });
  [ana, caio] = await Promise.all(["ana", "caio"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
  await ana.get("/chat/1/");
  direta = Number(/\/chat\/(\d+)\//.exec((await ana.post(`/chat/com/${contas.caio}/`)).local)[1]);
});
after(() => app.encerrar());

describe("a lista", () => {
  test("uma lista so, em secoes: Equipes, Grupos (a geral) e Pessoas; a mais recente primeiro; /chat/ abre a mais recente", async () => {
    await ana.post("/chat/1/enviar/", { texto: "na geral" }, fundo);
    await ana.post(`/chat/${direta}/enviar/`, { texto: "a dois" }, fundo);
    const lista = (await ana.get("/chat/1/?parcial=lista")).texto;
    assert.match(lista, /data-secao="equipes"[\s\S]*data-secao="grupos"[\s\S]*data-secao="pessoas"/, "as tres secoes, nessa ordem");
    assert.deepEqual(nomes(lista), ["Design", "Geral", "Caio Reis"], "Design em Equipes, Geral em Grupos, Caio em Pessoas");
    assert.equal((await ana.get("/chat/")).local, `/chat/${direta}/`);
    const doDesign = (await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id])).id;
    await caio.get(`/chat/${doDesign}/`);
    await caio.post(`/chat/${doDesign}/enviar/`, { texto: "no design" }, fundo);
    assert.equal((await ana.get("/chat/")).local, `/chat/${doDesign}/`, "a mais recente agora e a do Design");
  });

  test("Pessoas agrupa por equipe e inclui quem ainda nao tem conversa; a busca e uma so", async () => {
    await app.criarConta("dani", "Diretoria", { pessoa: "Dani Rocha" });
    const lista = (await ana.get("/chat/1/?parcial=lista")).texto.replace(/\s+/g, " ");
    assert.match(lista, /data-secao="pessoas"[\s\S]*chat-subgrupo-nome[^>]*><i[^>]*><\/i>Design[\s\S]*Caio Reis/, "o Caio sob a equipe Design");
    assert.match(lista, /Sem equipe[\s\S]*data-pessoa-item="\d+" data-nome="dani rocha"/, "a Dani, sem equipe e sem conversa, aparece para abrir uma");
    assert.match(lista, /placeholder="Buscar conversa ou pessoa…"/);
    assert.match(lista, /href="\/chat\/grupos\/novo\/"/);
    assert.match(lista, /href="\/chat\/arquivados\/"/);
    assert.ok(!lista.includes("Conversar com alguém"));
  });
});

describe("apagar so para mim", () => {
  test("apagar a conversa a dois: some da minha lista e do meu historico; a outra pessoa continua com tudo; volta com mensagem nova", async () => {
    assert.match((await ana.get(`/chat/${direta}/apagar/`)).texto, /Apagar conversa[\s\S]*só para você/);
    assert.equal((await ana.post(`/chat/${direta}/apagar/`, {}, fundo)).status, 204);
    assert.ok(!nomes((await ana.get("/chat/1/?lista=pessoas&parcial=lista")).texto).includes("Caio Reis"), "sumiu da lista de conversas da Ana");
    assert.match((await ana.get("/chat/1/?lista=pessoas&parcial=lista")).texto, /data-pessoa-item="\d+"[^>]*data-nome="caio reis"/, "mas o Caio continua em Pessoas, como contato");
    assert.ok(!(await ana.get(`/chat/${direta}/`)).texto.includes("a dois"), "o historico sumiu para a Ana");
    assert.match((await caio.get(`/chat/${direta}/`)).texto, /a dois/, "o Caio continua com tudo");
    assert.ok(nomes((await caio.get("/chat/1/?lista=pessoas&parcial=lista")).texto).includes("Ana Lima"));
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_mensagem WHERE conversa_id = ?", [direta])).n, 1, "nada sai do banco");

    await caio.post(`/chat/${direta}/enviar/`, { texto: "oi de novo" }, fundo);
    const lista = (await ana.get("/chat/1/?lista=pessoas&parcial=lista")).texto;
    assert.ok(nomes(lista).includes("Caio Reis"), "mensagem nova traz a conversa de volta");
    const tela = (await ana.get(`/chat/${direta}/`)).texto;
    assert.match(tela, /oi de novo/);
    assert.ok(!tela.includes("a dois"), "so o que veio depois");
  });

  test("limpar a geral: as mensagens ate agora somem so para mim; nao da para apagar conversa alheia", async () => {
    const antes = await chat.conversasDaConta(app.banco, { id: contas.ana, grupos: ["Marketing"], responsavel: null });
    assert.ok(antes.find((c) => c.tipo === "geral").ultima);
    assert.match((await ana.get("/chat/1/apagar/")).texto, /Limpar conversa/);
    assert.equal((await ana.post("/chat/1/apagar/", {}, fundo)).status, 204);
    assert.ok(!(await ana.get("/chat/1/")).texto.includes("na geral"));
    assert.match((await caio.get("/chat/1/")).texto, /na geral/);
    const depois = await chat.conversasDaConta(app.banco, { id: contas.ana, grupos: ["Marketing"], responsavel: null });
    assert.ok(depois.find((c) => c.tipo === "geral"), "a geral continua na lista");
    assert.equal(depois.find((c) => c.tipo === "geral").ultima, null);

    const outra = await app.criarConta("leitor", "Diretoria");
    const leitor = app.navegador();
    await leitor.entrar("leitor");
    await leitor.get("/chat/1/");
    assert.equal((await leitor.post(`/chat/${direta}/apagar/`, {}, fundo)).status, 404, "nao entra na conversa dos outros");
    void outra;
    assert.match(html((await ana.get("/chat/1/")).texto), /data-acao="excluir" data-rotulo="Limpar conversa"/, "o menu da conversa aberta");
  });
});
