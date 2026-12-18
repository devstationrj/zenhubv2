// O Chat (22/10/2026): a conversa geral, as de equipe, as diretas; quem entra em
// qual; mandar mensagem; nao lidas; e o canal de tempo real so para quem entra.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as chat from "../backend/dominio/chat.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app;
let ana;
let caio;
let admin;
let leitor;
let contas;
let design;

const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const html = (t) => t.replace(/\s+/g, " ");

before(async () => {
  app = await subir();
  await liberarAba(app.banco, "chat", true);
  contas = {
    ana: await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" }),
    caio: await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" }),
    admin: await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" }),
    leitor: await app.criarConta("leitor", "Diretoria"),
  };
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("Ana Lima"), membros: [] });
  [ana, caio, admin, leitor] = await Promise.all(["ana", "caio", "admin", "leitor"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(() => app.encerrar());

describe("chat", () => {
  test("a geral existe para todo mundo; a de equipe nasce ao abrir e so a equipe ve", async () => {
    const entrada = await ana.get("/chat/");
    assert.equal(entrada.status, 302);
    assert.equal(entrada.local, "/chat/1/", "a geral abre por padrao");
    const deAna = (await ana.get("/chat/1/")).texto;
    assert.match(deAna, /<b>Geral<\/b>/);
    assert.match(deAna, /<b>Design<\/b>/, "a conversa do Design nasceu para a Ana");
    assert.match(deAna, /class="chat-item atual[^"]*" href="\/chat\/1\/"/);
    const deCaio = (await caio.get("/chat/1/")).texto;
    assert.ok(!deCaio.includes("<b>Design</b>"), "Caio nao e do Design");
    assert.doesNotMatch((await admin.get("/chat/1/")).texto, /<b>Design<\/b>/);
    assert.match((await leitor.get("/chat/1/")).texto, /<b>Geral<\/b>/, "a Diretoria tambem conversa");

    const doDesign = await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id]);
    assert.equal((await ana.get(`/chat/${doDesign.id}/`)).status, 200);
    assert.equal((await admin.get(`/chat/${doDesign.id}/`)).status, 404);
    assert.equal((await caio.get(`/chat/${doDesign.id}/`)).status, 404);
    assert.equal((await caio.post(`/chat/${doDesign.id}/enviar/`, { texto: "oi" }, fundo)).status, 404);
  });

  test("conversa de equipe com histórico abre página e blocos, sem mencionar pessoas de fora", async () => {
    await ana.get("/chat/");
    const conversa = await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id]);
    await ana.get(`/chat/${conversa.id}/`);
    assert.equal((await ana.post(`/chat/${conversa.id}/enviar/`, { texto: "Bom dia, @Ana Lima! @Caio Reis é de outra equipe." }, fundo)).status, 204);
    for (const quem of [ana]) {
      for (const sufixo of ["", "?parcial=mensagens", "?parcial=lista"]) {
        const r = await quem.get(`/chat/${conversa.id}/${sufixo}`);
        assert.equal(r.status, 200, `conversa preenchida ${sufixo || "página inteira"}`);
        if (sufixo !== "?parcial=lista") {
          assert.match(r.texto, /Bom dia, <mark class="mencao">@Ana Lima<\/mark>/);
          assert.doesNotMatch(r.texto, /<mark class="mencao">@Caio Reis<\/mark>/);
        }
      }
    }
    assert.equal((await caio.get(`/chat/${conversa.id}/`)).status, 404);
    assert.equal((await caio.get(`/chat/${conversa.id}/?parcial=mensagens`)).status, 404);
    assert.equal((await admin.get(`/chat/${conversa.id}/?parcial=mensagens`)).status, 404);
    assert.deepEqual((await chat.mencionaveisDaConversa(app.banco, conversa.id)).map((c) => c.id), [contas.ana]);
  });

  test("mandar mensagem: 204 por fetch, aparece para os outros, e o contador de nao lidas sobe e zera ao abrir", async () => {
    await ana.get("/chat/1/");
    assert.equal((await ana.post("/chat/1/enviar/", { texto: "Bom dia, time!\n\nReunião às 10h." }, fundo)).status, 204);
    assert.equal((await ana.post("/chat/1/enviar/", { texto: "   " }, fundo)).status, 422, "vazio nao vai");
    assert.equal((await ana.post("/chat/1/enviar/", { texto: "x".repeat(2001) }, fundo)).status, 422, "grande demais nao vai");

    // Caio ja abriu a geral antes da mensagem: ela conta como nova ate ele abrir de novo.
    const contaDoCaio = { id: contas.caio, grupos: ["Marketing"], responsavel: { id: (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Caio Reis'")).id } };
    const geral = (await chat.conversasDaConta(app.banco, contaDoCaio)).find((c) => c.tipo === "geral");
    assert.equal(geral.nao_lidas, 1);
    assert.equal(geral.ultima.texto, "Bom dia, time! Reunião às 10h.");
    const aberta = (await caio.get("/chat/1/")).texto;
    assert.match(aberta, /<p>Bom dia, time!<\/p>/);
    assert.match(aberta, /Ana Lima/);
    assert.equal((await chat.conversasDaConta(app.banco, contaDoCaio)).find((c) => c.tipo === "geral").nao_lidas, 0, "abriu: zerou");
    // O bloco da lista pedido pelo tempo real nao conta como leitura.
    await ana.post("/chat/1/enviar/", { texto: "Mais uma" }, fundo);
    assert.match((await caio.get("/chat/1/?parcial=lista")).texto, /<b>Geral<\/b>/);
    assert.equal((await chat.conversasDaConta(app.banco, contaDoCaio)).find((c) => c.tipo === "geral").nao_lidas, 1);

    // Sem JavaScript: o POST comum volta para a conversa.
    const r = await caio.post("/chat/1/enviar/", { texto: "Bom dia!" });
    assert.equal(r.status, 302);
    assert.equal(r.local, "/chat/1/");
    const deAna = (await ana.get("/chat/1/")).texto;
    assert.match(deAna, /class="msg minha/, "a minha fica do meu lado");
    assert.match(deAna, /Bom dia!/);
  });

  test("conversa a dois: abre uma vez, os dois entram, mais ninguem; a lista mostra o nome do outro", async () => {
    await ana.get("/chat/1/");
    const r = await ana.post(`/chat/com/${contas.caio}/`);
    assert.equal(r.status, 302);
    const id = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
    const denovo = await ana.post(`/chat/com/${contas.caio}/`);
    assert.equal(denovo.local, r.local, "a mesma conversa");
    assert.equal((await ana.post(`/chat/com/${contas.ana}/`)).status, 404, "nao conversa consigo mesma");
    assert.equal((await ana.post("/chat/com/999999/")).status, 404);

    assert.match((await ana.get(`/chat/${id}/`)).texto, /com Caio Reis/);
    assert.match((await caio.get(`/chat/${id}/`)).texto, /com Ana Lima/);
    assert.equal((await admin.get(`/chat/${id}/`)).status, 404, "nem quem administra le a conversa dos outros");
    assert.equal((await admin.post(`/chat/${id}/enviar/`, { texto: "oi" }, fundo)).status, 404);
    await ana.post(`/chat/${id}/enviar/`, { texto: "Oi Caio" }, fundo);
    assert.match(html((await caio.get("/chat/1/?lista=pessoas&parcial=lista")).texto), /<b>Ana Lima<\/b> <small>Oi Caio</);
  });

  test("'fulano esta digitando': um evento proprio, so para quem esta na conversa, e nunca para quem digita", async () => {
    const doDesign = await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id]);
    await app.criarConta("bia", "Marketing", { pessoa: "Bia Costa" });
    const pessoaBia = await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Bia Costa'");
    await app.banco.inserir("core_equipemembro", { equipe_id: design.id, pessoa_id: pessoaBia.id });
    const bia = app.navegador();
    await bia.entrar("bia");
    const colega = await abrirEventos(bia.base, bia.cookies, `assuntos=conversa:${doDesign.id}`);
    const quemDigita = await abrirEventos(ana.base, ana.cookies, `assuntos=conversa:${doDesign.id}`);
    const intruso = await abrirEventos(caio.base, caio.cookies, `assuntos=conversa:${doDesign.id}`);
    await ana.get(`/chat/${doDesign.id}/`);
    assert.equal((await ana.post(`/chat/${doDesign.id}/digitando/`, {}, fundo)).status, 204);
    assert.equal((await caio.post(`/chat/${doDesign.id}/digitando/`, {}, fundo)).status, 404, "quem nao entra nem sinaliza");
    assert.ok(await colega.esperar((ev) => ev.some((e) => e.evento === "digitando" && e.dados.nome === "Ana Lima" && e.dados.assunto === `conversa:${doDesign.id}`), 3000));
    await new Promise((ok) => setTimeout(ok, 150));
    assert.ok(!quemDigita.eventos.some((e) => e.evento === "digitando"), "quem digita nao recebe o proprio sinal");
    assert.ok(!intruso.eventos.some((e) => e.evento === "digitando"), "quem nao entra na conversa nao recebe");
    assert.ok(!colega.eventos.some((e) => e.evento === "mudou"), "nao recarrega bloco nenhum");
    await colega.fechar();
    await quemDigita.fechar();
    await intruso.fechar();
  });

  test("o canal de tempo real: so quem entra na conversa a acompanha", async () => {
    const doDesign = await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id]);
    assert.equal(await chat.podeAcompanhar(app.banco, { id: contas.caio, grupos: ["Marketing"], responsavel: { id: (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Caio Reis'")).id } }, `conversa:${doDesign.id}`), false);

    const intruso = await abrirEventos(caio.base, caio.cookies, `assuntos=conversa:${doDesign.id},chat,chat:${contas.caio}`);
    const membro = await abrirEventos(ana.base, ana.cookies, `assuntos=conversa:${doDesign.id},chat:${contas.ana}`);
    await ana.get(`/chat/${doDesign.id}/`);
    await ana.post(`/chat/${doDesign.id}/enviar/`, { texto: "Só pro Design" }, fundo);
    assert.ok(await membro.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === `conversa:${doDesign.id}`), 3000));
    const novidade = membro.eventos.find((e) => e.dados?.novidade)?.dados.novidade;
    assert.match(novidade.texto, /Ana Lima: Só pro Design/);
    assert.ok(await membro.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === `chat:${contas.ana}`), 3000), "a lista atualiza pelo canal pessoal");
    await new Promise((ok) => setTimeout(ok, 150));
    assert.ok(!intruso.eventos.some((e) => e.evento === "mudou"), "atividade privada nao publica sequer horario no canal global ou de outra conta");
    assert.ok(!intruso.eventos.some((e) => e.dados?.assunto === `conversa:${doDesign.id}`), "mas a conversa nao chega");
    await intruso.fechar();
    await membro.fechar();
  });

  // Como no WhatsApp (18/12/2026): responder citando, sem reação no duplo clique.
  test("responder cita a mensagem da mesma conversa; a apagada vira 'Mensagem apagada'", async () => {
    await ana.post("/chat/1/enviar/", { texto: "Pergunta original sobre o relatório" }, fundo);
    const original = await app.banco.um("SELECT id FROM core_mensagem WHERE texto = ?", ["Pergunta original sobre o relatório"]);
    assert.equal((await caio.post("/chat/1/enviar/", { texto: "Resposta citando", responde_a: String(original.id) }, fundo)).status, 204);
    const resposta = await app.banco.um("SELECT id, responde_a FROM core_mensagem WHERE texto = ?", ["Resposta citando"]);
    assert.equal(Number(resposta.responde_a), original.id);
    const tela = html((await ana.get("/chat/1/")).texto);
    assert.match(tela, new RegExp('id="msg-' + original.id + '"'));
    assert.match(tela, new RegExp('<a class="msg-citacao minha" href="#msg-' + original.id + '" data-ir-para="' + original.id + '"><b>Você</b><span>Pergunta original sobre o relatório</span></a>'));
    assert.match(html((await caio.get("/chat/1/")).texto), /<a class="msg-citacao" href="#msg-\d+" data-ir-para="\d+"><b>Ana Lima<\/b>/);
    assert.match(tela, /data-msg-menu/, "o ⌄ do balão");
    assert.match(tela, /data-responder="\d+"/);
    // Só se cita mensagem desta conversa; id inválido não grava nada.
    const { conversa: direta } = await chat.criarGravacoesDoChat({ banco: app.banco, hub: { publicar() {}, publicarVarios() {} } }).abrirDireta({ id: contas.ana }, contas.caio).then((c) => ({ conversa: c }));
    const idDireta = direta?.id ?? direta;
    await ana.post(`/chat/${idDireta}/enviar/`, { texto: "Segredo da direta" }, fundo);
    const daDireta = await app.banco.um("SELECT id FROM core_mensagem WHERE texto = ?", ["Segredo da direta"]);
    assert.equal((await leitor.post("/chat/1/enviar/", { texto: "Citando outra conversa", responde_a: String(daDireta.id) }, fundo)).status, 422);
    assert.equal((await leitor.post("/chat/1/enviar/", { texto: "Citando lixo", responde_a: "abc" }, fundo)).status, 422);
    assert.ok(!(await app.banco.um("SELECT id FROM core_mensagem WHERE texto IN (?, ?)", ["Citando outra conversa", "Citando lixo"])));
    // A original apagada: a resposta continua, com a citação no lugar.
    const apagar = await ana.post(`/chat/mensagens/${original.id}/apagar/`, {}, fundo);
    assert.ok([200, 204].includes(apagar.status), String(apagar.status));
    assert.match(html((await caio.get("/chat/1/")).texto), /<div class="msg-citacao apagada">Mensagem apagada<\/div>/);
  });
});
