// O React da tela de entrar: o servidor continua mandando o formulario pronto
// (funciona sem JavaScript), e o pacote gerado precisa estar em dia com o fonte.

import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { after, before, describe, test } from "node:test";

import { construir, PACOTES } from "../frontend/react/construir.mjs";
import { subir } from "./apoio-web.js";

let app;
before(async () => {
  app = await subir();
});
after(() => app.encerrar());

const semCr = (texto) => texto.replaceAll("\r\n", "\n");

describe("React na tela de entrar", () => {
  test("a pagina traz o formulario pronto, os dados para o React e o pacote — nada inline", async () => {
    const n = app.navegador();
    const { texto } = await n.get("/contas/entrar/?next=%2Fagenda%2F");
    assert.match(texto, /<div class="login-caixa" data-login-react data-acao="\/contas\/entrar\/" data-csrf="[^"]{20,}"/);
    assert.match(texto, /data-proximo="\/agenda\/"/);
    assert.match(texto, /<script src="\/static\/js\/login-react\.js[^"]*" defer><\/script>/);
    // o formulario do servidor continua la: e ele que vale sem JavaScript
    assert.match(texto, /<input type="password" name="password" id="id_password"/);
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(texto), "nenhum script inline (a CSP barraria)");
  });

  test("o erro de login vai para o React como texto escapado", async () => {
    const n = app.navegador();
    await n.get("/contas/entrar/");
    const r = await n.post("/contas/entrar/", { username: '"><b>x', password: "errada", next: "" });
    assert.match(r.texto, /data-erro="[^"<>]+"/);
    assert.ok(!r.texto.includes('"><b>x'));
  });

  test("o pacote e servido sem login e a politica de seguranca o aceita", async () => {
    const n = app.navegador();
    const pagina = await n.get("/contas/entrar/");
    assert.match(pagina.cabecalhos.get("content-security-policy"), /script-src 'self'/);
    const r = await n.get("/static/js/login-react.js");
    assert.equal(r.status, 200);
    assert.match(r.cabecalhos.get("content-type"), /javascript/);
    assert.ok(!/\beval\(|new Function\(/.test(r.texto), "sem eval: a CSP nao tem 'unsafe-eval'");
  });

  test("o pacote gerado esta em dia com o .jsx (se falhar: npm run build)", async () => {
    for (const pacote of PACOTES) {
      const resultado = await construir(pacote, { gravar: false });
      const gravado = await readFile(pacote.saida, "utf8");
      assert.equal(semCr(gravado), semCr(resultado.outputFiles[0].text), `${pacote.saida} esta velho — rode npm run build`);
    }
  });
});
