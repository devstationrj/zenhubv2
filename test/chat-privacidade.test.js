import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { newDb } from "pg-mem";

import { MIGRACOES, migrar } from "../backend/banco/migracoes.js";
import { BancoPostgres } from "../backend/banco/postgres.js";
import { BancoSqlite } from "../backend/banco/sqlite.js";
import * as chat from "../backend/dominio/chat.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import { carregarUsuario, criarUsuario } from "../backend/dominio/contas.js";
import * as grupos from "../backend/dominio/grupos.js";
import * as repo from "../backend/dominio/repositorio.js";
import { abrirEventos, SENHA, subir } from "./apoio-web.js";

let app, gravar, direta, equipe, grupo, mensagem;
const usuarios = {}, navegadores = {};
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await liberarAba(app.banco, "chat", true);
  for (const [nome, nivel, superusuario] of [["ana", "Marketing", false], ["bia", "Marketing", false], ["admin", "Administracao", false], ["socorro", "Administracao", true]]) {
    const id = await app.criarConta(nome, nivel, { pessoa: nome, superusuario });
    usuarios[nome] = await carregarUsuario(app.banco, id);
    navegadores[nome] = app.navegador();
    await navegadores[nome].entrar(nome);
  }
  const equipeId = await app.equipeDeTeste("Equipe particular", ["ana", "bia"]);
  gravar = chat.criarGravacoesDoChat({ banco: app.banco, hub: app.hub });
  await chat.conversasDaConta(app.banco, usuarios.ana);
  equipe = await app.banco.um("SELECT * FROM core_conversa WHERE equipe_id = ?", [equipeId]);
  direta = await gravar.abrirDireta(usuarios.ana, usuarios.bia.id);
  grupo = (await grupos.criarGrupo(app.banco, usuarios.ana, { nome: "Grupo particular", pessoas: [usuarios.bia.responsavel.id] })).id;
  mensagem = await gravar.enviar(usuarios.ana, { id: direta }, "Mensagem particular");
  await gravar.enviar(usuarios.ana, equipe, "Texto particular da equipe");
  await gravar.enviar(usuarios.ana, { id: grupo }, "Texto particular do grupo");
});
after(() => app.encerrar());

test("administracao e superusuario nao leem nem alteram conversas alheias por IDs conhecidos", async () => {
  for (const nome of ["admin", "socorro"]) {
    const navegador = navegadores[nome], usuario = usuarios[nome];
    const lista = await chat.conversasDaConta(app.banco, usuario);
    assert.ok(lista.every((c) => ![direta, equipe.id, grupo].includes(c.id)));
    for (const id of [direta, equipe.id, grupo]) {
      assert.equal(await chat.acessoAConversa(app.banco, usuario, id), null);
      assert.deepEqual(await chat.mensagens(app.banco, id, usuario), []);
      assert.equal(await chat.podeAcompanhar(app.banco, usuario, `conversa:${id}`), false);
      for (const sufixo of ["", "?parcial=mensagens", "?parcial=lista", "membros/"]) {
        assert.equal((await navegador.get(`/chat/${id}/${sufixo}`)).status, 404);
      }
      for (const [sufixo, dados] of [["enviar/", { texto: "intrusao" }], ["fixar/", {}], ["arquivar/", {}], ["apagar/", {}], ["digitando/", {}], ["sair/", {}], ["membros/adicionar/", { pessoas: usuario.responsavel.id }]]) {
        assert.equal((await navegador.post(`/chat/${id}/${sufixo}`, dados, fundo)).status, 404);
      }
      assert.equal((await navegador.get(`/chat/contatos/?conversa=${id}`)).status, 404);
    }
    assert.equal((await navegador.post(`/chat/mensagens/${mensagem}/reagir/`, { emoji: "❤️" }, fundo)).status, 404);
    assert.equal((await navegador.post(`/chat/mensagens/${mensagem}/apagar/`, {}, fundo)).status, 404);
  }
});

test("gravar marcas com ID forjado nao inscreve administrador em conversa direta nem permite enviar ou reagir", async () => {
  for (const usuario of [usuarios.admin, usuarios.socorro]) {
    assert.equal(await gravar.marcarLida(usuario, direta), false);
    assert.equal(await gravar.fixar(usuario, direta), false);
    assert.equal(await gravar.arquivar(usuario, direta), false);
    assert.equal(await gravar.apagarParaMim(usuario, direta), false);
    assert.equal(await gravar.enviar(usuario, { id: direta, tipo: "geral" }, "intrusao"), null);
    assert.equal(await gravar.reagir(usuario, mensagem, "❤️"), false);
    assert.equal(await gravar.apagar(usuario, mensagem), null);
    assert.equal(await app.banco.um("SELECT id FROM core_conversamembro WHERE conversa_id = ? AND usuario_id = ?", [direta, usuario.id]), undefined);
  }
  assert.equal((await chat.mensagens(app.banco, direta, usuarios.bia))[0].texto, "Mensagem particular");
});

test("remover membro revoga leitura e envio mesmo com objeto de conversa anterior", async () => {
  const conversaAnterior = await chat.acessoAConversa(app.banco, usuarios.bia, grupo);
  assert.ok(conversaAnterior);
  await grupos.removerPessoa(app.banco, grupo, usuarios.bia.responsavel.id);
  assert.equal(await chat.acessoAConversa(app.banco, usuarios.bia, grupo), null);
  assert.deepEqual(await chat.mensagens(app.banco, grupo, usuarios.bia), []);
  assert.equal(await gravar.enviar(usuarios.bia, conversaAnterior, "objeto antigo"), null);
});

test("referencias no chat respeitam acesso atual e nao expõem nomes de escopos privados", async () => {
  const quadro = await repo.inserir(app.banco, "quadro", { nome: "Nome privado do quadro", dono: usuarios.ana.id });
  const lista = await repo.inserir(app.banco, "lista", { nome: "Nome privado da lista", quadro, posicao: 0 });
  const cartao = await repo.inserir(app.banco, "cartao", { titulo: "Titulo privado do cartao", tipo: "demanda", lista, prioridade: "media", posicao: 0, criado_por: usuarios.ana.id });
  for (const [tipo, ref_id] of [["cartao", cartao], ["quadro", quadro], ["lista", lista]]) {
    assert.ok(await gravar.enviar(usuarios.ana, { id: 1 }, "", { tipo, ref_id }));
  }
  for (const usuario of [usuarios.bia, usuarios.admin, usuarios.socorro]) {
    const mensagens = await chat.mensagens(app.banco, 1, usuario);
    assert.ok(mensagens.every((m) => m.ref === null));
    assert.equal(await gravar.enviar(usuario, { id: 1 }, "", { tipo: "cartao", ref_id: cartao }), null, "nao compartilha cartao privado usando o dominio");
  }
  const id = await gravar.enviar(usuarios.ana, { id: direta }, "", { tipo: "cartao", ref_id: cartao });
  const recebida = (await chat.mensagens(app.banco, direta, usuarios.bia)).find((m) => m.id === id);
  assert.equal(recebida.ref.titulo, "Titulo privado do cartao");
  assert.equal(recebida.ref.quadro, "");
  assert.equal(recebida.ref.lista, "");
  const antes = await gravar.apagar(usuarios.ana, id);
  assert.equal(antes, "");
  assert.ok((await chat.mensagens(app.banco, 1, usuarios.bia)).every((m) => m.ref === null));
});

test("eventos de conversa privada e preferencias pessoais nao vazam no canal global", async () => {
  const ana = await abrirEventos(app.base, navegadores.ana.cookies, `assuntos=chat,chat:${usuarios.ana.id}`);
  const bia = await abrirEventos(app.base, navegadores.bia.cookies, `assuntos=chat,chat:${usuarios.bia.id}`);
  const admin = await abrirEventos(app.base, navegadores.admin.cookies, `assuntos=chat,chat:${usuarios.admin.id}`);
  try {
    await gravar.enviar(usuarios.ana, { id: direta }, "somente participantes");
    assert.ok(await bia.esperar((eventos) => eventos.some((e) => e.dados?.assunto === `chat:${usuarios.bia.id}`)));
    assert.ok(await ana.esperar((eventos) => eventos.some((e) => e.dados?.assunto === `chat:${usuarios.ana.id}`)));
    await new Promise((ok) => setTimeout(ok, 150));
    assert.equal(admin.eventos.filter((e) => e.evento === "mudou").length, 0);
    ana.eventos.length = 0;
    bia.eventos.length = 0;
    await gravar.fixar(usuarios.bia, direta);
    assert.ok(await bia.esperar((eventos) => eventos.some((e) => e.dados?.assunto === `chat:${usuarios.bia.id}`)));
    await new Promise((ok) => setTimeout(ok, 150));
    assert.equal(ana.eventos.filter((e) => e.evento === "mudou").length, 0, "fixar e pessoal, mesmo para o outro participante");
    assert.equal(admin.eventos.filter((e) => e.evento === "mudou").length, 0);
  } finally {
    await ana.fechar();
    await bia.fechar();
    await admin.fechar();
  }
});

test("admin e superusuario que se incluem na equipe pela Administracao continuam fora do grupo privado antigo", async () => {
  const reservado = (await grupos.criarGrupo(app.banco, usuarios.ana, { nome: "Grupo inicial da equipe", equipes: [equipe.equipe_id] })).id;
  assert.ok(reservado);
  assert.ok(await gravar.enviar(usuarios.ana, { id: reservado }, "historico privado do grupo"));
  for (const nome of ["admin", "socorro"]) {
    const navegador = navegadores[nome];
    const rota = `/administracao/equipes/${equipe.equipe_id}/editar/`;
    assert.equal((await navegador.get(rota)).status, 200);
    const existentes = await app.banco.consultar("SELECT pessoa_id FROM core_equipemembro WHERE equipe_id = ?", [equipe.equipe_id]);
    const resposta = await navegador.post(rota, { nome: "Equipe particular", cor: "azul", sem_lider: "on", descricao: "", membros: [...existentes.map((p) => String(p.pessoa_id)), String(usuarios[nome].responsavel.id)] });
    assert.equal(resposta.status, 302, resposta.texto);
    assert.ok(await app.banco.um("SELECT id FROM core_equipemembro WHERE equipe_id = ? AND pessoa_id = ?", [equipe.equipe_id, usuarios[nome].responsavel.id]), "a tentativa inclui a propria pessoa na equipe");
    assert.equal((await navegador.get(`/chat/${equipe.id}/`)).status, 200, "canal corporativo da equipe continua compartilhado");
    assert.equal((await navegador.get(`/chat/${reservado}/`)).status, 404, "grupo privado conserva seus convites iniciais");
    assert.equal((await navegador.post(`/chat/${reservado}/membros/adicionar/`, { pessoas: usuarios[nome].responsavel.id }, fundo)).status, 404);
    assert.equal((await navegador.post(`/chat/${reservado}/enviar/`, { texto: "intrusao" }, fundo)).status, 404);
    assert.equal(await chat.podeAcompanhar(app.banco, usuarios[nome], `conversa:${reservado}`), false);
  }
  assert.ok(await chat.acessoAConversa(app.banco, usuarios.bia, reservado));
  await grupos.adicionarPessoas(app.banco, reservado, [usuarios.admin.responsavel.id]);
  assert.equal((await navegadores.admin.get(`/chat/${reservado}/`)).status, 200, "convite explicito do criador continua funcionando");
});

test("migracao 0041 preserva membros legados, saidas e idempotencia sem admitir futuros membros de equipe", async () => {
  // pg-mem recusa AST de CREATE TABLE IF NOT EXISTS em tabela já criada. O runner
  // reaplica essa checagem ao testar idempotência; todas as consultas ainda são executadas.
  const banco = process.env.TESTE_BANCO === "pg" ? new BancoPostgres(new (newDb({ noAstCoverageCheck: true }).adapters.createPg().Pool)()) : new BancoSqlite(":memory:");
  try {
    const agora = "2026-10-01 10:00:00.000000";
    await banco.executarDdl([`CREATE TABLE migracoes_node (id varchar(100) PRIMARY KEY, aplicada_em ${banco.dialeto === "sqlite" ? "datetime" : "TIMESTAMP"} NOT NULL)`]);
    for (const m of MIGRACOES.filter((m) => m.id < "0041")) {
      await banco.transacao((tx) => m.aplicar(tx));
      await banco.inserir("migracoes_node", { id: m.id, aplicada_em: agora }, { retorno: null });
    }
    const anaId = await criarUsuario(banco, { username: "ana-legado", senhaHash: "hash-teste", grupo: "Marketing" });
    const biaId = await criarUsuario(banco, { username: "bia-legado", senhaHash: "hash-teste", grupo: "Marketing" });
    const ana = await repo.inserir(banco, "responsavel", { nome: "Ana legado", area: "", ativo: true, usuario: anaId });
    const bia = await repo.inserir(banco, "responsavel", { nome: "Bia legado", area: "", ativo: true, usuario: biaId });
    const semConta = await repo.inserir(banco, "responsavel", { nome: "Sem conta legado", area: "", ativo: true });
    const setor = await banco.inserir("core_equipe", { nome: "Equipe legado", cor: "azul", descricao: "", atualizado_em: agora });
    for (const pessoa of [ana, bia, semConta]) await banco.inserir("core_equipemembro", { equipe_id: setor, pessoa_id: pessoa });
    const antiga = await banco.inserir("core_conversa", { tipo: "grupo", nome: "Grupo legado", equipe_id: null, criado_por_id: anaId, criada_em: agora, atualizado_em: agora });
    await banco.inserir("core_conversaequipe", { conversa_id: antiga, equipe_id: setor });
    const saiu = { conversa_id: antiga, pessoa_id: bia, entrou_em: agora, saiu_em: "2026-10-03 10:00:00.000000" };
    await banco.inserir("core_conversapessoa", saiu);
    await banco.inserir("core_conversapessoa", { ...saiu, saiu_em: null });
    await banco.inserir("core_conversapessoa", { conversa_id: antiga, pessoa_id: semConta, entrou_em: agora, saiu_em: null });
    const esperadas = MIGRACOES.filter(m => m.id >= "0041").map(m => m.id);
    assert.equal(esperadas[0], "0041_grupos_com_participacao_explicita");
    assert.deepEqual(await migrar(banco), esperadas);
    const antes = await banco.consultar("SELECT * FROM core_conversapessoa WHERE conversa_id = ? ORDER BY id", [antiga]);
    assert.ok(antes.some((p) => p.pessoa_id === ana && p.usuario_id === anaId && !p.saiu_em));
    assert.equal(antes.find((p) => p.pessoa_id === semConta).usuario_id, null);
    assert.equal(antes.find((p) => p.pessoa_id === bia).saiu_em, saiu.saiu_em);
    assert.equal(await chat.acessoAConversa(banco, await carregarUsuario(banco, biaId), antiga), null, "saida anterior continua respeitada mesmo com duplicata legada");
    assert.deepEqual(await migrar(banco), []);
    assert.deepEqual(await banco.consultar("SELECT * FROM core_conversapessoa WHERE conversa_id = ? ORDER BY id", [antiga]), antes, "rodar migrar de novo nao duplica nem altera convites");
    const novaId = await criarUsuario(banco, { username: "nova-conta", senhaHash: "hash-teste", grupo: "Marketing" });
    await banco.executar("UPDATE core_responsavel SET usuario_id = ? WHERE id = ?", [novaId, semConta]);
    const nova = await carregarUsuario(banco, novaId);
    assert.equal(await chat.acessoAConversa(banco, nova, antiga), null, "convite legado sem conta nao passa para uma nova chave primaria");
    assert.equal(await grupos.adicionarPessoas(banco, antiga, [semConta]), 1);
    assert.ok(await chat.acessoAConversa(banco, nova, antiga), "reconvite explicito vincula a nova conta");
  } finally { await banco.fechar(); }
});

test("criar conta em pessoa antes sem acesso nao herda grupos da equipe nem convites pessoais legados", async () => {
  const semConta = await repo.inserir(app.banco, "responsavel", { nome: "Pessoa sem acesso ao chat", area: "", ativo: true });
  await app.banco.inserir("core_equipemembro", { equipe_id: equipe.equipe_id, pessoa_id: semConta });
  const reservado = (await grupos.criarGrupo(app.banco, usuarios.ana, { nome: "Grupo sem convites futuros", equipes: [equipe.equipe_id] })).id;
  assert.ok(reservado);
  assert.equal(await app.banco.um("SELECT id FROM core_conversapessoa WHERE conversa_id = ? AND pessoa_id = ?", [reservado, semConta]), undefined, "nao convida pessoa sem conta atual");
  assert.equal(await grupos.adicionarPessoas(app.banco, reservado, [semConta]), 0);
  assert.match((await grupos.criarGrupo(app.banco, usuarios.ana, { nome: "Convite sem conta", pessoas: [semConta] })).erro, /não tem uma conta ativa/);
  await app.banco.inserir("core_conversapessoa", { conversa_id: reservado, pessoa_id: semConta, usuario_id: null, entrou_em: "2026-10-01 10:00:00.000000", saiu_em: null });
  const rota = `/administracao/${semConta}/editar/`;
  await navegadores.admin.get(rota);
  const criada = await navegadores.admin.post(rota, { nome: "Pessoa sem acesso ao chat", area: "", ativo: "on", usuario: "nova-conta-vinculada", email: "", senha: SENHA, nivel: "Marketing" });
  assert.equal(criada.status, 302, criada.texto);
  const novoUsuario = await app.banco.um("SELECT id FROM auth_user WHERE username = 'nova-conta-vinculada'");
  const nova = app.navegador();
  await nova.entrar("nova-conta-vinculada");
  await nova.get("/contas/senha/");
  const trocada = await nova.post("/contas/senha/", { atual: SENHA, nova: "Escolhida-Por-Mim-2026!", repetir: "Escolhida-Por-Mim-2026!" });
  assert.equal(trocada.status, 303, trocada.texto);
  assert.equal((await nova.get(`/chat/${reservado}/`)).status, 404);
  assert.equal(await chat.acessoAConversa(app.banco, await carregarUsuario(app.banco, novoUsuario.id), reservado), null);
  await grupos.adicionarPessoas(app.banco, reservado, [semConta]);
  assert.equal((await nova.get(`/chat/${reservado}/`)).status, 200, "so convite explicito apos existir conta concede acesso");
});
