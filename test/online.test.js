// Quem esta online (a tela Equipe) e a biografia de cada pessoa.
//
// Online = a conta tem alguma tela do painel aberta. Sai da conexao de tempo
// real, com uma carencia para a troca de pagina nao fazer o cartao piscar.

import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { after, before, describe, test } from "node:test";

import { ASSUNTO_ONLINE, Hub } from "../backend/tempo-real/hub.js";
import { subir } from "./apoio-web.js";
import { salvarEquipe } from "../backend/dominio/equipes.js";

function conexaoFalsa() {
  const req = new EventEmitter();
  const escrito = [];
  const res = { writeHead() {}, write: (t) => escrito.push(t), end() { req.emit("close"); } };
  return { req, res, escrito };
}
const avisosDeOnline = (c) => c.escrito.filter((t) => t.includes(`"assunto":"${ASSUNTO_ONLINE}"`)).length;
const esperar = (ms) => new Promise((ok) => setTimeout(ok, ms));

describe("Hub: quem esta online", () => {
  test("abrir uma tela poe a conta online e avisa quem acompanha; a segunda aba nao avisa de novo", () => {
    const hub = new Hub({ carenciaMs: 0 });
    const olhando = conexaoFalsa();
    hub.abrir({ ...olhando, usuario: { id: 9, nome: "Quem olha" }, assuntos: [ASSUNTO_ONLINE], editando: null });
    const antes = avisosDeOnline(olhando);

    assert.equal(hub.estaOnline(1), false);
    const a = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "Ana" }, assuntos: [], editando: null });
    assert.equal(hub.estaOnline(1), true);
    assert.equal(avisosDeOnline(olhando), antes + 1);

    const a2 = conexaoFalsa();
    hub.abrir({ ...a2, usuario: { id: 1, nome: "Ana" }, assuntos: [], editando: null });
    assert.equal(avisosDeOnline(olhando), antes + 1, "ja estava online");

    a.req.emit("close");
    assert.equal(hub.estaOnline(1), true, "ainda tem uma aba aberta");
    a2.req.emit("close");
    assert.equal(hub.estaOnline(1), false);
    assert.equal(avisosDeOnline(olhando), antes + 2);
    hub.encerrar();
  });

  test("trocar de pagina nao derruba: a carencia segura a pessoa online, sem avisar ninguem", async () => {
    const hub = new Hub({ carenciaMs: 40 });
    const olhando = conexaoFalsa();
    hub.abrir({ ...olhando, usuario: { id: 9, nome: "Quem olha" }, assuntos: [ASSUNTO_ONLINE], editando: null });
    const a = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "Ana" }, assuntos: [], editando: null });
    const antes = avisosDeOnline(olhando);

    a.req.emit("close"); // saiu de uma pagina...
    assert.equal(hub.estaOnline(1), true);
    const b = conexaoFalsa();
    hub.abrir({ ...b, usuario: { id: 1, nome: "Ana" }, assuntos: [], editando: null }); // ...e abriu a seguinte
    await esperar(80);
    assert.equal(hub.estaOnline(1), true);
    assert.equal(avisosDeOnline(olhando), antes, "ninguem foi avisado de nada");

    b.req.emit("close"); // agora fechou de vez
    await esperar(80);
    assert.equal(hub.estaOnline(1), false);
    assert.equal(avisosDeOnline(olhando), antes + 1);
    hub.encerrar();
  });

  test("sair (logout) ou ter a conta derrubada vale na hora, sem carencia", () => {
    const hub = new Hub({ carenciaMs: 60_000 });
    const a = conexaoFalsa();
    hub.abrir({ ...a, usuario: { id: 1, nome: "Ana" }, sessao: { idHash: "s1" }, assuntos: [], editando: null });
    hub.fecharDaSessao("s1");
    assert.equal(hub.estaOnline(1), false);

    const b = conexaoFalsa();
    hub.abrir({ ...b, usuario: { id: 2, nome: "Beto" }, sessao: { idHash: "s2" }, assuntos: [], editando: null });
    hub.fecharDaConta(2);
    assert.equal(hub.estaOnline(2), false);
    hub.encerrar();
  });
});

describe("na tela Equipe", () => {
  let app;
  let leitor;
  let editor;
  let chefe;
  let contaDaAna;
  const cartao = (t, nome) => {
    const i = t.lastIndexOf("<article", t.indexOf(`<b>${nome}</b>`));
    return t.slice(i, t.indexOf("</article>", i));
  };
  const tela = async () => (await leitor.get("/equipe/?parcial=principal")).texto;

  before(async () => {
    app = await subir({ equipeAutomatica: false });
    contaDaAna = await app.criarConta("ana", "Marketing", { pessoa: "Ana" });
    await app.criarConta("bloqueada", "Marketing", { pessoa: "Bia" });
    await app.banco.executar("UPDATE auth_user SET is_active = 0 WHERE username = 'bloqueada'");
    await app.banco.inserir("core_responsavel", { nome: "Caio", area: "", ativo: 1, atualizado_em: "2026-01-01 00:00:00.000000" });
    await app.criarConta("leitor", "Diretoria", { pessoa: "Leitor" });
    await app.criarConta("editor", "Marketing", { pessoa: "Editor" });
    await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", membros: (await app.banco.consultar("SELECT id FROM core_responsavel")).map((p) => p.id) });
    leitor = app.navegador();
    await leitor.entrar("leitor");
    editor = app.navegador();
    await editor.entrar("editor");
    await app.criarConta("chefe", "Administracao", { pessoa: "Chefe" });
    chefe = app.navegador();
    await chefe.entrar("chefe");
  });
  after(() => app.encerrar());

  test("offline, online e sem acesso aparecem com a palavra certa — e quem nao esta online fica marcado", async () => {
    let t = await tela();
    assert.match(cartao(t, "Ana"), /equipe-presenca offline/);
    assert.match(cartao(t, "Ana"), />Offline<\/small>/);
    assert.match(cartao(t, "Caio"), /equipe-presenca sem-acesso/, "sem conta");
    assert.match(cartao(t, "Caio"), />Sem acesso ao painel<\/small>/);
    assert.match(cartao(t, "Bia"), /equipe-presenca sem-acesso/, "conta bloqueada nao entra, entao nao fica 'offline'");

    const c = conexaoFalsa();
    app.hub.abrir({ ...c, usuario: { id: contaDaAna, nome: "Ana" }, assuntos: [], editando: null });
    t = await tela();
    assert.match(cartao(t, "Ana"), /equipe-presenca online/);
    assert.match(cartao(t, "Ana"), />Online<\/small>/);
    assert.ok(!cartao(t, "Caio").includes("equipe-presenca online"));
    c.req.emit("close");
  });

  test("a tela acompanha o assunto 'online', para se atualizar sozinha quando alguem entra ou sai", async () => {
    assert.match((await leitor.get("/equipe/")).texto, /data-vivo-assunto="equipe online"/);
  });

  test("a biografia se edita no formulario da pessoa e aparece no cartao; passou de 400 caracteres, recusa", async () => {
    const ana = await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Ana'");
    const caminho = `/cadastro/responsavel/${ana.id}/editar/`;
    await chefe.get(caminho);
    const longa = await chefe.post(caminho, { nome: "Ana", area: "", ativo: "on", bio: "x".repeat(401) });
    assert.equal(longa.status, 200);
    assert.match(longa.texto, /no máximo 400 caracteres/);

    await chefe.get(caminho);
    assert.equal((await chefe.post(caminho, { nome: "Ana", area: "", ativo: "on", bio: "Cuida das artes & dos <vídeos>." })).status, 302);
    const t = await tela();
    assert.match(cartao(t, "Ana"), /<p class="pessoa-bio">Cuida das artes &amp; dos &lt;vídeos&gt;\.<\/p>/);
    assert.ok(!cartao(t, "Caio").includes("pessoa-bio"), "sem biografia, sem paragrafo vazio");
  });
});
