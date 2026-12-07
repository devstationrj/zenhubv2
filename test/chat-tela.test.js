// A tela dos grupos (22/10/2026, etapa 2): a folha de novo grupo, a conversa
// criada ja aberta, o cabecalho, o menu, a pagina de membros (adicionar, remover,
// sair), renomear, encerrar e os arquivados.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

let app;
let hoje;
let ana;
let bia;
let caio;
let admin;
let contas;
let pessoas;
let design;
let grupo;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const html = (t) => t.replace(/\s+/g, " ");

before(async () => {
  app = await subir({ equipeAutomatica: false });
  hoje = hojeNoFuso(app.config.fuso);
  await liberarAba(app.banco, "chat", true);
  contas = {
    ana: await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" }),
    bia: await app.criarConta("bia", "Marketing", { pessoa: "Bia Costa" }),
    caio: await app.criarConta("caio", "Diretoria", { pessoa: "Caio Reis" }),
    admin: await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" }),
  };
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  pessoas = { ana: await pessoa("Ana Lima"), bia: await pessoa("Bia Costa"), caio: await pessoa("Caio Reis") };
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: pessoas.ana, membros: [pessoas.bia] });
  // Conta sem equipe nao entra em nada (05/11/2026): o Caio, que so le, tem a dele.
  await app.equipeDeTeste("Diretoria", ["caio"]);
  [ana, bia, caio, admin] = await Promise.all(["ana", "bia", "caio", "admin"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(() => app.encerrar());

describe("novo grupo", () => {
  test("a folha oferece as equipes (so as minhas marcaveis) e as pessoas; criar abre a conversa", async () => {
    const folha = html((await ana.get("/chat/grupos/novo/")).texto);
    assert.match(folha, /name="equipes" value="\d+" checked|name="equipes" value="\d+"/);
    assert.match(folha, /<b>Design<\/b><small>você está nela<\/small>/);
    assert.match(folha, /name="pessoas" value="\d+" data-rotulo="Caio Reis"/);
    assert.ok(!folha.includes('data-rotulo="Ana Lima"'), "eu nao me escolho");
    const doCaio = html((await caio.get("/chat/grupos/novo/")).texto);
    assert.match(doCaio, /class="caixa caixa-desligada cor-rosa"/, "equipe de que nao faco parte: so quem esta nela");

    const r = await ana.post("/chat/grupos/novo/", { nome: "Campanha de Natal", equipes: String(design.id), pessoas: String(contas.caio), encerra_em: somarDias(hoje, 10) });
    assert.equal(r.status, 302, r.texto.slice(0, 200));
    grupo = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
    const tela = html((await ana.get(`/chat/${grupo}/`)).texto);
    assert.match(tela, /<b>Campanha de Natal<\/b><small>3 pessoas · encerra em \d\d\/\d\d<\/small>/, "o cabecalho");
    assert.match(tela, /data-secao="grupos"[\s\S]*data-conversa-item="\d+"[^>]* data-nome="campanha de natal"/, "ja esta na secao Grupos");
    assert.match(tela, /Ver membros \(3\)/);
    assert.match(tela, /Renomear/);
    assert.match(tela, /data-rotulo="Encerrar grupo"/);
    assert.match(tela, /data-rotulo="Sair do grupo"/);

    const erro = await ana.post("/chat/grupos/novo/", { nome: "", pessoas: String(contas.caio) });
    assert.equal(erro.status, 200);
    assert.match(erro.texto, /Dê um nome ao grupo/);
    const intruso = await caio.post("/chat/grupos/novo/", { nome: "Intruso", equipes: String(design.id) });
    assert.match(intruso.texto, /só por quem está numa delas/);
  });

  test("a Bia (pelo Design) e o Caio (avulso) entram; quem nao e membro recebe 404; a Diretoria conversa", async () => {
    assert.equal((await bia.get(`/chat/${grupo}/`)).status, 200);
    assert.equal((await caio.get(`/chat/${grupo}/`)).status, 200);
    assert.equal((await admin.get(`/chat/${grupo}/`)).status, 404, "administracao nao concede acesso");
    await app.criarConta("dani", "Marketing", { pessoa: "Dani Rocha" });
    await app.equipeDeTeste("Equipe da Dani", ["dani"]);
    const dani = app.navegador();
    await dani.entrar("dani");
    assert.equal((await dani.get(`/chat/${grupo}/`)).status, 404);
    await caio.get(`/chat/${grupo}/`);
    assert.equal((await caio.post(`/chat/${grupo}/enviar/`, { texto: "oi do Caio" }, fundo)).status, 204, "Leitura conversa");
    assert.match((await ana.get(`/chat/${grupo}/`)).texto, /oi do Caio/);
  });
});

describe("membros, renomear, encerrar, sair", () => {
  test("a pagina de membros mostra a equipe de cada um; so quem gerencia adiciona e remove", async () => {
    const pagina = html((await ana.get(`/chat/${grupo}/membros/`)).texto);
    assert.match(pagina, /Grupo entre equipes: <span class="etiqueta etiqueta-equipe cor-rosa">Design<\/span>/);
    assert.match(pagina, /<b>Bia Costa<\/b> <small><span class="etiqueta etiqueta-equipe cor-rosa">Design<\/span> · participante/);
    assert.match(pagina, /<b>Caio Reis<\/b> <small><span class="etiqueta etiqueta-equipe cor-azul">Diretoria<\/span> · participante/);
    assert.match(pagina, /id="adicionar"/);
    assert.match(pagina, /data-rotulo="Dani Rocha"/, "quem esta fora aparece para adicionar");
    const daBia = html((await bia.get(`/chat/${grupo}/membros/`)).texto);
    assert.ok(!daBia.includes('id="adicionar"'), "membro comum nao adiciona");
    assert.ok(!daBia.includes(">Remover<"));

    const dani = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Dani Rocha'")).id;
    await bia.get(`/chat/${grupo}/membros/`);
    assert.equal((await bia.post(`/chat/${grupo}/membros/adicionar/`, { pessoas: String(dani) })).status, 403);
    await ana.get(`/chat/${grupo}/membros/`);
    assert.equal((await ana.post(`/chat/${grupo}/membros/adicionar/`, { pessoas: String(dani) })).status, 302);
    assert.match((await ana.get(`/chat/${grupo}/membros/`)).texto, /Dani Rocha/);
    assert.equal((await ana.post(`/chat/${grupo}/membros/${dani}/remover/`)).status, 302);
    assert.ok(!html((await ana.get(`/chat/${grupo}/membros/`)).texto).includes("<b>Dani Rocha</b> <small>"), "saiu da lista de membros (continua na de adicionar)");
    // Administracao nao concede acesso nem permite adicionar a propria conta.
    await admin.get(`/chat/${grupo}/membros/`);
    assert.equal((await admin.post(`/chat/${grupo}/membros/adicionar/`, { pessoas: String(dani) })).status, 404);
  });

  test("renomear e sair", async () => {
    assert.equal((await bia.get(`/chat/${grupo}/renomear/`)).status, 403);
    await ana.get(`/chat/${grupo}/renomear/`);
    assert.equal((await ana.post(`/chat/${grupo}/renomear/`, { nome: "Natal 2026" })).status, 302);
    assert.match((await ana.get(`/chat/${grupo}/`)).texto, /<b>Natal 2026<\/b>/);
    assert.match((await ana.post(`/chat/${grupo}/renomear/`, { nome: "" })).texto, /Dê um nome/);

    await caio.get(`/chat/${grupo}/`);
    assert.equal((await caio.post(`/chat/${grupo}/sair/`, {}, fundo)).status, 204);
    assert.equal((await caio.get(`/chat/${grupo}/`)).status, 404, "saiu, nao entra mais");
  });

  test("encerrar: some da lista, abre em Arquivados so para ler, e o menu nao oferece mais encerrar", async () => {
    await bia.get(`/chat/${grupo}/`);
    assert.equal((await bia.post(`/chat/${grupo}/encerrar/`, {}, fundo)).status, 403);
    await ana.get(`/chat/${grupo}/`);
    assert.equal((await ana.post(`/chat/${grupo}/encerrar/`, {}, fundo)).status, 204);
    assert.ok(!(await ana.get("/chat/1/?parcial=lista")).texto.includes("Natal 2026"), "sumiu da lista");
    const arquivados = html((await ana.get("/chat/arquivados/")).texto);
    assert.match(arquivados, /data-secao="arquivados"[\s\S]*Natal 2026/);
    const tela = html((await ana.get(`/chat/${grupo}/`)).texto);
    assert.match(tela, /class="chat-encerrado">Grupo encerrado em \d\d\/\d\d\/\d{4} · só leitura/);
    assert.ok(!tela.includes("data-chat-form"), "sem campo de escrever");
    assert.ok(!tela.includes('data-rotulo="Encerrar grupo"'));
    assert.equal((await ana.post(`/chat/${grupo}/enviar/`, { texto: "ainda?" }, fundo)).status, 422);
  });
});
