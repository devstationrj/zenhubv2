// A arte da demanda: o que aceita, o que recusa, onde guarda e quem enxerga.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import * as repo from "../src/dominio/repositorio.js";
import { subir } from "./apoio-web.js";

// Um PNG de 1x1 pixel de verdade.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==",
  "base64",
);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(40)]);
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.alloc(4), Buffer.from("WEBP"), Buffer.alloc(40)]);

let app;
let pasta;
let editor;

const arquivosNaPasta = (dir = pasta) =>
  existsSync(dir)
    ? readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory() ? arquivosNaPasta(path.join(dir, e.name)) : [path.join(dir, e.name)])
    : [];

const campos = (extra = {}) => ({ titulo: "Peca com arte", canal: "", etapa: "backlog", prioridade: "media", prazo: "", responsavel: "", projeto: "", observacoes: "", ...extra });
const imagemDe = async (id) => (await app.banco.um("SELECT imagem FROM core_demanda WHERE id = ?", [id])).imagem;

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-midia-"));
  app = await subir({ config: { pastaMidia: pasta } });
  await app.criarConta("editor", "Marketing");
  await app.criarConta("leitor", "Diretoria");
  editor = app.navegador();
  await editor.entrar("editor");
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("enviar a arte", () => {
  test("PNG, JPEG, GIF e WebP sao aceitos e guardados com nome novo, sem confiar no nome do arquivo", async () => {
    for (const [buffer, ext] of [[PNG, "png"], [JPG, "jpg"], [GIF, "gif"], [WEBP, "webp"]]) {
      await editor.get("/demandas/nova/");
      const r = await editor.postArquivo("/demandas/nova/", campos({ titulo: `Arte ${ext}` }), { buffer, nome: "../../etc/passwd.exe", tipo: "application/x-msdownload" });
      assert.equal(r.status, 302, ext);
      const caminho = await imagemDe((await app.banco.um("SELECT id FROM core_demanda WHERE titulo = ?", [`Arte ${ext}`])).id);
      assert.match(caminho, new RegExp(`^demandas/\\d{4}/\\d{2}/[0-9a-f-]{36}\\.${ext}$`), "nome novo, extensao pelo conteudo");
      assert.ok(existsSync(path.join(pasta, caminho)));
      assert.ok(!caminho.includes("passwd") && !caminho.includes(".exe"));
    }
  });

  test("quem tem a arte a ve ampliada no detalhe e em miniatura no quadro", async () => {
    const d = await app.banco.um("SELECT id, imagem FROM core_demanda WHERE titulo = 'Arte png'");
    assert.match((await editor.get(`/demandas/${d.id}/`)).texto, new RegExp(`<img src="/media/${d.imagem.replace(/\//g, "\\/")}"`));
    assert.match((await editor.get("/demandas/")).texto, /card-tem-arte/);
  });

  test("nao e imagem: texto renomeado, HTML, SVG e arquivo vazio sao recusados", async () => {
    const recusados = [
      ["texto disfarcado", Buffer.from("isto nao e uma imagem, so tem nome de imagem"), "foto.png", "image/png"],
      ["HTML", Buffer.from("<html><script>alert(1)</script></html>"), "x.png", "image/png"],
      ["SVG (pode carregar script)", Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), "x.svg", "image/svg+xml"],
      ["PHP com cabecalho de GIF no meio", Buffer.from("<?php system($_GET['c']); ?>GIF89a"), "x.gif", "image/gif"],
    ];
    const antes = arquivosNaPasta().length;
    for (const [rotulo, buffer, nome, tipo] of recusados) {
      await editor.get("/demandas/nova/");
      const r = await editor.postArquivo("/demandas/nova/", campos({ titulo: `Falsa ${rotulo}` }), { buffer, nome, tipo });
      assert.equal(r.status, 200, rotulo);
      assert.match(r.texto, /Envie uma imagem PNG, JPEG, GIF ou WebP\./, rotulo);
    }
    assert.equal(arquivosNaPasta().length, antes, "nada foi para o disco");
    assert.equal((await app.banco.consultar("SELECT id FROM core_demanda WHERE titulo LIKE 'Falsa%'")).length, 0);
  });

  test("passando de 8 MB e recusado sem guardar nada — e o servidor segue de pe", async () => {
    const grande = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024 + 1024)]);
    const antes = arquivosNaPasta().length;
    await editor.get("/demandas/nova/");
    const r = await editor.postArquivo("/demandas/nova/", campos({ titulo: "Gigante" }), { buffer: grande, nome: "gigante.png" });
    assert.equal(r.status, 200);
    assert.match(r.texto, /A imagem passa de 8 MB\./);
    assert.equal(arquivosNaPasta().length, antes);
    assert.equal((await editor.get("/")).status, 200);
  });

  test("os outros erros do formulario nao deixam arte orfa no disco", async () => {
    const antes = arquivosNaPasta().length;
    await editor.get("/demandas/nova/");
    const r = await editor.postArquivo("/demandas/nova/", campos({ titulo: "" }), { buffer: PNG });
    assert.equal(r.status, 200);
    assert.match(r.texto, /Este campo é obrigatório/);
    assert.equal(arquivosNaPasta().length, antes);
  });

  test("um campo de arquivo que nao e a arte e ignorado", async () => {
    await editor.get("/demandas/nova/");
    const form = new FormData();
    form.set("_csrf", editor.csrf);
    for (const [k, v] of Object.entries(campos({ titulo: "Arquivo esperto" }))) form.set(k, v);
    form.set("outro", new Blob([PNG]), "outro.png");
    const antes = arquivosNaPasta().length;
    const r = await editor.pedir("/demandas/nova/", { metodo: "POST", corpo: form });
    assert.equal(r.status, 302);
    assert.equal(arquivosNaPasta().length, antes);
  });
});

describe("trocar e tirar a arte", () => {
  let id;
  before(async () => {
    id = await repo.inserir(app.banco, "demanda", { titulo: "Para trocar", etapa: "backlog", observacoes: "" });
    await editor.get(`/demandas/${id}/editar/`);
    await editor.postArquivo(`/demandas/${id}/editar/`, campos({ titulo: "Para trocar" }), { buffer: PNG });
  });

  test("editar sem escolher arquivo mantem a arte que ja existe", async () => {
    const antes = await imagemDe(id);
    assert.ok(antes);
    await editor.get(`/demandas/${id}/editar/`);
    await editor.postArquivo(`/demandas/${id}/editar/`, campos({ titulo: "Para trocar", observacoes: "so o texto" }), null);
    assert.equal(await imagemDe(id), antes);
    assert.ok(existsSync(path.join(pasta, antes)));
  });

  test("a tela de editar mostra a arte atual e a opcao de remover", async () => {
    const t = (await editor.get(`/demandas/${id}/editar/`)).texto;
    assert.match(t, /Arte atual: <a href="\/media\//);
    assert.match(t, /name="imagem-limpar"/);
  });

  test("enviar outra troca a arte e apaga o arquivo antigo do disco", async () => {
    const antiga = await imagemDe(id);
    await editor.get(`/demandas/${id}/editar/`);
    await editor.postArquivo(`/demandas/${id}/editar/`, campos({ titulo: "Para trocar" }), { buffer: JPG });
    const nova = await imagemDe(id);
    assert.notEqual(nova, antiga);
    assert.ok(nova.endsWith(".jpg"));
    assert.equal(existsSync(path.join(pasta, antiga)), false, "o arquivo antigo foi removido");
    assert.ok(existsSync(path.join(pasta, nova)));
  });

  test("marcar 'remover' tira a arte e apaga o arquivo", async () => {
    const atual = await imagemDe(id);
    await editor.get(`/demandas/${id}/editar/`);
    await editor.postArquivo(`/demandas/${id}/editar/`, campos({ titulo: "Para trocar", "imagem-limpar": "on" }), null);
    assert.equal(await imagemDe(id), "");
    assert.equal(existsSync(path.join(pasta, atual)), false);
  });

  test("uma troca recusada por conflito de edicao nao deixa arte orfa", async () => {
    const outra = app.navegador();
    await outra.entrar("editor");
    const versao = /name="versao" value="([^"]+)"/.exec((await editor.get(`/demandas/${id}/editar/`)).texto)[1];
    await repo.atualizar(app.banco, "demanda", id, { observacoes: "mudou no meio" }); // outra pessoa gravou
    const antes = arquivosNaPasta().length;
    const r = await editor.postArquivo(`/demandas/${id}/editar/`, campos({ titulo: "Para trocar", versao }), { buffer: GIF });
    assert.match(r.texto, /Não salvei\./);
    assert.equal(arquivosNaPasta().length, antes);
  });

  test("excluir a demanda leva a arte junto", async () => {
    await editor.get(`/demandas/${id}/editar/`);
    await editor.postArquivo(`/demandas/${id}/editar/`, campos({ titulo: "Para trocar" }), { buffer: WEBP });
    const arte = await imagemDe(id);
    assert.ok(existsSync(path.join(pasta, arte)));
    await editor.get(`/demandas/${id}/excluir/`);
    await editor.post(`/demandas/${id}/excluir/`);
    assert.equal(existsSync(path.join(pasta, arte)), false);
  });
});

describe("quem enxerga as artes", () => {
  let caminho;
  before(async () => {
    const d = await app.banco.um("SELECT imagem FROM core_demanda WHERE titulo = 'Arte png'");
    caminho = `/media/${d.imagem}`;
  });

  test("logado ve a arte, com o tipo certo e sem deixar o navegador adivinhar", async () => {
    const r = await editor.get(caminho);
    assert.equal(r.status, 200);
    assert.equal(r.cabecalhos.get("content-type"), "image/png");
    assert.equal(r.cabecalhos.get("x-content-type-options"), "nosniff");
    assert.match(r.cabecalhos.get("cache-control"), /private/);

    const leitor = app.navegador();
    await leitor.entrar("leitor");
    assert.equal((await leitor.get(caminho)).status, 200, "Diretoria tambem ve");
  });

  test("visitante nao ve: nao ha link publico para as artes", async () => {
    const r = await app.navegador().get(caminho);
    assert.equal(r.status, 302);
    assert.match(r.local, /^\/contas\/entrar\//);
  });

  test("nao sai da pasta de midia: nem ../, nem barra invertida, nem arquivo oculto, nem o banco", async () => {
    for (const ruim of ["/media/../db.sqlite3", "/media/%2e%2e/package.json", "/media/..%2fpackage.json", "/media/%2e%2e%5cpackage.json", "/media/demandas/../../.env", "/media/.env", "/media/nao-existe.png"]) {
      const r = await editor.get(ruim);
      assert.ok([403, 404].includes(r.status), `${ruim} -> ${r.status}`);
      assert.ok(!r.texto.includes("central-zen"), `${ruim} vazou conteudo`);
    }
  });

  test("a pasta some do disco quando ninguem grava nela (sanidade do teste)", async () => {
    assert.ok(statSync(pasta).isDirectory());
  });
});
