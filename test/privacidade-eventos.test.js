import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { after, before, test } from "node:test";

import { carregarUsuario } from "../backend/dominio/contas.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as grupos from "../backend/dominio/grupos.js";
import * as notificacoes from "../backend/dominio/notificacoes.js";
import * as quadros from "../backend/dominio/quadros.js";
import * as repo from "../backend/dominio/repositorio.js";
import { criarPush, gerarChaves } from "../backend/integracoes/push.js";
import { Hub } from "../backend/web/hub.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app, ana, bia, contas, gravar;
const mudou = (assunto) => (eventos) => eventos.some((e) => e.evento === "mudou" && e.dados.assunto === assunto);
const permissoes = (eventos) => eventos.some((e) => e.evento === "permissoes");
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

before(async () => {
  app = await subir();
  await liberarAba(app.banco, "chat", true);
  contas = {};
  for (const login of ["ana", "bia"]) contas[login] = await app.criarConta(login, "Marketing", { pessoa: login.toUpperCase() });
  ana = await carregarUsuario(app.banco, contas.ana);
  bia = await carregarUsuario(app.banco, contas.bia);
  gravar = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
});
after(() => app.encerrar());

async function navegador(login) {
  const n = app.navegador();
  await n.entrar(login);
  return n;
}

async function quadroComCartao() {
  const quadro = await gravar.criarQuadro(ana, "Quadro reservado");
  const lista = await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY id LIMIT 1", [quadro]);
  const cartao = await repo.inserir(app.banco, "cartao", { titulo: "Plano pessoal", tipo: "demanda", lista: lista.id, posicao: 0 });
  await gravar.definirMembro(quadro, contas.bia, true);
  return { quadro, lista: lista.id, cartao };
}

test("retirar acesso do quadro bloqueia frases e sinais mesmo numa assinatura SSE ja aberta", async () => {
  const { quadro, cartao } = await quadroComCartao();
  const n = await navegador("bia");
  const f = await abrirEventos(app.base, n.cookies, `assuntos=quadro:${quadro},cartao:${cartao}`);
  try {
    app.hub.publicar(`quadro:${quadro}`, { novidade: { texto: "Antes da retirada" } });
    assert.ok(await f.esperar(mudou(`quadro:${quadro}`)));
    f.eventos.length = 0;
    await gravar.removerMembro(quadro, contas.bia);
    app.hub.publicar(`quadro:${quadro}`, { novidade: { texto: "Segredo depois da retirada" } });
    app.hub.sinalizar(`cartao:${cartao}`, "digitando", { nome: "Pessoa reservada" });
    assert.ok(await f.esperar(permissoes));
    assert.doesNotMatch(JSON.stringify(f.eventos), /Segredo|Pessoa reservada/);
  } finally { await f.fechar(); }
});

test("sair do grupo corta a assinatura antiga antes da proxima mensagem ou digitacao", async () => {
  const grupo = await grupos.criarGrupo(app.banco, ana, { nome: "Grupo reservado", pessoas: [bia.responsavel.id] });
  const n = await navegador("bia");
  const assunto = `conversa:${grupo.id}`;
  const f = await abrirEventos(app.base, n.cookies, `assuntos=${assunto}`);
  try {
    app.hub.publicar(assunto, { novidade: { texto: "Mensagem permitida" } });
    assert.ok(await f.esperar(mudou(assunto)));
    f.eventos.length = 0;
    await grupos.removerPessoa(app.banco, grupo.id, bia.responsavel.id);
    app.hub.sinalizar(assunto, "digitando", { nome: "Nome apos sair" });
    app.hub.publicar(assunto, { novidade: { texto: "Conversa apos sair" } });
    assert.ok(await f.esperar(permissoes));
    assert.doesNotMatch(JSON.stringify(f.eventos), /Nome apos sair|Conversa apos sair/);
  } finally { await f.fechar(); }
});

test("previa ja enfileirada no canal da conta nao chega depois de retirar o acesso ao grupo", async () => {
  const grupo = await grupos.criarGrupo(app.banco, ana, { nome: "Grupo da previa", pessoas: [bia.responsavel.id] });
  const n = await navegador("bia");
  const assunto = `chat:${contas.bia}`;
  const f = await abrirEventos(app.base, n.cookies, `assuntos=${assunto}`);
  const consultar = app.banco.um;
  let liberar, avisarConsulta;
  const pendente = new Promise((ok) => { liberar = ok; });
  const iniciouConsulta = new Promise((ok) => { avisarConsulta = ok; });
  app.banco.um = async function (sql, parametros) {
    if (sql === "SELECT usuario_id, expira_em FROM sessoes WHERE id_hash = ?") {
      avisarConsulta();
      await pendente;
    }
    return consultar.call(this, sql, parametros);
  };
  try {
    app.hub.publicar(assunto, { novidade: { conversa: grupo.id, texto: "Previa pessoal que estava na fila" } });
    await iniciouConsulta;
    await grupos.removerPessoa(app.banco, grupo.id, bia.responsavel.id);
    liberar();
    assert.ok(await f.esperar(permissoes));
    assert.doesNotMatch(JSON.stringify(f.eventos), /Previa pessoal que estava na fila/);
  } finally {
    liberar();
    app.banco.um = consultar;
    await f.fechar();
  }
});

test("leitor de quadro nao forja presenca de edicao nem recebe nomes de editores", async () => {
  const { quadro, cartao } = await quadroComCartao();
  await gravar.definirMembro(quadro, contas.bia, false);
  const a = await navegador("ana"), b = await navegador("bia");
  const dona = await abrirEventos(app.base, a.cookies, `editando=cartao:${cartao}`);
  const leitura = await abrirEventos(app.base, b.cookies, `editando=cartao:${cartao}`);
  try {
    await esperar(100);
    assert.ok(dona.eventos.some((e) => e.evento === "presenca"));
    assert.ok(!leitura.eventos.some((e) => e.evento === "presenca"));
    assert.ok(dona.eventos.every((e) => e.evento !== "presenca" || !e.dados.outros.includes("BIA")));
  } finally { await dona.fechar(); await leitura.fechar(); }
});

test("Diretoria com quadro proprio pode constar editando pela permissao do quadro", async () => {
  const conta = await app.criarConta("diretora", "Diretoria", { pessoa: "Diretora" });
  const usuario = await carregarUsuario(app.banco, conta);
  const quadro = await gravar.criarQuadro(usuario, "Quadro da diretora");
  const n = await navegador("diretora");
  const f = await abrirEventos(app.base, n.cookies, `editando=quadro:${quadro}`);
  try {
    assert.ok(await f.esperar((eventos) => eventos.some((e) => e.evento === "presenca")));
  } finally { await f.fechar(); }
});

test("sessao invalidada no banco nao continua recebendo conteudo pela conexao antiga", async () => {
  const { quadro } = await quadroComCartao();
  const n = await navegador("bia");
  const f = await abrirEventos(app.base, n.cookies, `assuntos=quadro:${quadro}`);
  try {
    await app.banco.executar("DELETE FROM sessoes WHERE usuario_id = ?", [contas.bia]);
    app.hub.publicar(`quadro:${quadro}`, { novidade: { texto: "Sessao revogada" } });
    assert.ok(await f.esperar(permissoes));
    assert.doesNotMatch(JSON.stringify(f.eventos), /Sessao revogada/);
  } finally { await f.fechar(); }
});

test("senha provisoria bloqueia novas assinaturas e a entrega em uma conexao ja aberta", async () => {
  const { quadro } = await quadroComCartao();
  const n = await navegador("bia");
  const f = await abrirEventos(app.base, n.cookies, `assuntos=quadro:${quadro}`);
  try {
    await app.banco.executar("UPDATE auth_user SET senha_provisoria = 1 WHERE id = ?", [contas.bia]);
    app.hub.publicar(`quadro:${quadro}`, { novidade: { texto: "Segredo para conta provisoria" } });
    assert.ok(await f.esperar(permissoes));
    assert.doesNotMatch(JSON.stringify(f.eventos), /Segredo para conta provisoria/);
    const nova = await abrirEventos(app.base, n.cookies, `assuntos=quadro:${quadro}`);
    assert.equal(nova.status, 403);
    await nova.fechar();
  } finally {
    await app.banco.executar("UPDATE auth_user SET senha_provisoria = 0 WHERE id = ?", [contas.bia]);
    await f.fechar();
  }
});

test("falha ao revalidar permissao fecha o canal sem enviar o corpo do evento", async () => {
  const hub = new Hub({ carenciaMs: 0 });
  const req = new EventEmitter(), escrito = [];
  let fechou = false;
  let cabecalhos;
  const res = { writeHead(_status, h) { cabecalhos = h; }, write: (t) => escrito.push(t), end() { fechou = true; req.emit("close"); } };
  hub.abrir({ req, res, usuario: { id: 1, nome: "Ana" }, assuntos: ["conversa:1"], editando: null, autorizar: async () => { throw new Error("Banco indisponivel"); } });
  assert.match(cabecalhos["Cache-Control"], /private, no-store/);
  hub.publicar("conversa:1", { novidade: { texto: "Conteudo pessoal" } });
  await esperar(20);
  assert.equal(fechou, true);
  assert.doesNotMatch(escrito.join(""), /Conteudo pessoal|Banco indisponivel/);
  hub.encerrar();
});

test("consulta de permissao travada nao acumula uma fila ilimitada de mensagens", async () => {
  const hub = new Hub({ carenciaMs: 0 });
  const req = new EventEmitter(), escrito = [];
  let fechou = false;
  const res = { writeHead() {}, write: (t) => escrito.push(t), end() { fechou = true; req.emit("close"); } };
  let liberar;
  const consulta = new Promise((ok) => { liberar = ok; });
  hub.abrir({ req, res, usuario: { id: 1, nome: "Ana" }, assuntos: ["conversa:1"], editando: null, autorizar: () => consulta });
  for (let i = 0; i < 101; i++) hub.publicar("conversa:1", { novidade: { texto: "Mensagem pendente" } });
  assert.equal(fechou, true);
  liberar(true);
  await esperar(20);
  assert.doesNotMatch(escrito.join(""), /Mensagem pendente/);
  assert.equal(hub.total, 0);
  hub.encerrar();
});

test("notificacoes e push de demanda deixam de incluir antigo comentarista sem acesso", async () => {
  const { quadro, cartao } = await quadroComCartao();
  const link = `/demandas/cartoes/${cartao}/`;
  await app.banco.inserir("core_cartaocomentario", { cartao_id: cartao, usuario_id: contas.bia, texto: "Acompanhava", criado_em: "2026-11-01 10:00:00" });
  await notificacoes.notificarDemanda(app.banco, app.hub, { cartaoId: cartao, autor: ana, frase: "comentou um segredo" });
  const velha = await app.banco.um("SELECT id FROM core_notificacao WHERE usuario_id = ? AND link = ?", [contas.bia, link]);
  assert.ok(velha);
  await gravar.removerMembro(quadro, contas.bia);
  assert.ok(!(await notificacoes.listar(app.banco, contas.bia)).some((n) => n.id === velha.id));
  assert.equal(await notificacoes.abrir(app.banco, app.hub, contas.bia, velha.id), null);
  const antes = await notificacoes.naoLidas(app.banco, contas.bia);
  assert.equal(await notificacoes.notificarDemanda(app.banco, app.hub, { cartaoId: cartao, autor: ana, frase: "revelou outro segredo" }), 0);
  assert.equal(await notificacoes.naoLidas(app.banco, contas.bia), antes);
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_notificacao WHERE usuario_id = ? AND link = ?", [contas.bia, link])).n, 1);
});

test("avisos antigos de agenda somem do sino quando a pessoa deixa a equipe", async () => {
  const equipe = await app.equipeDeTeste("Agenda reservada", ["ana", "bia"]);
  const item = await repo.inserir(app.banco, "itemagenda", { titulo: "Reuniao reservada", data: "2026-11-25", visibilidade: "equipe", equipe, responsavel: ana.responsavel.id });
  await notificacoes.notificar(app.banco, null, [contas.bia], { tipo: "agenda", texto: "Conteudo da reuniao", link: `/agenda/${item}/` });
  const n = await app.banco.um("SELECT id FROM core_notificacao WHERE usuario_id = ? AND link = ?", [contas.bia, `/agenda/${item}/`]);
  assert.ok((await notificacoes.listar(app.banco, contas.bia)).some((aviso) => aviso.id === n.id));
  await app.banco.executar("DELETE FROM core_equipemembro WHERE pessoa_id = ? AND equipe_id = ?", [bia.responsavel.id, equipe]);
  assert.ok(!(await notificacoes.listar(app.banco, contas.bia)).some((aviso) => aviso.id === n.id));
  assert.equal(await notificacoes.abrir(app.banco, null, contas.bia, n.id), null);
});

test("erro do transporte push nao copia endpoint, chaves ou corpo para o log", async () => {
  const chaves = gerarChaves(), logs = [];
  const push = criarPush({ banco: app.banco, env: { VAPID_PUBLIC_KEY: chaves.publicKey, VAPID_PRIVATE_KEY: chaves.privateKey }, registrar: { warn: (t) => logs.push(t) } });
  await push.inscrever(contas.bia, { endpoint: "https://fcm.googleapis.com/fcm/send/endpoint-reservado", p256dh: "chave-reservada", auth: "auth-reservado" });
  push.transportar = async () => { throw new Error("endpoint-reservado chave-reservada mensagem-pessoal"); };
  assert.equal(await push.enviar([contas.bia], { texto: "mensagem-pessoal" }), 0);
  assert.match(logs.join(""), /erro de transporte/);
  assert.doesNotMatch(logs.join(""), /endpoint-reservado|chave-reservada|mensagem-pessoal/);
});
