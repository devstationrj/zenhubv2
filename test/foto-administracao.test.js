import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { subir, abrirEventos } from "./apoio-web.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";
import * as repo from "../backend/dominio/repositorio.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
let app, pasta, admin, dono, editor, leitor, pessoaId, donoPessoa, semConta;
const pessoa = () => repo.obter(app.banco, "responsavel", pessoaId);
const rota = (id = pessoaId) => `/administracao/${id}/foto/`;
const imagens = () => readdirSync(pasta, { recursive: true }).filter((f) => /\.(png|jpg|gif|webp)$/.test(f)).sort();
async function enviar(quem, { alvo = pessoaId, buffer = PNG, nome = "perfil.png", campos = {}, csrf = true, quantidade = 1 } = {}) {
  await quem.get(rota(alvo));
  const p = await repo.obter(app.banco, "responsavel", alvo);
  const form = new FormData();
  if (csrf) form.set("_csrf", quem.csrf);
  form.set("versao", p?.atualizado_em || "");
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  if (buffer) for (let i = 0; i < quantidade; i++) form.append("foto", new Blob([buffer], { type: "image/png" }), nome);
  return quem.pedir(rota(alvo), { metodo: "POST", corpo: form });
}
before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-foto-admin-"));
  app = await subir({ config: { pastaMidia: pasta } });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" });
  await app.criarConta("dono", null, { superusuario: true, pessoa: "Dono da Central" });
  const conta = await app.criarConta("editor", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("leitor", "Diretoria", { pessoa: "Bia Costa" });
  pessoaId = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [conta])).id;
  donoPessoa = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Dono da Central'")).id;
  semConta = await repo.inserir(app.banco, "responsavel", { nome: "Freelancer", area: "Audiovisual", ativo: true });
  await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", lider: pessoaId, membros: [] });
  [admin, dono, editor, leitor] = await Promise.all(["admin", "dono", "editor", "leitor"].map(async (login) => { const n = app.navegador(); await n.entrar(login); return n; }));
});
after(async () => {
  await app?.encerrar();
  if (pasta) { assert.ok(path.resolve(pasta).startsWith(path.resolve(os.tmpdir()) + path.sep)); rmSync(pasta, { recursive: true, force: true }); }
});

test("Administração oferece Foto e prévia do perfil com formulário próprio", async () => {
  const lista = await admin.get("/administracao/");
  assert.ok(lista.texto.includes(`href="${rota()}" aria-label="Editar foto de Ana Lima"`));
  const pagina = await admin.get(rota());
  assert.equal(pagina.status, 200);
  assert.match(pagina.texto, /Editar foto de perfil|Foto do perfil/);
  assert.match(pagina.texto, /name="foto"/);
  assert.match(pagina.texto, /name="versao"/);
  assert.match(pagina.texto, /data-perfil-retrato>AL/);
});

test("enviar foto muda só a imagem, atualiza os componentes e conserva conta e permissões", async () => {
  const antes = await pessoa();
  const contaAntes = await app.banco.um("SELECT * FROM auth_user WHERE id = ?", [antes.usuario_id]);
  const fluxo = await abrirEventos(app.base, dono.cookies, "assuntos=equipe,chat");
  try {
    const r = await enviar(admin, { nome: "foto.jpg", campos: { nome: "Invadir", nivel: "Administracao", is_superuser: "1", usuario_id: "999" } });
    assert.equal(r.status, 302);
    assert.equal(r.local, "/administracao/?foto=salva");
    const atual = await pessoa();
    assert.match(atual.foto, /^equipe\/\d{4}\/\d{2}\/.+\.png$/);
    assert.ok(existsSync(path.join(pasta, atual.foto)));
    const campos = ({ foto, atualizado_em, ...resto }) => resto;
    assert.deepEqual(campos(atual), campos(antes));
    assert.deepEqual(await app.banco.um("SELECT * FROM auth_user WHERE id = ?", [antes.usuario_id]), contaAntes);
    assert.ok(await fluxo.esperar((ev) => ev.some((e) => e.dados.assunto === "equipe") && ev.some((e) => e.dados.assunto === "chat")));
    assert.ok((await editor.get("/contas/perfil/")).texto.includes(`src="/media/${atual.foto}"`));
    assert.ok((await editor.get("/equipe/")).texto.includes(`src="/media/${atual.foto}"`));
    assert.ok((await admin.get(rota())).texto.includes(`src="/media/${atual.foto}"`));
    assert.match((await admin.get(r.local)).texto, /Foto de perfil atualizada/);
  } finally { await fluxo.fechar(); }
});

test("substituir apaga a foto anterior somente após salvar; remover volta às iniciais", async () => {
  const antes = await pessoa();
  assert.equal((await enviar(admin)).status, 302);
  const atual = await pessoa();
  assert.notEqual(atual.foto, antes.foto);
  assert.equal(existsSync(path.join(pasta, antes.foto)), false);
  assert.ok(existsSync(path.join(pasta, atual.foto)));
  assert.equal((await enviar(admin, { buffer: null, campos: { remover_foto: "1" } })).status, 302);
  assert.equal((await pessoa()).foto, "");
  assert.equal(existsSync(path.join(pasta, atual.foto)), false);
  assert.match((await admin.get(rota())).texto, /data-perfil-retrato>AL/);
});

test("foto inválida, tamanho excessivo, múltiplos arquivos e envio vazio preservam o perfil", async () => {
  await enviar(admin);
  const antes = await pessoa(), arquivos = imagens();
  for (const opcoes of [
    { buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), nome: "enganosa.png" },
    { buffer: Buffer.alloc(8 * 1024 * 1024 + 1) },
    { quantidade: 2 }, { buffer: null },
  ]) {
    const r = await enviar(admin, opcoes);
    assert.equal(r.status, 200); assert.match(r.texto, /role="alert"/);
    assert.deepEqual(await pessoa(), antes); assert.deepEqual(imagens(), arquivos);
  }
});

test("edição simultânea do perfil recusa foto antiga e não deixa arquivo órfão", async () => {
  const antigo = await pessoa();
  await repo.atualizar(app.banco, "responsavel", pessoaId, { area: "Conteúdo e campanhas" });
  const antes = await pessoa(), arquivos = imagens();
  const r = await enviar(admin, { campos: { versao: antigo.atualizado_em } });
  assert.equal(r.status, 409); assert.match(r.texto, /mudou enquanto você editava/);
  assert.deepEqual(await pessoa(), antes); assert.deepEqual(imagens(), arquivos);

  // Conflito depois de o arquivo ser escrito também remove a foto provisória.
  const executar = app.banco.executar.bind(app.banco);
  app.banco.executar = async (sql, p) => {
    if (/^UPDATE core_responsavel SET.*foto/.test(sql)) return { alterados: 0 };
    return executar(sql, p);
  };
  try { assert.equal((await enviar(admin)).status, 409); }
  finally { app.banco.executar = executar; }
  assert.deepEqual(imagens(), arquivos); assert.deepEqual(await pessoa(), antes);
});

test("permissões e CSRF protegem fotos de outras pessoas e contas de superusuário", async () => {
  const antes = await pessoa(), arquivos = imagens();
  for (const quem of [editor, leitor]) {
    assert.equal((await quem.get(rota())).status, 403);
    assert.equal((await enviar(quem)).status, 403);
  }
  assert.equal((await admin.get(rota(donoPessoa))).status, 403);
  assert.equal((await enviar(admin, { alvo: donoPessoa })).status, 403);
  assert.equal((await enviar(admin, { csrf: false })).status, 403);
  assert.equal((await dono.get(rota(donoPessoa))).status, 200);
  assert.equal((await admin.get(rota(999999))).status, 404);
  assert.equal((await enviar(admin, { alvo: 999999 })).status, 404);
  assert.deepEqual(await pessoa(), antes); assert.deepEqual(imagens(), arquivos);
  assert.equal((await enviar(dono, { alvo: donoPessoa })).status, 302);
});

test("pessoa sem conta recebe foto sem criar acesso ao painel", async () => {
  const contasAntes = (await app.banco.um("SELECT COUNT(*) AS n FROM auth_user")).n;
  assert.equal((await enviar(admin, { alvo: semConta })).status, 302);
  const p = await repo.obter(app.banco, "responsavel", semConta);
  assert.ok(p.foto); assert.equal(p.usuario_id, null);
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM auth_user")).n, contasAntes);
});
