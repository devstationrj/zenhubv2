import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { subir } from "./apoio-web.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
let app, ana, bia, conta, pasta;
before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-perfil-"));
  app = await subir({ config: { pastaMidia: pasta } });
  conta = await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("bia", "Diretoria", { pessoa: "Bia Costa" });
  ana = app.navegador(); bia = app.navegador();
  await ana.entrar("ana"); await bia.entrar("bia");
});
after(async () => { await app.encerrar(); rmSync(pasta, { recursive: true, force: true }); });
const pessoa = () => app.banco.um("SELECT * FROM core_responsavel WHERE usuario_id = ?", [conta]);

test("perfil tem foto, nome, area, bio e seguranca; so altera os dados da propria conta", async () => {
  const t = await ana.get("/contas/perfil/");
  assert.equal(t.status, 200);
  assert.match(t.texto, /Foto do perfil/);
  assert.match(t.texto, /Acesso e segurança/);
  const p = await pessoa();
  const r = await ana.post("/contas/perfil/", { nome: "Ana Conteúdo", area: "Marketing", bio: "Roteiros e campanhas", email: "ana@zen.com.br", versao: p.atualizado_em, is_superuser: "1", lider: "1", usuario_id: "999", ativo: "0" });
  assert.equal(r.status, 302);
  const atual = await pessoa();
  assert.equal(atual.nome, "Ana Conteúdo");
  assert.equal(atual.bio, "Roteiros e campanhas");
  assert.equal(Number(atual.lider), 0);
  assert.equal(Number(atual.ativo), 1);
  assert.equal(atual.usuario_id, conta);
  assert.equal(Number((await app.banco.um("SELECT is_superuser FROM auth_user WHERE id = ?", [conta])).is_superuser), 0);
  assert.equal((await app.banco.um("SELECT email FROM auth_user WHERE id = ?", [conta])).email, "ana@zen.com.br");
  assert.equal((await app.banco.um("SELECT nome FROM core_responsavel WHERE nome = 'Bia Costa'")).nome, "Bia Costa");
});

test("foto e validada pelo conteudo, aparece na navegacao e sai do disco ao remover", async () => {
  await ana.get("/contas/perfil/");
  const form = new FormData();
  form.set("_csrf", ana.csrf); form.set("nome", "Ana Conteúdo"); form.set("area", "Marketing"); form.set("email", "ana@zen.com.br"); form.set("bio", "Perfil com foto");
  form.append("foto", new Blob([PNG], { type: "image/png" }), "foto.png");
  const r = await ana.pedir("/contas/perfil/", { metodo: "POST", corpo: form });
  assert.equal(r.status, 302);
  const p = await pessoa();
  assert.match(p.foto, /^equipe\//);
  assert.ok(existsSync(path.join(pasta, p.foto)));
  assert.ok((await ana.get("/contas/perfil/")).texto.includes(`src="/media/${p.foto}"`));
  await ana.post("/contas/perfil/", { nome: p.nome, area: p.area, bio: p.bio, email: "ana@zen.com.br", remover_foto: "1", versao: p.atualizado_em });
  assert.equal((await pessoa()).foto, "");
  assert.ok(!existsSync(path.join(pasta, p.foto)));
});

test("validacao recusa email, nome repetido, bio longa e alteracao com versao antiga", async () => {
  await ana.get("/contas/perfil/");
  const base = { nome: "Ana Conteúdo", area: "Marketing", bio: "Texto", email: "ana@zen.com.br" };
  const p = await pessoa();
  assert.match((await ana.post("/contas/perfil/", { ...base, email: "invalido" })).texto, /email válido/);
  assert.match((await ana.post("/contas/perfil/", { ...base, nome: "Bia Costa" })).texto, /Já existe uma pessoa/);
  assert.match((await ana.post("/contas/perfil/", { ...base, bio: "x".repeat(401) })).texto, /400 caracteres/);
  const r = await ana.post("/contas/perfil/", { ...base, nome: "Sobrescrever", versao: "2000-01-01 00:00:00.000000" });
  assert.match(r.texto, /mudou em outra aba/);
  assert.equal((await pessoa()).nome, p.nome);
});

test("Diretoria edita seu perfil e conta sem pessoa ganha um unico perfil ao salvar", async () => {
  await bia.get("/contas/perfil/");
  assert.equal((await bia.post("/contas/perfil/", { nome: "Bia Costa", area: "Diretoria", bio: "Acompanho os projetos", email: "" })).status, 302);
  const id = await app.criarConta("sem-pessoa", "Marketing");
  const n = app.navegador(); await n.entrar("sem-pessoa");
  await n.get("/contas/perfil/");
  assert.equal((await n.post("/contas/perfil/", { nome: "Pessoa Nova", area: "Design", bio: "", email: "" })).status, 302);
  assert.equal(Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_responsavel WHERE usuario_id = ?", [id])).n), 1);
});
