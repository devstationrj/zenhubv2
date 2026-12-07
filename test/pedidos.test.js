// Pedido de acesso pela tela de entrar, e o aceite (ou a recusa) na Administracao.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { conferirSenha } from "../backend/dominio/senhas.js";
import { SENHA, subir } from "./apoio-web.js";

let app;
let admin;
let editor;

const SENHA_DELA = "Escolhi-Esta-2026";
const pedidos = () => app.banco.consultar("SELECT * FROM core_pedidoacesso ORDER BY id");
const conta = (login) => app.banco.um("SELECT * FROM auth_user WHERE username = ?", [login]);
const pessoa = (nome) => app.banco.um("SELECT * FROM core_responsavel WHERE nome = ?", [nome]);

async function pedir(dados) {
  const n = app.navegador();
  await n.get("/contas/pedir-acesso/");
  return { n, r: await n.post("/contas/pedir-acesso/", dados) };
}

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin da Silva" });
  await app.criarConta("editor", "Marketing", { pessoa: "Thais Editora", email: "thais@zen.com" });
  admin = app.navegador();
  await admin.entrar("admin");
  editor = app.navegador();
  await editor.entrar("editor");
});
after(() => app.encerrar());

describe("pedir acesso", () => {
  test("a tela abre sem login, com token e os campos", async () => {
    const n = app.navegador();
    const r = await n.get("/contas/pedir-acesso/");
    assert.equal(r.status, 200);
    assert.match(r.texto, /name="email"/);
    assert.match(r.texto, /name="senha"/);
    assert.ok(n.csrf.length > 20);
    // E quem ja esta logado nao tem o que fazer aqui.
    assert.equal((await admin.get("/contas/pedir-acesso/")).status, 302);
  });

  test("a tela de entrar leva ate ela", async () => {
    const r = await app.navegador().get("/contas/entrar/");
    assert.match(r.texto, /href="\/contas\/pedir-acesso\/"/);
  });

  test("senha fraca ou que nao confere: nada e guardado", async () => {
    let { r } = await pedir({ nome: "Ana", email: "ana@zen.com", senha: "12345678", repetir: "12345678" });
    assert.equal(r.status, 200);
    assert.match(r.texto, /inteiramente numérica|muito comum/);
    ({ r } = await pedir({ nome: "Ana", email: "ana@zen.com", senha: SENHA_DELA, repetir: "outra" }));
    assert.match(r.texto, /As duas não conferem/);
    assert.equal((await pedidos()).length, 0);
  });

  test("e-mail que ja tem conta: avisa, sem guardar", async () => {
    const { r } = await pedir({ nome: "Thais", email: "THAIS@zen.com", senha: SENHA_DELA, repetir: SENHA_DELA });
    assert.match(r.texto, /Já existe uma conta com este e-mail/);
    assert.equal((await pedidos()).length, 0);
  });

  test("pedido valido: fica guardado com o e-mail em minusculas e a senha em hash", async () => {
    const { r } = await pedir({ nome: "Ana Lima", email: "Ana.Lima@Zen.com", senha: SENHA_DELA, repetir: SENHA_DELA });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Pedido enviado, Ana Lima/);
    const [p] = await pedidos();
    assert.equal(p.email, "ana.lima@zen.com");
    assert.notEqual(p.password, SENHA_DELA);
    assert.ok(await conferirSenha(SENHA_DELA, p.password));
    assert.equal(await conta("ana.lima@zen.com"), undefined, "ainda nao e conta");
  });

  test("o mesmo e-mail nao pede duas vezes", async () => {
    const { r } = await pedir({ nome: "Ana de novo", email: "ana.lima@zen.com", senha: SENHA_DELA, repetir: SENHA_DELA });
    assert.match(r.texto, /esperando liberação/);
    assert.equal((await pedidos()).length, 1);
  });

  test("tentar entrar com o pedido pendente: so quem sabe a senha do pedido ouve que falta liberar", async () => {
    const n = app.navegador();
    let r = await n.entrar("ana.lima@zen.com", SENHA_DELA);
    assert.equal(r.status, 200);
    assert.match(r.texto, /ainda não foi liberado/);
    r = await n.entrar("ana.lima@zen.com", "chute-errado-123");
    assert.match(r.texto, /Usuário ou senha não conferem/);
    assert.doesNotMatch(r.texto, /ainda não foi liberado/);
  });
});

describe("aceitar e recusar na Administracao", () => {
  test("so quem administra ve e decide", async () => {
    const r = await admin.get("/administracao/?secao=pedidos");
    assert.equal(r.status, 200);
    assert.equal((await editor.get("/administracao/?secao=pedidos")).status, 403);
    assert.match(r.texto, /Pedidos de acesso/);
    assert.match(r.texto, /ana\.lima@zen\.com/);
    const [p] = await pedidos();
    assert.equal((await editor.post(`/administracao/pedidos/${p.id}/aceitar/`, { nivel: "Marketing" })).status, 403);
    assert.equal((await editor.post(`/administracao/pedidos/${p.id}/recusar/`)).status, 403);
    assert.equal((await pedidos()).length, 1);
  });

  test("aceitar sem nivel nao cria nada", async () => {
    const [p] = await pedidos();
    const r = await admin.post(`/administracao/pedidos/${p.id}/aceitar/`, { nivel: "" });
    assert.equal(r.status, 400);
    assert.equal(await conta("ana.lima@zen.com"), undefined);
  });

  test("aceitar: vira pessoa na equipe e conta com o e-mail como login, e ela entra com a senha que escolheu", async () => {
    const [p] = await pedidos();
    const r = await admin.post(`/administracao/pedidos/${p.id}/aceitar/`, { nivel: "Marketing" });
    assert.equal(r.status, 302);
    assert.equal(r.local, "/administracao/?secao=pedidos");

    const c = await conta("ana.lima@zen.com");
    assert.ok(c);
    assert.equal(c.email, "ana.lima@zen.com");
    assert.equal(c.is_active, 1);
    assert.equal(c.is_superuser, 0);
    assert.equal(p.password, c.password, "a senha escolhida vai inteira para a conta");
    const pe = await pessoa("Ana Lima");
    assert.equal(pe.usuario_id, c.id);
    assert.equal((await pedidos()).length, 0);

    const dela = app.navegador();
    assert.equal((await dela.entrar("ana.lima@zen.com", SENHA_DELA)).status, 302);
    // Conta sem equipe nao ve aba nenhuma (05/11/2026): a raiz cai no perfil.
    assert.equal((await dela.get("/agenda/nova/")).status, 404, "sem equipe ainda: nada abre");
    assert.equal((await dela.get("/contas/perfil/")).status, 200);
    assert.equal((await dela.get("/administracao/")).status, 403);
    // Aceitar de novo o mesmo pedido: ja nao existe.
    assert.equal((await admin.post(`/administracao/pedidos/${p.id}/aceitar/`, { nivel: "Marketing" })).status, 404);
  });

  test("quem ja estava na equipe sem conta ganha a conta no proprio cadastro", async () => {
    await app.banco.inserir("core_responsavel", {
      nome: "Bruno Souza", area: "Vídeo", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000", usuario_id: null,
    });
    await pedir({ nome: "Bruno Souza", email: "bruno@zen.com", senha: SENHA_DELA, repetir: SENHA_DELA });
    const [p] = await pedidos();
    await admin.post(`/administracao/pedidos/${p.id}/aceitar/`, { nivel: "Diretoria" });
    const pe = await pessoa("Bruno Souza");
    const c = await conta("bruno@zen.com");
    assert.equal(pe.usuario_id, c.id);
    assert.equal(pe.area, "Vídeo");
    assert.equal((await app.banco.consultar("SELECT id FROM core_responsavel WHERE nome LIKE 'Bruno%'")).length, 1);
  });

  test("recusar apaga o pedido, e a pessoa continua sem entrar", async () => {
    await pedir({ nome: "Carla", email: "carla@zen.com", senha: SENHA_DELA, repetir: SENHA_DELA });
    const [p] = await pedidos();
    const r = await admin.post(`/administracao/pedidos/${p.id}/recusar/`);
    assert.equal(r.status, 302);
    assert.equal((await pedidos()).length, 0);
    assert.equal(await conta("carla@zen.com"), undefined);
    const n = app.navegador();
    assert.match((await n.entrar("carla@zen.com", SENHA_DELA)).texto, /Usuário ou senha não conferem/);
  });
});
