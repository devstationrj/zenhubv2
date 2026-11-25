// Quem ja entrou neste navegador aparece na tela de entrar (17/11/2026):
// foto e nome na parte branca, em cima de um botao so.

import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import * as contas from "../backend/dominio/contas.js";
import { SENHA, subir } from "./apoio-web.js";

// Um PNG de 1x1, so para existir um arquivo de foto.
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");

let app;
let idThais;
before(async () => {
  app = await subir();
  idThais = await app.criarConta("thais", "Marketing", { pessoa: "Thais Editora" });
  await app.criarConta("caio", "Marketing", { pessoa: "Caio Souza" });
  await mkdir(path.join(app.config.pastaMidia, "equipe"), { recursive: true });
  await writeFile(path.join(app.config.pastaMidia, "equipe", "thais.png"), PNG);
  await app.banco.executar("UPDATE core_responsavel SET foto = ? WHERE usuario_id = ?", ["equipe/thais.png", idThais]);
});
after(() => app.encerrar());

describe("contas lembradas no navegador", () => {
  test("navegador novo ve a frase e o campo de usuario", async () => {
    const r = await app.navegador().get("/contas/entrar/");
    assert.match(r.texto, /tudo em um só lugar/);
    assert.doesNotMatch(r.texto, /login-pessoa/);
    assert.match(r.texto, /<span>Usuário<\/span>/);
  });

  test("depois de entrar e sair, a capa mostra foto, nome e Entrar, e so a senha e pedida", async () => {
    const n = app.navegador();
    await n.entrar("thais");
    await n.get("/");
    await n.post("/contas/sair/");
    n.cookies.delete("passes"); // como se as 24 horas do passe ja tivessem passado
    const r = await n.get("/contas/entrar/");
    assert.match(r.texto, /class="login-pessoa escolhida"/);
    assert.match(r.texto, new RegExp(`<img src="/contas/entrar/foto/${idThais}/"`));
    assert.match(r.texto, /<b>Thais Editora<\/b>/);
    assert.match(r.texto, /login-pessoa escolhida[^]{0,400}<b>Thais Editora<\/b>/);
    assert.doesNotMatch(r.texto, /<span>Usuário<\/span>/);
    assert.match(r.texto, /name="username" id="id_username" value="thais"/);

    // A foto abre sem login, mas so para quem tem a conta no cookie.
    const foto = await n.get(`/contas/entrar/foto/${idThais}/`);
    assert.equal(foto.status, 200);
    assert.match(foto.cabecalhos.get("content-type"), /image\/png/);
    assert.equal((await app.navegador().get(`/contas/entrar/foto/${idThais}/`)).status, 404);

    // Lembrar nao e entrar: sem a senha, nada abre; com a senha errada, a conta continua escolhida.
    assert.equal((await n.get("/demandas/")).status, 302);
    const errada = await n.post("/contas/entrar/", { username: "thais", password: "errada-errada", conta: idThais });
    assert.match(errada.texto, /não conferem/);
    assert.match(errada.texto, /login-pessoa escolhida[^]{0,400}<b>Thais Editora<\/b>/);
    assert.equal((await n.post("/contas/entrar/", { username: "thais", password: SENHA, conta: idThais })).local, "/");
  });

  test("duas pessoas no mesmo navegador: a mais recente primeiro, e da para escolher ou usar outra conta", async () => {
    const n = app.navegador();
    await n.entrar("thais");
    await n.get("/");
    await n.post("/contas/sair/");
    await n.entrar("caio");
    await n.get("/");
    await n.post("/contas/sair/");

    const r = await n.get("/contas/entrar/");
    assert.ok(r.texto.indexOf("<b>Caio Souza</b>") < r.texto.indexOf("<b>Thais Editora</b>"));
    assert.match(r.texto, /login-pessoa escolhida[^]{0,400}<b>Caio Souza<\/b>/);
    assert.match(r.texto, />CS<\/span>/); // sem foto, as iniciais

    const thais = await n.get(`/contas/entrar/?conta=${idThais}`);
    assert.match(thais.texto, /login-pessoa escolhida[^]{0,400}<b>Thais Editora<\/b>/);

    const outra = await n.get("/contas/entrar/?conta=outra");
    assert.match(outra.texto, /login-pessoas/);
    assert.match(outra.texto, /<span>Usuário<\/span>/);
  });

  test("a conta salva tem o botao Sair desta conta, com CSRF, e sem ninguem salvo ele nao aparece", async () => {
    const n = app.navegador();
    assert.doesNotMatch((await n.get("/contas/entrar/")).texto, /Sair desta conta/);
    await n.entrar("thais");
    await n.get("/");
    await n.post("/contas/sair/");
    const tela = (await n.get("/contas/entrar/")).texto;
    const form = /<form method="post" action="\/contas\/entrar\/esquecer\/" class="login-sair">([\s\S]*?)<\/form>/.exec(tela);
    assert.ok(form, "o formulario de sair da conta salva esta na tela");
    assert.match(form[1], /name="_csrf" value="[^"]+"/);
    assert.match(form[1], /name="conta" value="\d+"/);
    assert.match(form[1], /<button type="submit">Sair desta conta<\/button>/);
    const conta = /name="conta" value="(\d+)"/.exec(form[1])[1];
    assert.equal((await n.post("/contas/entrar/esquecer/", { conta })).status, 302);
    const depois = (await n.get("/contas/entrar/")).texto;
    assert.doesNotMatch(depois, /Sair desta conta/);
    assert.match(depois, /name="username" id="id_username"[^>]*required/, "volta a pedir o usuario");
    assert.doesNotMatch(depois, /entrar\/direto/, "o passe de 24 horas foi junto");
  });

  test("esquecer tira a conta deste navegador; conta bloqueada some sozinha", async () => {
    const n = app.navegador();
    await n.entrar("thais");
    await n.get("/");
    await n.post("/contas/sair/");
    await n.entrar("caio");
    await n.get("/");
    await n.post("/contas/sair/");

    await n.get("/contas/entrar/");
    assert.equal((await n.post("/contas/entrar/esquecer/", { conta: idThais }, { comCsrf: false })).status, 403);
    assert.equal((await n.post("/contas/entrar/esquecer/", { conta: idThais })).status, 302);
    let r = await n.get("/contas/entrar/");
    assert.doesNotMatch(r.texto, /Thais Editora/);
    assert.match(r.texto, /Caio Souza/);
    assert.equal((await n.get(`/contas/entrar/foto/${idThais}/`)).status, 404);

    await app.banco.executar("UPDATE auth_user SET is_active = ? WHERE username = ?", [0, "caio"]);
    r = await n.get("/contas/entrar/");
    assert.doesNotMatch(r.texto, /login-pessoa/);
    await app.banco.executar("UPDATE auth_user SET is_active = ? WHERE username = ?", [1, "caio"]);
  });

  test("cookie adulterado nao revela ninguem", async () => {
    const n = app.navegador();
    await n.entrar("caio");
    const valor = decodeURIComponent(n.cookies.get("lembradas"));
    n.cookies.delete("sessao");
    n.cookies.set("lembradas", encodeURIComponent(valor.replace(/^\d+/, String(idThais))));
    const r = await n.get("/contas/entrar/");
    assert.doesNotMatch(r.texto, /login-pessoa/);
    assert.equal((await n.get(`/contas/entrar/foto/${idThais}/`)).status, 404);
  });
});

describe("passe de 24 horas: entrar direto, sem senha", () => {
  const sairEVoltar = async (n, usuario = "thais") => {
    await n.entrar(usuario);
    await n.get("/");
    await n.post("/contas/sair/");
    return n.get("/contas/entrar/");
  };
  const direto = (n, conta = idThais, extra = {}) => n.post("/contas/entrar/direto/", { conta, ...extra });

  test("quem digitou a senha entra direto: sem campo de senha, um clique, e volta para onde ia", async () => {
    const n = app.navegador();
    const r = await sairEVoltar(n);
    assert.match(r.texto, /action="\/contas\/entrar\/direto\/"/);
    assert.match(r.texto, /login-pessoa escolhida[^]{0,400}<b>Thais Editora<\/b>/);
    assert.doesNotMatch(r.texto, /name="password"/);
    assert.doesNotMatch(r.texto, /data-login-react/);

    assert.equal((await direto(n, idThais, { next: "/agenda/" })).local, "/agenda/");
    assert.equal((await n.get("/")).status, 200);

    // "Sair" nao apaga o passe; o endereco de fora nunca e seguido.
    await n.post("/contas/sair/");
    await n.get("/contas/entrar/");
    assert.equal((await direto(n, idThais, { next: "https://outro-site.com/" })).local, "/");
  });

  test("pede CSRF, e navegador sem passe nao entra", async () => {
    const n = app.navegador();
    await sairEVoltar(n);
    assert.equal((await n.post("/contas/entrar/direto/", { conta: idThais }, { comCsrf: false })).status, 403);

    const outro = app.navegador();
    await outro.get("/contas/entrar/");
    assert.equal((await direto(outro)).local, "/contas/entrar/?conta=" + idThais);
    assert.equal((await outro.get("/demandas/")).status, 302);
  });

  test("passe vencido, adulterado ou de outra conta volta a pedir a senha", async () => {
    const conta = { id: idThais, hashDaSenha: (await app.banco.um("SELECT password FROM auth_user WHERE id = ?", [idThais])).password };
    const segredo = app.config.segredo;
    const n = app.navegador();
    await sairEVoltar(n);
    const bom = decodeURIComponent(n.cookies.get("passes"));

    const tentar = async (valor) => {
      n.cookies.set("passes", encodeURIComponent(valor));
      const tela = await n.get("/contas/entrar/");
      assert.match(tela.texto, /name="password"/, valor);
      assert.match((await direto(n)).local, /^\/contas\/entrar\/\?conta=/, valor);
      assert.equal((await n.get("/demandas/")).status, 302, valor);
      await n.get("/contas/entrar/");
    };
    await tentar(contas.selarPasse(conta, segredo, Date.now() - contas.DURACAO_DO_PASSE_MS - 1000)); // venceu
    await tentar(bom.replace(/:(\d+):/, (_, t) => `:${Number(t) + 86_400_000}:`)); // prazo esticado a mao
    await tentar(contas.selarPasse(conta, "outro-segredo-com-bem-mais-de-32-caracteres")); // outra chave
    const caio = await app.banco.um("SELECT id, password FROM auth_user WHERE username = ?", ["caio"]);
    await tentar(contas.selarPasse({ id: caio.id, hashDaSenha: caio.password }, segredo)); // passe do colega

    // E o passe de verdade continua valendo ate vencer.
    n.cookies.set("passes", encodeURIComponent(bom));
    await n.get("/contas/entrar/");
    assert.equal((await direto(n)).local, "/");
  });

  test("trocar a senha, bloquear a conta ou esquecer derrubam o passe", async () => {
    const n = app.navegador();
    await sairEVoltar(n);

    await app.banco.executar("UPDATE auth_user SET is_active = ? WHERE id = ?", [0, idThais]);
    assert.match((await direto(n)).local, /^\/contas\/entrar\//);
    assert.equal((await n.get("/demandas/")).status, 302);
    await app.banco.executar("UPDATE auth_user SET is_active = ? WHERE id = ?", [1, idThais]);

    await contas.definirSenha(app.banco, idThais, "Outra-Senha-2026!");
    const tela = await n.get("/contas/entrar/");
    assert.match(tela.texto, /name="password"/);
    assert.match((await direto(n)).local, /^\/contas\/entrar\//);
    await contas.definirSenha(app.banco, idThais, SENHA);

    const m = app.navegador();
    await sairEVoltar(m);
    await m.post("/contas/entrar/esquecer/", { conta: idThais });
    await m.get("/contas/entrar/");
    assert.match((await direto(m)).local, /^\/contas\/entrar\//);
    assert.equal((await m.get("/demandas/")).status, 302);
  });
});
