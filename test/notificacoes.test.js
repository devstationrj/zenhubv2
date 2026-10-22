// O sino (22/10/2026): quem recebe o que, o contador do topo, abrir (marca lida
// e leva ao link), ler todas, e o canal de tempo real so da propria conta.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import * as repo from "../backend/dominio/repositorio.js";
import * as notificacoes from "../backend/dominio/notificacoes.js";
import { hojeNoFuso } from "../backend/dominio/tempo.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app;
let ana;
let bia;
let caio;
let contas;
let design;
let hoje;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const html = (t) => t.replace(/\s+/g, " ");
const de = (conta) => app.banco.consultar("SELECT * FROM core_notificacao WHERE usuario_id = ? ORDER BY id", [conta]);

before(async () => {
  app = await subir();
  hoje = hojeNoFuso(app.config.fuso);
  for (const aba of ["chat", "esteira", "mural"]) await liberarAba(app.banco, aba, true);
  contas = {
    ana: await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" }),
    bia: await app.criarConta("bia", "Marketing", { pessoa: "Bia Costa" }),
    caio: await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" }),
  };
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("Ana Lima"), membros: [await pessoa("Bia Costa")] });
  [ana, bia, caio] = await Promise.all(["ana", "bia", "caio"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(() => app.encerrar());

describe("quem recebe o que", () => {
  test("mensagem a dois avisa a outra pessoa; na equipe avisa os membros; a geral nao avisa ninguem", async () => {
    await ana.get("/chat/1/");
    await ana.post("/chat/1/enviar/", { texto: "Bom dia a todos" }, fundo);
    assert.equal((await de(contas.caio)).length, 0, "a geral so acende o balao");

    const r = await ana.post(`/chat/com/${contas.caio}/`);
    const direta = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
    await ana.post(`/chat/${direta}/enviar/`, { texto: "Oi Caio, viu a arte?" }, fundo);
    const doCaio = await de(contas.caio);
    assert.equal(doCaio.length, 1);
    assert.equal(doCaio[0].tipo, "mensagem");
    assert.match(doCaio[0].texto, /^Ana Lima: Oi Caio, viu a arte\?$/);
    assert.equal(doCaio[0].link, `/chat/${direta}/`);
    assert.equal((await de(contas.ana)).length, 0, "quem mandou nao e avisado");

    await bia.get("/chat/1/");
    const equipeConversa = await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id]);
    await bia.post(`/chat/${equipeConversa.id}/enviar/`, { texto: "Template novo no Drive" }, fundo);
    assert.match((await de(contas.ana)).at(-1).texto, /^Bia Costa em Design: Template novo/);
    assert.equal((await de(contas.caio)).length, 1, "Caio nao e do Design");
  });

  test("mencao com @: avisa quem foi citado, ate na geral; o texto sai marcado; quem nao entra na conversa nao e avisado", async () => {
    await ana.get("/chat/1/");
    const antesCaio = (await de(contas.caio)).length;
    await ana.post("/chat/1/enviar/", { texto: "Ei @Caio Reis, @bia e @ninguem: olhem o roteiro" }, fundo);
    const doCaio = await de(contas.caio);
    assert.equal(doCaio.length, antesCaio + 1);
    assert.equal(doCaio.at(-1).tipo, "mencao");
    assert.match(doCaio.at(-1).texto, /^Ana Lima mencionou você na geral: Ei @Caio Reis, @bia/);
    assert.match((await de(contas.bia)).at(-1).texto, /mencionou você na geral/, "pelo login tambem");
    const t = (await caio.get("/chat/1/")).texto;
    assert.match(t, /Ei <mark class="mencao">@Caio Reis<\/mark>, <mark class="mencao">@bia<\/mark> e @ninguem: olhem o roteiro/);
    assert.match((await caio.get("/chat/contatos/?conversa=1")).texto, /"nome":"Ana Lima"/);
    // O endereco que o seletor do campo usa vem pronto do template, com a conversa uma vez so.
    const pagina = (await caio.get("/chat/1/")).texto;
    assert.match(pagina, /data-contatos="\/chat\/contatos\/\?conversa=1"/);
    const r2 = await ana.post(`/chat/com/${contas.caio}/`);
    const direta = Number(/\/chat\/(\d+)\//.exec(r2.local)[1]);
    assert.match((await caio.get(`/chat/contatos/?conversa=${direta}`)).texto, /"nome":"Ana Lima"/, "na conversa a dois a outra pessoa aparece");
    assert.match((await caio.get(`/chat/${direta}/`)).texto, new RegExp(`data-contatos="/chat/contatos/\\?conversa=${direta}"`));
    assert.equal((await caio.get("/chat/contatos/")).status, 404, "sem a conversa nao ha lista");

    // Na conversa do Design, mencionar o Caio (que nao e do Design) nao gera aviso para ele.
    const equipeConversa = await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id]);
    const antes = (await de(contas.caio)).length;
    await ana.post(`/chat/${equipeConversa.id}/enviar/`, { texto: "@Caio Reis não vê isto" }, fundo);
    assert.equal((await de(contas.caio)).length, antes);
    // A Bia e do Design e foi mencionada: recebe a mencao, nao a de "mensagem na equipe" em dobro.
    await ana.post(`/chat/${equipeConversa.id}/enviar/`, { texto: "@Bia Costa olha aqui" }, fundo);
    const daBia = await de(contas.bia);
    assert.equal(daBia.at(-1).tipo, "mencao");
    assert.ok(!(daBia.at(-2).tipo === "mensagem" && /olha aqui/.test(daBia.at(-2).texto)), "sem duplicar");
  });

  test("esteira: trabalho no meu nome, chegada na etapa da minha equipe e aprovacao", async () => {
    const pessoaDoCaio = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Caio Reis'")).id;
    const projeto = await repo.inserir(app.banco,"projeto",{nome:"Campanha",status:"andamento"});
    const etapas = await app.banco.consultar("SELECT id, nome FROM core_etapa WHERE projeto_id = ? ORDER BY posicao",[projeto]);
    // A etapa Revisao e do Design.
    await app.banco.executar("UPDATE core_etapa SET equipe_id = ? WHERE id = ?", [design.id, etapas[3].id]);

    await ana.get("/esteira/novo/");
    assert.equal((await ana.post("/esteira/novo/", { titulo: "Post de Natal", tipo: "post", etapa: String(etapas[0].id), prioridade: "media", responsavel: String(pessoaDoCaio) })).status, 302);
    let doCaio = await de(contas.caio);
    assert.match(doCaio.at(-1).texto, /^Ana Lima pôs “Post de Natal” no seu nome$/);
    const t = await app.banco.um("SELECT id FROM core_trabalho WHERE titulo = 'Post de Natal'");
    assert.equal(doCaio.at(-1).link, `/esteira/${t.id}/`);

    await caio.get("/esteira/");
    const antesBia = (await de(contas.bia)).length;
    assert.equal((await caio.post(`/esteira/${t.id}/mover/`, { etapa: etapas[3].id, de: etapas[0].id }, fundo)).status, 204);
    assert.match((await de(contas.bia)).at(-1).texto, /“Post de Natal” chegou em Revisão: é a vez da sua equipe/);
    assert.equal((await de(contas.bia)).length, antesBia + 1);
    assert.match((await de(contas.ana)).at(-1).texto, /chegou em Revisão/, "a Ana tambem e do Design");

    await ana.post(`/esteira/${t.id}/aprovacao/`, { valor: "aprovado" }, fundo);
    doCaio = await de(contas.caio);
    assert.match(doCaio.at(-1).texto, /^Ana Lima aprovou “Post de Natal”$/);
  });

  test("mural: aviso para a empresa avisa todo mundo; para a equipe, so os membros", async () => {
    await caio.get("/mural/novo/");
    await caio.post("/mural/novo/", { titulo: "Festa de fim de ano", texto: "Dia 20.", equipe: "" });
    assert.match((await de(contas.ana)).at(-1).texto, /^Caio Reis publicou no mural: Festa de fim de ano$/);
    assert.match((await de(contas.bia)).at(-1).texto, /Festa de fim de ano/);
    assert.ok(!(await de(contas.caio)).some((n) => /Festa/.test(n.texto)));
    const antesCaio = (await de(contas.caio)).length;
    await ana.get("/mural/novo/");
    await ana.post("/mural/novo/", { titulo: "Só pro Design", texto: "x", equipe: String(design.id) });
    assert.match((await de(contas.bia)).at(-1).texto, /Só pro Design/);
    assert.equal((await de(contas.caio)).length, antesCaio);
  });

  test("agenda: item para a equipe avisa os membros", async () => {
    await ana.get("/agenda/nova/");
    await ana.post("/agenda/nova/", { titulo: "Reunião de pauta", data: hoje, hora: "", tipo: "reuniao", canal: "", visibilidade: "equipe", equipe: String(design.id), observacoes: "" });
    const n = (await de(contas.bia)).at(-1);
    assert.match(n.texto, /^Ana Lima pôs na agenda da equipe: Reunião de pauta \(\d\d\/\d\d\)$/);
    assert.match(n.link, /^\/agenda\/\d+\/$/);
  });
});

describe("o sino", () => {
  test("o contador no topo, a gaveta, abrir (marca lida e leva ao link) e ler todas", async () => {
    const todas = await de(contas.caio);
    const naoLidas = todas.filter((n) => !n.lida).length;
    assert.ok(naoLidas >= 3);
    const pagina = (await caio.get("/")).texto;
    assert.match(pagina, new RegExp(`<span class="topo-contador" data-contador >${naoLidas}</span>`));
    assert.match(pagina, /data-vivo-url="\/notificacoes\/\?parcial=sino" data-vivo-assunto="notificacoes:\d+"/);

    const sino = html((await caio.get("/notificacoes/?parcial=sino")).texto);
    assert.match(sino, new RegExp(`data-contador-valor="${naoLidas}"`));
    assert.match(sino, /class="notif nova tipo-mensagem"/);
    assert.ok(!sino.includes("<html"));

    const primeira = todas[0];
    const r = await caio.get(`/notificacoes/${primeira.id}/abrir/`);
    assert.equal(r.status, 302);
    assert.equal(r.local, primeira.link);
    assert.equal((await app.banco.um("SELECT lida FROM core_notificacao WHERE id = ?", [primeira.id])).lida, 1);
    assert.equal((await ana.get(`/notificacoes/${primeira.id}/abrir/`)).status, 404, "a notificacao e so de quem recebeu");

    await caio.get("/notificacoes/");
    assert.equal((await caio.post("/notificacoes/ler-todas/", {}, fundo)).status, 204);
    assert.equal(await notificacoes.naoLidas(app.banco, contas.caio), 0);
    assert.match((await caio.get("/")).texto, /<span class="topo-contador" data-contador hidden>0<\/span>/);
    assert.match((await caio.get("/notificacoes/")).texto, /nada novo por enquanto/);
  });

  test("o canal de tempo real: so a propria conta acompanha o seu sino", async () => {
    const intruso = await abrirEventos(ana.base, ana.cookies, `assuntos=notificacoes:${contas.caio}`);
    const dono = await abrirEventos(caio.base, caio.cookies, `assuntos=notificacoes:${contas.caio}`);
    await notificacoes.notificar(app.banco, app.hub, [contas.caio], { tipo: "teste", texto: "Oi", link: "/" });
    assert.ok(await dono.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === `notificacoes:${contas.caio}`), 3000));
    await new Promise((ok) => setTimeout(ok, 150));
    assert.ok(!intruso.eventos.some((e) => e.dados?.assunto === `notificacoes:${contas.caio}`));
    await intruso.fechar();
    await dono.fechar();
  });
});
