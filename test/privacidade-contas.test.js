import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { salvarPessoaComConta } from "../backend/dominio/pessoas.js";
import { conferirSenha } from "../backend/dominio/senhas.js";
import * as repositorio from "../backend/dominio/repositorio.js";
import { registrarErroWeb } from "../backend/web/auditoria.js";
import { SENHA, subir } from "./apoio-web.js";

let app, adminId, pessoalId, admin, pessoal;
const logs = [];
const registrar = { log: (linha) => logs.push(linha), warn: (linha) => logs.push(linha), error: (linha) => logs.push(linha) };
before(async () => {
  app = await subir({ registrar });
  adminId = await app.criarConta("admin-privacidade", "Administracao", { pessoa: "Admin Privacidade" });
  pessoalId = await app.criarConta("pessoal-privacidade", "Marketing", { pessoa: "Pessoa Privada", email: "privado@example.test" });
  admin = app.navegador();
  pessoal = app.navegador();
  await admin.entrar("admin-privacidade");
  await pessoal.entrar("pessoal-privacidade");
});
after(() => app.encerrar());

test("o cadastro genérico não pode religar uma pessoa à conta do administrador", async () => {
  const pessoa = await app.banco.um("SELECT * FROM core_responsavel WHERE usuario_id = ?", [pessoalId]);
  const caminho = `/cadastro/responsavel/${pessoa.id}/editar/`;
  const tela = await admin.get(caminho);
  assert.equal(tela.status, 200);
  assert.doesNotMatch(tela.texto, /name="usuario"/);
  const r = await admin.post(caminho, {
    nome: pessoa.nome, area: pessoa.area, bio: "", ativo: "on", usuario: adminId, versao: pessoa.atualizado_em,
  });
  assert.equal(r.status, 302);
  const depois = await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoa.id]);
  assert.equal(depois.usuario_id, pessoalId);
});

test("o domínio recusa desvincular a identidade antes de uma conta nova herdar a agenda", async () => {
  const pessoa = await app.banco.um("SELECT * FROM core_responsavel WHERE usuario_id = ?", [pessoalId]);
  await assert.rejects(salvarPessoaComConta(app.banco, { nome: pessoa.nome, usuario: "", ativo: true }, pessoa), { status: 400 });
  assert.equal((await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoa.id])).usuario_id, pessoalId);
});

test("formulário antigo não sobrescreve um vínculo criado depois que ele foi aberto", async () => {
  const id = await app.banco.inserir("core_responsavel", { nome: "Pessoa Sem Conta", area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000" });
  const antes = await app.banco.um("SELECT * FROM core_responsavel WHERE id = ?", [id]);
  const { password } = await app.banco.um("SELECT password FROM auth_user WHERE id = ?", [pessoalId]);
  const valores = { nome: antes.nome, area: "", usuario: "vinculo-original", senhaHash: password, ativo: true, nivel: "Marketing" };
  const criada = await salvarPessoaComConta(app.banco, valores, antes);
  await assert.rejects(salvarPessoaComConta(app.banco, { ...valores, usuario: "vinculo-forjado" }, antes), { status: 409 });
  assert.equal((await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [id])).usuario_id, criada.contaId);
  assert.equal(await app.banco.um("SELECT id FROM auth_user WHERE username = ?", ["vinculo-forjado"]), undefined);
});

test("agenda pessoal legada sem conta não é herdada por nova identidade", async () => {
  const pessoaId = await repositorio.inserir(app.banco, "responsavel", { nome: "Cadastro Pessoal Antigo", area: "", ativo: true });
  const pessoa = await app.banco.um("SELECT * FROM core_responsavel WHERE id = ?", [pessoaId]);
  await repositorio.inserir(app.banco, "itemagenda", { titulo: "Agenda antiga confidencial", data: "2026-11-25", visibilidade: "pessoal", responsavel: pessoaId });
  const valores = { nome: pessoa.nome, area: "", usuario: "herdeiro-indevido", senha: SENHA, ativo: true, nivel: "Marketing" };
  await assert.rejects(salvarPessoaComConta(app.banco, valores, pessoa), { status: 409 });
  await admin.get(`/administracao/${pessoaId}/editar/`);
  const r = await admin.post(`/administracao/${pessoaId}/editar/`, { ...valores, ativo: "on" });
  assert.match(r.texto, /Não é permitido atribuí-los a uma nova conta/);
  assert.doesNotMatch(r.texto, /Agenda antiga confidencial/);
  assert.equal(await app.banco.um("SELECT id FROM auth_user WHERE username = ?", [valores.usuario]), undefined);
  assert.equal((await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoaId])).usuario_id, null);
});

test("IDs forjados na troca de senha não substituem a chave da sessão autenticada", async () => {
  assert.equal((await admin.get("/contas/sessoes/")).status, 200);
  const nova = "Chave-Nova-Pessoal-2026!";
  const r = await admin.post("/contas/senha/", { atual: SENHA, nova, repetir: nova, usuario_id: pessoalId, conta: pessoalId });
  assert.equal(r.status, 303);
  assert.equal(r.local, "/contas/sessoes/?senha=1#senha");
  assert.ok(await conferirSenha(nova, (await app.banco.um("SELECT password FROM auth_user WHERE id = ?", [adminId])).password));
  assert.ok(await conferirSenha(SENHA, (await app.banco.um("SELECT password FROM auth_user WHERE id = ?", [pessoalId])).password));
});

test("logs de acesso e administração usam IDs e eventos fixos, sem nomes, senhas ou e-mails", async () => {
  await admin.get("/administracao/");
  const pessoa = await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [pessoalId]);
  await admin.get(`/administracao/${pessoa.id}/senha/`);
  const nova = "Chave-Nova-Administrativa-2026!";
  assert.equal((await admin.post(`/administracao/${pessoa.id}/senha/`, { senha: nova, repetir: nova })).status, 302);
  await pessoal.entrar("pessoal-privacidade", nova);
  await app.navegador().entrar("login-inexistente\nconteudo-privado@example.test", "segredo-de-teste");
  const linhas = logs.filter((linha) => /^\[(acesso|administracao)\]/.test(linha));
  assert.ok(linhas.length >= 4);
  assert.ok(linhas.some((linha) => linha.includes(`"usuario_id":${adminId}`)));
  assert.ok(linhas.some((linha) => linha.includes(`"alvo_id":${pessoalId}`)));
  assert.ok(linhas.some((linha) => linha.includes('"evento":"senha_redefinida"')));
  for (const linha of linhas) {
    assert.doesNotMatch(linha, /admin-privacidade|pessoal-privacidade|Pessoa Privada|example\.test|segredo-de-teste|Senha-Forte|Chave-Nova|127\.0\.0\.1/);
    assert.equal(linha.split("\n").length, 1);
    assert.equal(typeof JSON.parse(linha.slice(linha.indexOf(" ") + 1)).evento, "string");
  }
});

test("falha inesperada não registra query, caminhos de arquivos ou mensagem privada do banco", async () => {
  const marcador = "conteudo-pessoal-super-secreto";
  const original = app.banco.um;
  app.banco.um = async () => { throw new Error(`SELECT texto FROM chat: ${marcador}`); };
  try {
    const r = await pessoal.get(`/chat/?q=${marcador}`);
    assert.equal(r.status, 500);
    assert.doesNotMatch(r.texto, new RegExp(marcador));
  } finally {
    app.banco.um = original;
  }
  assert.doesNotMatch(logs.join("\n"), new RegExp(marcador));
  const linhas = [];
  registrarErroWeb({ error: (linha) => linhas.push(linha) }, {
    method: "GET", usuario: { id: pessoalId }, route: { path: "/chat/:pk/" }, originalUrl: `/chat/42/?q=${marcador}`,
  });
  assert.match(linhas[0], /"rota":"\/chat\/:pk\/"/);
  assert.doesNotMatch(linhas[0], /42|super-secreto/);
});
