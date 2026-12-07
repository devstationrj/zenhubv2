// O que a revisao de seguranca de 20/10/2026 acrescentou: sessao anonima curta,
// nada guardado em cache, limite de tentativas que nao cresce sem fim (e vale
// tambem na troca da propria senha), login sem diferenciar maiuscula e o nome
// de usuario conferido tambem na Administracao.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { DURACAO_ANONIMA_MS } from "../backend/dominio/contas.js";
import { conferirSenha } from "../backend/dominio/senhas.js";
import { LimiteDeTentativas } from "../backend/web/seguranca.js";
import { SENHA, subir } from "./apoio-web.js";

let app;
before(async () => {
  app = await subir({ limiteDeLogin: new LimiteDeTentativas({ porConta: 3, porIp: 50 }) });
  await app.criarConta("admin", "Administracao");
  await app.criarConta("Thais", "Marketing");
});
after(() => app.encerrar());

describe("sessao de quem ainda nao entrou", () => {
  test("dura poucas horas, nao duas semanas (cada robo na tela de entrar cria uma linha)", async () => {
    const n = app.navegador();
    const r = await n.get("/contas/entrar/");
    const cookie = r.cabecalhos.getSetCookie().find((c) => c.startsWith("sessao="));
    assert.match(cookie, new RegExp(`Max-Age=${DURACAO_ANONIMA_MS / 1000}\\b`));

    const [linha] = await app.banco.consultar("SELECT expira_em FROM sessoes WHERE usuario_id IS NULL ORDER BY criada_em DESC LIMIT 1");
    const expira = new Date(`${String(linha.expira_em).replace(" ", "T")}Z`).getTime();
    assert.ok(expira - Date.now() <= DURACAO_ANONIMA_MS + 5_000, "expira em ate 2 horas");
    assert.ok(expira - Date.now() > DURACAO_ANONIMA_MS - 60_000);
  });

  test("ao entrar, a sessao passa a durar os 14 dias de sempre", async () => {
    const n = app.navegador();
    await n.entrar("admin");
    const cookie = [...n.cookies.keys()].find((k) => k.endsWith("sessao"));
    assert.ok(cookie);
    const [linha] = await app.banco.consultar("SELECT expira_em FROM sessoes WHERE usuario_id IS NOT NULL ORDER BY criada_em DESC LIMIT 1");
    const expira = new Date(`${String(linha.expira_em).replace(" ", "T")}Z`).getTime();
    assert.ok(expira - Date.now() > 13 * 86_400_000);
  });
});

describe("cabecalhos", () => {
  test("pagina, bloco e JSON saem com no-store; o estatico continua guardavel", async () => {
    const n = app.navegador();
    await n.entrar("admin");
    assert.equal((await n.get("/")).cabecalhos.get("cache-control"), "no-store");
    assert.equal((await n.get("/agenda/?parcial=principal")).cabecalhos.get("cache-control"), "no-store");
    const sem = await app.navegador().get("/agenda/?parcial=principal");
    assert.equal(sem.status, 401);
    assert.equal(sem.cabecalhos.get("cache-control"), "no-store");
    assert.match((await n.get("/static/css/painel.css")).cabecalhos.get("cache-control"), /max-age/);
    assert.equal((await n.get("/")).cabecalhos.get("cross-origin-resource-policy"), "same-origin");
  });
});

describe("limite de tentativas", () => {
  test("esquece as chaves que sairam da janela e respeita o teto", () => {
    const limite = new LimiteDeTentativas({ janelaMs: 1000, porConta: 3, porIp: 50, maxChaves: 10 });
    let agora = 1_000_000;
    for (let i = 0; i < 100; i++) limite.falhou(`10.0.0.${i}`, `robo${i}`, agora);
    // Cada falha grava duas chaves (IP e IP+conta): o teto e conferido antes delas entrarem.
    assert.ok(limite.tamanho <= 12, `teto respeitado: ${limite.tamanho}`);

    // Passada a janela, a proxima falha limpa o que sobrou de antes.
    agora += 2000;
    limite.falhou("10.0.0.200", "alguem", agora);
    assert.equal(limite.tamanho, 2);
    assert.equal(limite.bloqueado("10.0.0.99", "robo99", agora), false);
  });

  test("a troca da propria senha tambem conta: errar a atual varias vezes trava", async () => {
    await app.criarConta("cauteloso", "Marketing");
    const n = app.navegador();
    await n.entrar("cauteloso");
    assert.equal((await n.get("/contas/sessoes/")).status, 200);
    for (let i = 0; i < 3; i++) {
      const r = await n.post("/contas/senha/", { atual: "chute-errado", nova: "Nova-Senha-2026-x", repetir: "Nova-Senha-2026-x" });
      assert.match(r.texto, /A senha atual não confere/);
    }
    const travado = await n.post("/contas/senha/", { atual: SENHA, nova: "Nova-Senha-2026-x", repetir: "Nova-Senha-2026-x" });
    assert.equal(travado.status, 200);
    assert.match(travado.texto, /Muitas tentativas/);
    const guardada = (await app.banco.um("SELECT password FROM auth_user WHERE username = ?", ["cauteloso"])).password;
    assert.ok(await conferirSenha(SENHA, guardada), "a senha nao mudou");

    // E o mesmo contador da tela de entrar: a conta tambem fica barrada la, mesmo com a senha certa.
    assert.equal((await app.navegador().entrar("cauteloso")).status, 429);
  });
});

describe("nome de usuario", () => {
  test("entrar nao diferencia maiuscula de minuscula", async () => {
    assert.equal((await app.navegador().entrar("thais")).status, 302);
    assert.equal((await app.navegador().entrar("THAIS")).status, 302);
  });

  test("a Administracao recusa nome de usuario com espaco ou curto demais", async () => {
    const a = app.navegador();
    await a.entrar("admin");
    await a.get("/administracao/nova/");
    const r = await a.post("/administracao/nova/", {
      nome: "Pessoa Nova", area: "", usuario: "pessoa nova", email: "", senha: "Senha-Forte-2026!", nivel: "Marketing", ativo: "on",
    });
    assert.equal(r.status, 200);
    assert.match(r.texto, /sem espaço/);
    assert.equal(await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", ["Pessoa Nova"]), undefined);
  });
});
