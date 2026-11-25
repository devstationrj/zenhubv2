import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { BancoSqlite } from "../backend/banco/sqlite.js";
import { MIGRACOES } from "../backend/banco/migracoes.js";
import * as contas from "../backend/dominio/contas.js";
import { aceitarPedidoDeAcesso, salvarPessoaComConta } from "../backend/dominio/pessoas.js";
import { SENHA, subir } from "./apoio-web.js";

const SENHA_PESSOAL = "Escolhida-Por-Mim-2026!";
let app;

before(async () => { app = await subir(); });
after(() => app.encerrar());

test("migração preserva contas existentes sem exigir troca indiscriminada", async () => {
  const banco = new BancoSqlite(":memory:");
  try {
    await banco.executarDdl(["CREATE TABLE auth_user (id INTEGER PRIMARY KEY, username text NOT NULL)"]);
    await banco.executar("INSERT INTO auth_user (id, username) VALUES (1, 'existente')");
    await MIGRACOES.find((m) => m.id === "0040_senha_inicial_provisoria").aplicar(banco);
    assert.equal((await banco.um("SELECT senha_provisoria FROM auth_user WHERE id = 1")).senha_provisoria, 0);
  } finally { await banco.fechar(); }
});

test("senha inicial do administrador só abre a troca pessoal, sem conteúdo, mídias, SSE ou passe direto", async () => {
  const criada = await salvarPessoaComConta(app.banco, {
    nome: "Conta com senha inicial", area: "", ativo: true,
    usuario: "provisoria", email: "", senha: SENHA, nivel: "Marketing",
  });
  await app.equipeDeTeste("Equipe da conta provisória", ["provisoria"]);
  assert.equal((await contas.carregarUsuario(app.banco, criada.contaId)).senha_provisoria, true);
  const nav = app.navegador();
  assert.equal((await nav.entrar("provisoria")).status, 302);

  for (const rota of ["/", "/chat/", "/agenda/", "/demandas/", "/arquivos/", "/administracao/", "/contas/perfil/", "/media/equipe/foto.png"]) {
    const r = await nav.get(rota);
    assert.equal(r.status, 303, rota);
    assert.equal(r.local, "/contas/senha/", rota);
  }
  for (const rota of ["/chat/?parcial=lista", "/eventos/?assuntos=online,agenda", "/notificacoes/?parcial=sino"]) {
    assert.equal((await nav.get(rota)).status, 403, rota);
  }
  assert.equal((await nav.post("/demandas/novo/", { nome: "Bloqueado" })).status, 403);
  assert.equal(await app.banco.um("SELECT id FROM core_quadro WHERE nome = 'Bloqueado'"), undefined);

  const tela = await nav.get("/contas/senha/");
  assert.equal(tela.status, 200);
  assert.match(tela.texto, /Defina sua senha pessoal/);
  assert.match(tela.texto, /name="atual"/);
  assert.doesNotMatch(tela.texto, /data-ajustes|data-vivo|js\/tempo-real\.js|topo-gaveta|class="app"/);
  const [lembrada] = await contas.contasLembradas(app.banco, [criada.contaId]);
  assert.equal(contas.passeVale(contas.selarPasse(lembrada, app.config.segredo), lembrada, app.config.segredo), false);

  assert.equal((await nav.post("/contas/senha/", { atual: "Outra-Senha-2026!", nova: SENHA_PESSOAL, repetir: SENHA_PESSOAL })).status, 200);
  assert.equal((await contas.carregarUsuario(app.banco, criada.contaId)).senha_provisoria, true);
  const igual = await nav.post("/contas/senha/", { atual: SENHA, nova: SENHA, repetir: SENHA });
  assert.equal(igual.status, 200);
  assert.equal((await contas.carregarUsuario(app.banco, criada.contaId)).senha_provisoria, true, "repetir a senha inicial não libera o painel");

  const troca = await nav.post("/contas/senha/", { atual: SENHA, nova: SENHA_PESSOAL, repetir: SENHA_PESSOAL });
  assert.equal(troca.status, 302);
  assert.equal((await contas.carregarUsuario(app.banco, criada.contaId)).senha_provisoria, false);
  assert.equal((await nav.get("/demandas/")).status, 200);
  assert.equal((await app.navegador().entrar("provisoria", SENHA)).status, 200, "a senha conhecida pelo administrador deixa de entrar");
  assert.equal((await app.navegador().entrar("provisoria", SENHA_PESSOAL)).status, 302);
});

test("conta provisória pode sair e administrador não consegue usar seu passe de entrada", async () => {
  const id = await contas.criarUsuario(app.banco, { username: "sair-provisoria", senha: SENHA, senhaProvisoria: true });
  const nav = app.navegador();
  await nav.entrar("sair-provisoria");
  await nav.get("/contas/senha/");
  const copias = new Map(nav.cookies);
  assert.equal((await nav.post("/contas/sair/")).status, 302);
  assert.ok(!nav.cookies.has("sessao"));
  // Mesmo um passe corretamente assinado não autoriza a senha inicial provisória.
  for (const nome of ["lembradas", "passes"]) if (copias.has(nome)) nav.cookies.set(nome, copias.get(nome));
  await nav.get("/contas/entrar/");
  const r = await nav.post("/contas/entrar/direto/", { conta: String(id) });
  assert.equal(r.status, 302);
  assert.match(r.local, /^\/contas\/entrar\//);
  const sessao = (await app.banco.consultar("SELECT usuario_id FROM sessoes")).filter((s) => s.usuario_id === id);
  assert.equal(sessao.length, 0);
});

test("pedido de acesso usa a senha escolhida pela pessoa e não nasce provisório", async () => {
  const id = await contas.criarPedidoDeAcesso(app.banco, {
    nome: "Pessoa do pedido", email: "pedido-pessoal@example.test", senha: SENHA_PESSOAL,
  });
  const pedido = await contas.pedidoPorId(app.banco, id);
  const criada = await aceitarPedidoDeAcesso(app.banco, pedido, "Marketing");
  await app.equipeDeTeste("Equipe de quem pediu", [pedido.email]);
  assert.equal((await contas.carregarUsuario(app.banco, criada.contaId)).senha_provisoria, false);
  const nav = app.navegador();
  assert.equal((await nav.entrar(pedido.email, SENHA_PESSOAL)).status, 302);
  assert.equal((await nav.get("/demandas/")).status, 200);
});
