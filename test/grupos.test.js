// Os grupos do chat (22/10/2026, etapa 1 — o modelo): membros por pessoa, grupos
// entre equipes com convidados iniciais, avulsos, sair, encerrar
// (a mao ou na data), permissoes e os arquivados.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as chat from "../backend/dominio/chat.js";
import * as equipes from "../backend/dominio/equipes.js";
import * as grupos from "../backend/dominio/grupos.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

let app;
let hoje;
let contas;
let pessoas;
let design;
let video;
let usuarios;

const conta = (nome) => usuarios[nome];

before(async () => {
  app = await subir({ equipeAutomatica: false });
  hoje = hojeNoFuso(app.config.fuso);
  contas = {
    ana: await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" }),
    bia: await app.criarConta("bia", "Marketing", { pessoa: "Bia Costa" }),
    caio: await app.criarConta("caio", "Diretoria", { pessoa: "Caio Reis" }), // so le o resto do painel, mas conversa
    dani: await app.criarConta("dani", "Marketing", { pessoa: "Dani Rocha" }),
    admin: await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" }),
  };
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  pessoas = { ana: await pessoa("Ana Lima"), bia: await pessoa("Bia Costa"), caio: await pessoa("Caio Reis"), dani: await pessoa("Dani Rocha"), admin: await pessoa("Admin Geral") };
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: pessoas.ana, membros: [pessoas.bia] });
  video = await equipes.salvarEquipe(app.banco, { nome: "Vídeo", cor: "verde", descricao: "", lider: pessoas.caio, membros: [] });
  // O "usuario" como o painel o monta (contas.carregarUsuario): id, grupos, responsavel.
  const carregar = async (nome) => ({ id: contas[nome], grupos: [{ ana: "Marketing", bia: "Marketing", caio: "Diretoria", dani: "Marketing", admin: "Administracao" }[nome]], responsavel: { id: pessoas[nome], nome }, nome: (await app.banco.um("SELECT nome FROM core_responsavel WHERE id = ?", [pessoas[nome]])).nome, username: nome, is_superuser: false });
  usuarios = {};
  for (const n of Object.keys(contas)) usuarios[n] = await carregar(n);
});
after(() => app.encerrar());

describe("criar e quem entra", () => {
  test("grupo entre equipes: os membros das equipes entram sozinhos; quem cria entra; avulso tambem", async () => {
    const r = await grupos.criarGrupo(app.banco, conta("ana"), { nome: "Campanha de Natal", equipes: [design.id, video.id], pessoas: [pessoas.dani], hoje });
    assert.ok(r.id, r.erro);
    const membros = await grupos.membrosDoGrupo(app.banco, r.id);
    assert.deepEqual(membros.map((m) => [m.nome, m.via]).sort(), [["Ana Lima", "convite"], ["Bia Costa", "convite"], ["Caio Reis", "convite"], ["Dani Rocha", "convite"]]);
    assert.deepEqual(membros.find((m) => m.nome === "Bia Costa").equipes.map((e) => e.nome), ["Design"]);
    assert.deepEqual((await grupos.equipesDoGrupo(app.banco, r.id)).map((e) => e.nome), ["Design", "Vídeo"]);
    const c = await app.banco.um("SELECT * FROM core_conversa WHERE id = ?", [r.id]);
    assert.equal(c.tipo, "grupo");
    assert.equal(c.criado_por_id, contas.ana);
    assert.ok(c.criada_em);
    assert.equal(c.encerrada_em, null);
  });

  test("alterar uma equipe nao concede nem retira acesso ao grupo; entradas e saidas sao explicitas", async () => {
    const g = (await app.banco.um("SELECT id FROM core_conversa WHERE nome = 'Campanha de Natal'")).id;
    // Dani (avulsa) e a Bia (pelo Design) saem; a Bia nao volta nem estando no Design.
    await grupos.removerPessoa(app.banco, g, pessoas.dani);
    await grupos.removerPessoa(app.banco, g, pessoas.bia);
    let nomes = (await grupos.membrosDoGrupo(app.banco, g)).map((m) => m.nome);
    assert.deepEqual(nomes, ["Ana Lima", "Caio Reis"]);
    // O Video ganha o Edu: a equipe nao concede acesso ao grupo privado existente.
    await app.criarConta("edu", "Marketing", { pessoa: "Edu Pires" });
    const edu = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Edu Pires'")).id;
    await equipes.salvarEquipe(app.banco, { nome: "Vídeo", cor: "verde", descricao: "", lider: pessoas.caio, membros: [edu] }, await equipes.equipePorId(app.banco, video.id));
    nomes = (await grupos.membrosDoGrupo(app.banco, g)).map((m) => m.nome);
    assert.deepEqual(nomes, ["Ana Lima", "Caio Reis"]);
    assert.equal(await chat.acessoAConversa(app.banco, { id: (await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [edu])).usuario_id, responsavel: { id: edu } }, g, hoje), null);
    // Quem criou convida o Edu explicitamente; sair da equipe nao remove esse convite.
    assert.equal(await grupos.adicionarPessoas(app.banco, g, [edu]), 1);
    await equipes.salvarEquipe(app.banco, { nome: "Vídeo", cor: "verde", descricao: "", lider: pessoas.caio, membros: [] }, await equipes.equipePorId(app.banco, video.id));
    nomes = (await grupos.membrosDoGrupo(app.banco, g)).map((m) => m.nome);
    assert.deepEqual(nomes, ["Ana Lima", "Caio Reis", "Edu Pires"]);
    await grupos.removerPessoa(app.banco, g, edu);
    // Adicionar de novo quem tinha saido: volta.
    assert.equal(await grupos.adicionarPessoas(app.banco, g, [pessoas.bia, pessoas.bia, 999999]), 1);
    assert.ok((await grupos.membrosDoGrupo(app.banco, g)).some((m) => m.nome === "Bia Costa"));
  });

  test("regras: nome obrigatorio, grupo entre equipes so por quem esta numa delas (quem administra pode), data de encerrar valida", async () => {
    assert.match((await grupos.criarGrupo(app.banco, conta("ana"), { nome: "  ", pessoas: [pessoas.bia], hoje })).erro, /nome/);
    assert.match((await grupos.criarGrupo(app.banco, conta("dani"), { nome: "Intruso", equipes: [design.id], hoje })).erro, /só por quem está numa delas/);
    assert.ok((await grupos.criarGrupo(app.banco, conta("admin"), { nome: "Da administração", equipes: [design.id], hoje })).id);
    assert.match((await grupos.criarGrupo(app.banco, conta("ana"), { nome: "X", pessoas: [pessoas.bia], encerra_em: "lixo", hoje })).erro, /data válida/);
    assert.match((await grupos.criarGrupo(app.banco, conta("ana"), { nome: "X", pessoas: [pessoas.bia], encerra_em: somarDias(hoje, -1), hoje })).erro, /já passou/);
    assert.match((await grupos.criarGrupo(app.banco, conta("ana"), { nome: "X", pessoas: [999999], hoje })).erro, /não existe/);
    // A Diretoria (so leitura) cria e conversa: chat nao e edicao de trabalho.
    assert.ok((await grupos.criarGrupo(app.banco, conta("caio"), { nome: "Do Caio", pessoas: [pessoas.ana], hoje })).id);
  });
});

describe("acesso, lista, mensagens e sino", () => {
  test("so membro entra, inclusive administradores; o grupo aparece na lista e a mensagem atualiza a contagem", async () => {
    const g = (await app.banco.um("SELECT id FROM core_conversa WHERE nome = 'Campanha de Natal'")).id;
    assert.ok(await chat.acessoAConversa(app.banco, conta("ana"), g, hoje));
    assert.ok(await chat.acessoAConversa(app.banco, conta("caio"), g, hoje), "pelo Video");
    assert.equal(await chat.acessoAConversa(app.banco, conta("admin"), g, hoje), null, "administracao nao concede acesso");
    assert.equal(await chat.acessoAConversa(app.banco, conta("dani"), g, hoje), null, "a Dani saiu");
    assert.ok((await chat.conversasDaConta(app.banco, conta("bia"), { hoje })).some((c) => c.id === g && c.tipo === "grupo"));
    assert.ok(!(await chat.conversasDaConta(app.banco, conta("dani"), { hoje })).some((c) => c.id === g));

    const gravar = chat.criarGravacoesDoChat({ banco: app.banco, hub: app.hub });
    const conversa = await chat.acessoAConversa(app.banco, conta("ana"), g, hoje);
    assert.ok(await gravar.enviar(conta("ana"), conversa, "Bora fechar a campanha"));
    const sinoDoCaio = await app.banco.consultar("SELECT texto FROM core_notificacao WHERE usuario_id = ?", [contas.caio]);
    assert.equal(sinoDoCaio.length, 0, "mensagens ficam no chat, sem notificar individualmente");
    assert.equal((await chat.conversasDaConta(app.banco, conta("caio"), { hoje })).find((c) => c.id === g).nao_lidas, 1);
    assert.equal((await app.banco.consultar("SELECT id FROM core_notificacao WHERE usuario_id = ?", [contas.dani])).length, 0, "quem nao esta no grupo nao e avisado");
    assert.deepEqual((await chat.mencionaveisDaConversa(app.banco, g)).map((c) => c.nome).sort(), ["Ana Lima", "Bia Costa", "Caio Reis"]);
  });

  test("encerrar: some da lista, abre em Arquivados, ninguem escreve; o temporario encerra sozinho na data", async () => {
    const g = (await app.banco.um("SELECT id FROM core_conversa WHERE nome = 'Campanha de Natal'")).id;
    assert.equal(grupos.podeGerir(conta("bia"), await app.banco.um("SELECT * FROM core_conversa WHERE id = ?", [g])), false, "membro comum nao gerencia");
    assert.equal(grupos.podeGerir(conta("ana"), await app.banco.um("SELECT * FROM core_conversa WHERE id = ?", [g])), true, "quem criou");
    assert.equal(grupos.podeGerir(conta("admin"), await app.banco.um("SELECT * FROM core_conversa WHERE id = ?", [g])), false, "administracao nao gerencia grupo alheio");
    assert.ok(await grupos.renomear(app.banco, g, "Natal 2026"));
    assert.equal(await grupos.renomear(app.banco, g, ""), false);
    await grupos.encerrar(app.banco, g);

    assert.ok(!(await chat.conversasDaConta(app.banco, conta("ana"), { hoje })).some((c) => c.id === g), "sumiu da lista");
    const arquivados = await chat.conversasDaConta(app.banco, conta("ana"), { hoje, arquivados: true });
    assert.deepEqual(arquivados.map((c) => c.nome), ["Natal 2026"]);
    const conversa = await chat.acessoAConversa(app.banco, conta("ana"), g, hoje);
    assert.equal(conversa.encerrado, true, "ainda abre, para ler");
    const gravar = chat.criarGravacoesDoChat({ banco: app.banco, hub: app.hub });
    assert.equal(await gravar.enviar(conta("ana"), conversa, "ainda dá?"), null, "ninguem escreve no encerrado");

    const temp = await grupos.criarGrupo(app.banco, conta("ana"), { nome: "Só hoje", pessoas: [pessoas.bia], encerra_em: hoje, hoje });
    assert.ok(temp.id);
    assert.equal(grupos.estaEncerrado(await app.banco.um("SELECT * FROM core_conversa WHERE id = ?", [temp.id]), hoje), false, "vale ate o fim do dia");
    assert.equal(grupos.estaEncerrado(await app.banco.um("SELECT * FROM core_conversa WHERE id = ?", [temp.id]), somarDias(hoje, 1)), true, "amanha ja encerrou");
    assert.ok(!(await chat.conversasDaConta(app.banco, conta("bia"), { hoje: somarDias(hoje, 1) })).some((c) => c.id === temp.id));
    assert.ok((await chat.conversasDaConta(app.banco, conta("bia"), { hoje: somarDias(hoje, 1), arquivados: true })).some((c) => c.id === temp.id));
  });
});
