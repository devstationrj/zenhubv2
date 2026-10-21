// Entrar, sair, sessao, CSRF, cabecalhos e permissoes — pelo servidor de verdade.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import { LimiteDeTentativas, verificarHost } from "../backend/web/seguranca.js";
import { SENHA, subir } from "./apoio-web.js";

let app;
before(async () => {
  app = await subir({ limiteDeLogin: new LimiteDeTentativas({ porConta: 3, porIp: 50 }) });
  await liberarAba(app.banco, "conexoes", true);
  await app.criarConta("admin", "Administracao");
  await app.criarConta("editor", "Marketing", { pessoa: "Thais Editora" });
  await app.criarConta("leitor", "Diretoria");
  await app.criarConta("dono", null, { superusuario: true });
});
after(() => app.encerrar());

describe("entrar e sair", () => {
  test("sem login, toda tela leva para a entrada guardando para onde ia", async () => {
    const n = app.navegador();
    const r = await n.get("/demandas/?canal=instagram");
    assert.equal(r.status, 302);
    assert.equal(r.local, "/contas/entrar/?next=%2Fdemandas%2F%3Fcanal%3Dinstagram");
  });

  test("chamada de fundo sem login recebe 401, nao a pagina de entrada", async () => {
    const n = app.navegador();
    assert.equal((await n.get("/demandas/?parcial=principal")).status, 401);
    assert.equal((await n.get("/eventos/?assuntos=agenda")).status, 401);
  });

  test("a tela de entrada abre, com token e sem cabecalho de servidor", async () => {
    const n = app.navegador();
    const r = await n.get("/contas/entrar/");
    assert.equal(r.status, 200);
    assert.match(r.texto, /tudo em um só lugar/);
    assert.ok(n.csrf.length > 20);
    assert.equal(r.cabecalhos.get("x-powered-by"), null);
  });

  test("entra com a senha certa, cai no inicio e depois abre as telas", async () => {
    const n = app.navegador();
    const r = await n.entrar("editor");
    assert.equal(r.status, 302);
    assert.equal(r.local, "/");
    assert.equal((await n.get("/")).status, 200);
  });

  test("volta para onde a pessoa ia (?next=), mas so se for deste site", async () => {
    for (const [next, esperado] of [
      ["/agenda/", "/agenda/"],
      ["//outro-site.com/x", "/"],
      ["https://outro-site.com/", "/"],
      ["javascript:alert(1)", "/"],
      ["/\\outro.com", "/"],
    ]) {
      const n = app.navegador();
      await n.get(`/contas/entrar/?next=${encodeURIComponent(next)}`);
      const r = await n.post("/contas/entrar/", { username: "editor", password: SENHA, next });
      assert.equal(r.local, esperado, next);
    }
  });

  test("senha errada e usuario que nao existe dao a mesma mensagem", async () => {
    const n = app.navegador();
    await n.get("/contas/entrar/");
    const a = await n.post("/contas/entrar/", { username: "editor", password: "errada-errada" });
    const b = await n.post("/contas/entrar/", { username: "fantasma", password: "errada-errada" });
    assert.equal(a.status, 200);
    const mensagem = (t) => /class="login-erro"[^>]*>([^<]+)</.exec(t)?.[1].trim();
    assert.match(mensagem(a.texto), /não conferem/);
    assert.equal(mensagem(a.texto), mensagem(b.texto));
  });

  test("depois de erros seguidos, a conta e barrada por um tempo — mesmo com a senha certa", async () => {
    await app.criarConta("alvo-do-limite", "Marketing"); // conta so deste teste: o bloqueio nao pode vazar para os outros
    const n = app.navegador();
    await n.get("/contas/entrar/");
    for (let i = 0; i < 3; i++) await n.post("/contas/entrar/", { username: "alvo-do-limite", password: "errada-errada" });
    const r = await n.post("/contas/entrar/", { username: "alvo-do-limite", password: SENHA });
    assert.equal(r.status, 429);
    assert.match(r.texto, /Muitas tentativas/);
    // outra conta, do mesmo lugar, nao foi afetada
    const outro = await n.post("/contas/entrar/", { username: "admin", password: SENHA });
    assert.equal(outro.status, 302);
  });

  test("conta desligada nao entra", async () => {
    const id = await app.criarConta("desligada", "Marketing");
    await app.banco.executar("UPDATE auth_user SET is_active = 0 WHERE id = ?", [id]);
    const n = app.navegador();
    await n.get("/contas/entrar/");
    const r = await n.post("/contas/entrar/", { username: "desligada", password: SENHA });
    assert.equal(r.status, 200);
    assert.match(r.texto, /não conferem/);
  });

  test("sair e por POST, derruba a sessao e o cookie antigo deixa de valer", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    await n.get("/");
    const cookieAntigo = new Map(n.cookies);

    assert.equal((await n.pedir("/contas/sair/", { metodo: "GET" })).status, 404, "GET nao desloga");
    const r = await n.post("/contas/sair/");
    assert.equal(r.status, 302);
    assert.equal(r.local, "/contas/entrar/");

    const velho = app.navegador();
    velho.cookies = cookieAntigo;
    assert.equal((await velho.get("/")).status, 302, "a sessao foi destruida no servidor");
  });

  test("entrar troca a sessao (nao reaproveita a de antes do login)", async () => {
    const n = app.navegador();
    await n.get("/contas/entrar/");
    const antes = n.cookies.get("sessao");
    await n.post("/contas/entrar/", { username: "editor", password: SENHA });
    assert.notEqual(n.cookies.get("sessao"), antes);
  });

  test("cookie adulterado e tratado como visitante", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    n.cookies.set("sessao", `${n.cookies.get("sessao")}x`);
    assert.equal((await n.get("/")).status, 302);
  });
});

describe("CSRF e origem", () => {
  test("POST sem token, ou com token errado, e recusado", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    await n.get("/demandas/novo/");
    const semToken = await n.post("/demandas/novo/", { nome: "x" }, { comCsrf: false });
    assert.equal(semToken.status, 403);
    const errado = await n.post("/demandas/novo/", { nome: "x", _csrf: "token-errado" }, { comCsrf: false });
    assert.equal(errado.status, 403);
    assert.equal((await app.banco.consultar("SELECT id FROM core_quadro")).length, 0);
  });

  test("o token vale so na sessao dele", async () => {
    const a = app.navegador();
    const b = app.navegador();
    await a.entrar("editor");
    await b.entrar("editor");
    await a.get("/demandas/novo/");
    await b.get("/demandas/novo/");
    assert.notEqual(a.csrf, b.csrf);
    const r = await b.post("/demandas/novo/", { nome: "x", _csrf: a.csrf }, { comCsrf: false });
    assert.equal(r.status, 403);
  });

  test("pedido que diz vir de outro site e recusado mesmo com token certo", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    await n.get("/demandas/novo/");
    const deOutroSite = await n.post("/demandas/novo/", { nome: "x" }, { cabecalhos: { origin: "https://site-do-mal.com" } });
    assert.equal(deOutroSite.status, 403);
    const fetchCruzado = await n.post("/demandas/novo/", { nome: "x" }, { cabecalhos: { "sec-fetch-site": "cross-site" } });
    assert.equal(fetchCruzado.status, 403);
  });

  test("o token tambem vale no cabecalho (chamadas de fundo)", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    await n.get("/metricas/");
    const r = await n.pedir("/canais/atualizar/", {
      metodo: "POST", cabecalhos: { "x-csrf-token": n.csrf, "content-type": "application/x-www-form-urlencoded" }, corpo: "forcar=1",
    });
    assert.equal(r.status, 200);
    assert.equal(JSON.parse(r.texto).ok, true);
  });
});

describe("cabecalhos e host", () => {
  test("seguranca do navegador em toda resposta", async () => {
    const n = app.navegador();
    const r = await n.get("/contas/entrar/");
    const h = r.cabecalhos;
    assert.match(h.get("content-security-policy"), /script-src 'self'/);
    assert.match(h.get("content-security-policy"), /frame-ancestors 'none'/);
    assert.equal(h.get("x-content-type-options"), "nosniff");
    assert.equal(h.get("x-frame-options"), "DENY");
    assert.equal(h.get("referrer-policy"), "same-origin");
    assert.equal(h.get("strict-transport-security"), null, "so em producao");
  });

  test("a pagina nao usa script nem manipulador inline (a politica os bloquearia)", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    for (const caminho of ["/", "/demandas/", "/agenda/", "/metricas/", "/projetos/", "/equipe/", "/demandas/novo/"]) {
      const { texto } = await n.get(caminho);
      assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(texto), `script inline em ${caminho}`);
      assert.ok(!/\son[a-z]+\s*=/.test(texto), `manipulador inline em ${caminho}`);
    }
  });

  test("Host forjado e recusado, e o valido passa (com porta, IPv6 e subdominio)", () => {
    const config = { hostsPermitidos: ["painel.zen.com.br", ".zen.com.br", "127.0.0.1"] };
    const passa = verificarHost(config);
    const tenta = (host) => {
      let seguiu = false;
      let status = null;
      const res = { status(s) { status = s; return this; }, type() { return this; }, send() { return this; } };
      passa({ headers: { host } }, res, () => { seguiu = true; });
      return { seguiu, status };
    };
    assert.equal(tenta("painel.zen.com.br").seguiu, true);
    assert.equal(tenta("PAINEL.zen.com.br:8443").seguiu, true);
    assert.equal(tenta("127.0.0.1:8000").seguiu, true);
    assert.equal(tenta("equipe.zen.com.br").seguiu, true, ".zen.com.br cobre subdominios");
    assert.equal(tenta("zen.com.br").seguiu, true);
    for (const ruim of ["site-do-mal.com", "painel.zen.com.br.site-do-mal.com", "", "zen.com.br.evil"]) {
      const r = tenta(ruim);
      assert.deepEqual([r.seguiu, r.status], [false, 400], ruim);
    }
  });

  test("estaticos servidos com versao no endereco", async () => {
    const n = app.navegador();
    const { texto } = await n.get("/contas/entrar/");
    const css = /href="(\/static\/css\/painel\.css\?v=[a-z0-9]+)"/.exec(texto)?.[1];
    assert.ok(css, "o CSS tem ?v=");
    const r = await n.get(css);
    assert.equal(r.status, 200);
    assert.match(r.cabecalhos.get("content-type"), /text\/css/);
  });
});

describe("permissoes", () => {
  const rotasDeEdicao = [
    ["GET", "/agenda/nova/"], ["GET", "/cadastro/projeto/novo/"],
    ["GET", "/cadastro/influenciador/novo/"], ["POST", "/canais/atualizar/"],
  ];
  const rotasDeAdministracao = [
    ["GET", "/administracao/"], ["GET", "/administracao/nova/"], ["POST", "/administracao/1/acesso/"],
  ];

  test("leitura: ve as telas, mas toda rota de edicao diz 403", async () => {
    const n = app.navegador();
    await n.entrar("leitor");
    for (const caminho of ["/", "/agenda/", "/demandas/", "/projetos/", "/metricas/", "/equipe/", "/conexoes/"]) {
      assert.equal((await n.get(caminho)).status, 200, caminho);
    }
    for (const [metodo, caminho] of rotasDeEdicao) {
      const r = metodo === "GET" ? await n.get(caminho) : await n.post(caminho);
      assert.equal(r.status, 403, `${metodo} ${caminho}`);
    }
    const tela = (await n.get("/demandas/")).texto;
    assert.ok(!tela.includes("Editar demanda"), "o botao de editar nem aparece");
    assert.match((await n.get("/")).texto, /Somente leitura/);
    // Os quadros das Demandas sao de cada conta: a Diretoria tem os dela e mexe neles.
    assert.equal((await n.get("/demandas/novo/")).status, 200, "a leitura cria o proprio quadro");
  });

  test("editor: edita o trabalho, mas nao entra na administracao", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    for (const [metodo, caminho] of rotasDeEdicao.filter(([, c]) => c !== "/canais/atualizar/")) {
      assert.equal((await n.get(caminho)).status, 200, `${metodo} ${caminho}`);
    }
    for (const [metodo, caminho] of rotasDeAdministracao) {
      const r = metodo === "GET" ? await n.get(caminho) : await n.post(caminho);
      assert.equal(r.status, 403, `${metodo} ${caminho}`);
    }
    assert.ok(!(await n.get("/")).texto.includes("/administracao/"), "o menu nem mostra");
  });

  test("administrador e superusuario entram na administracao", async () => {
    for (const quem of ["admin", "dono"]) {
      const n = app.navegador();
      await n.entrar(quem);
      assert.equal((await n.get("/administracao/")).status, 200, quem);
    }
  });
});
