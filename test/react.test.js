// O React da tela de entrar: o servidor continua mandando o formulario pronto
// (funciona sem JavaScript), e o pacote gerado precisa estar em dia com o fonte.

import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { construir, PACOTES } from "../frontend/fonte/construir.mjs";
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

  // Cada ilha embutia a propria copia do React (uns 190 KB): as Metricas e o Mural baixavam
  // duas. Agora o React vai num pacote so (base.jsx), que precisa entrar antes das ilhas.
  test("o React vai uma vez so: nenhuma ilha embute a propria copia, e o pacote base vem antes de cada uma", async () => {
    const ilhas = PACOTES.filter((pacote) => !pacote.base);
    assert.equal(PACOTES.length - ilhas.length, 1, "um pacote base");
    for (const pacote of ilhas) {
      const texto = await readFile(pacote.saida, "utf8");
      assert.ok(texto.length < 60_000, `${path.basename(pacote.saida)} com ${texto.length} bytes: embutiu o React?`);
      assert.match(texto, /__zenReact/, `${path.basename(pacote.saida)} le o React do pacote base`);
    }
    const pasta = new URL("../frontend/templates/", import.meta.url);
    let conferidos = 0;
    for (const nome of await readdir(pasta, { recursive: true })) {
      if (!nome.endsWith(".html")) continue;
      const html = (await readFile(new URL(nome.replaceAll("\\", "/"), pasta), "utf8")).replace(/\{#[\s\S]*?#\}/g, "");
      const base = html.indexOf("estatico('js/base-react.js')");
      for (const [, ilha] of html.matchAll(/estatico\('js\/(?!base-)([a-z-]+-react\.js)'\)/g)) {
        conferidos++;
        assert.ok(base >= 0 && base < html.indexOf(`estatico('js/${ilha}')`), `${nome}: base-react.js precisa vir antes de ${ilha}`);
      }
    }
    assert.equal(conferidos, ilhas.length, "cada ilha e carregada em um template");
  });
});

describe("React nos botoes de adicionar, editar e excluir", () => {
  let n;
  before(async () => {
    await app.criarConta("editora", "Marketing");
    n = app.navegador();
    await n.entrar("editora");
  });

  test("toda tela logada carrega o pacote, e o botao vem pronto para quem nao tem JavaScript", async () => {
    const texto = (await n.get("/projetos/")).texto.replace(/\s+/g, " ");
    assert.match(texto, /<script src="\/static\/js\/acoes-react\.js[^"]*" defer><\/script>/);
    // sem JavaScript continua um link comum para a pagina do formulario
    assert.match(texto, /<a class="btn primary acao acao-adicionar" href="\/cadastro\/projeto\/novo\/" data-acao="adicionar" data-rotulo="Novo projeto"/);
    assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(texto), "nenhum script inline (a CSP barraria)");
  });

  test("excluir leva a pergunta e o que acontece; sem JavaScript, cai na pagina de confirmacao", async () => {
    await n.get("/agenda/nova/");
    await n.post("/agenda/nova/", { titulo: 'Live "especial" <b>', data: "2026-10-07", tipo: "live", visibilidade: "todos" });
    const id = (await app.banco.um("SELECT id FROM core_itemagenda ORDER BY id DESC")).id;
    const t = (await n.get(`/agenda/${id}/`)).texto.replace(/\s+/g, " ");
    const botao = /<a class="btn tiny ghost acao acao-excluir" href="([^"]+)" data-acao="excluir" data-rotulo="Excluir" data-confirmar-titulo="([^"]+)" data-confirmar-texto="[^"]+"/.exec(t);
    assert.ok(botao, "o botao de excluir com a pergunta");
    assert.equal(botao[1], `/agenda/${id}/excluir/`);
    assert.equal(botao[2], "Excluir “Live &quot;especial&quot; &lt;b&gt;” da agenda?", "o titulo do item vem escapado no atributo");
    assert.match((await n.get(botao[1])).texto, /Excluir mesmo assim/);
  });

  test("o pacote dos botoes e servido e nao usa eval", async () => {
    const r = await n.get("/static/js/acoes-react.js");
    assert.equal(r.status, 200);
    assert.ok(!/\beval\(|new Function\(/.test(r.texto));
  });
});
