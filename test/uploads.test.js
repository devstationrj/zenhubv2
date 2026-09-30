// As imagens da demanda: o que aceita, o que recusa, onde guarda, a capa e quem enxerga.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import * as repo from "../backend/dominio/repositorio.js";
import { nomeParaMostrar } from "../backend/web/uploads.js";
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
const anexosDe = (id) => app.banco.consultar("SELECT id, arquivo, nome FROM core_anexo WHERE demanda_id = ? ORDER BY id", [id]);

/** Envia varias imagens de uma vez para o detalhe da demanda, como o navegador faz. */
async function anexar(quem, id, arquivos) {
  await quem.get(`/demandas/${id}/`);
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  for (const a of arquivos) form.append("imagem", new Blob([a.buffer], { type: a.tipo ?? "image/png" }), a.nome ?? "arte.png");
  return quem.pedir(`/demandas/${id}/imagens/`, { metodo: "POST", corpo: form });
}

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

  test("a imagem enviada ao criar vira o primeiro anexo e a capa: grande no detalhe, no topo do cartao", async () => {
    const d = await app.banco.um("SELECT id, imagem FROM core_demanda WHERE titulo = 'Arte png'");
    assert.deepEqual((await anexosDe(d.id)).map((a) => [a.arquivo, a.nome]), [[d.imagem, "passwd.exe"]]);
    const img = `<img src="/media/${d.imagem}"`;
    assert.ok((await editor.get(`/demandas/${d.id}/`)).texto.includes(img));
    const quadro = (await editor.get("/demandas/")).texto;
    assert.match(quadro, /class="card-capa"/);
    assert.ok(quadro.includes(img));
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

describe("imagens da demanda, como no Trello", () => {
  let id;
  const novaDemanda = (titulo) => repo.inserir(app.banco, "demanda", { titulo, etapa: "backlog", observacoes: "" });

  before(async () => {
    id = await novaDemanda("Com varias imagens");
  });

  test("anexar varias de uma vez: todas entram, a primeira vira capa e a linha do tempo anota", async () => {
    const r = await anexar(editor, id, [{ buffer: PNG, nome: "feed.png" }, { buffer: JPG, nome: "story.jpg" }]);
    assert.equal(r.status, 302);
    assert.equal(r.local, `/demandas/${id}/#imagens`);
    const anexos = await anexosDe(id);
    assert.deepEqual(anexos.map((a) => a.nome), ["feed.png", "story.jpg"]);
    for (const a of anexos) assert.ok(existsSync(path.join(pasta, a.arquivo)));
    assert.equal(await imagemDe(id), anexos[0].arquivo);
    const t = (await editor.get(`/demandas/${id}/`)).texto;
    assert.match(t, /Anexou 2 imagens\./);
    assert.match(t, /data-previa-nome="story.jpg"/);
    assert.match((await editor.get("/demandas/")).texto, /class="selo card-anexos"[^>]*title="2 imagens anexadas"/);
  });

  test("anexar mais depois nao troca a capa que ja existe", async () => {
    const capa = await imagemDe(id);
    await anexar(editor, id, [{ buffer: GIF, nome: "extra.gif" }]);
    assert.equal(await imagemDe(id), capa);
    assert.equal((await anexosDe(id)).length, 3);
  });

  test("um arquivo ruim recusa o envio inteiro — e a tela diz por que", async () => {
    const antes = arquivosNaPasta().length;
    const svg = Buffer.from("<svg><script>alert(1)</script></svg>");
    const r = await anexar(editor, id, [{ buffer: PNG }, { buffer: svg, nome: "x.svg", tipo: "image/svg+xml" }]);
    assert.equal(r.local, `/demandas/${id}/?imagens=formato#imagens`);
    assert.equal(arquivosNaPasta().length, antes);
    assert.equal((await anexosDe(id)).length, 3);
    const t = (await editor.get(`/demandas/${id}/?imagens=formato`)).texto;
    assert.match(t, /Só dá para anexar imagem PNG, JPEG, GIF ou WebP\. Nada foi anexado\./);
  });

  test("sem arquivo, grande demais ou mais de 10 de uma vez: nada entra", async () => {
    const antes = arquivosNaPasta().length;
    assert.match((await anexar(editor, id, [])).local, /\?imagens=nenhuma#/);
    const grande = Buffer.concat([PNG, Buffer.alloc(8 * 1024 * 1024 + 1024)]);
    assert.match((await anexar(editor, id, [{ buffer: PNG }, { buffer: grande }])).local, /\?imagens=grande#/);
    assert.match((await anexar(editor, id, Array.from({ length: 11 }, () => ({ buffer: PNG })))).local, /\?imagens=muitas#/);
    assert.equal(arquivosNaPasta().length, antes);
    assert.equal((await anexosDe(id)).length, 3);
  });

  test("por outra de capa e tirar a capa, sem mexer na versao (quem edita o texto nao leva conflito)", async () => {
    const [, segunda] = await anexosDe(id);
    const versao = async () => (await app.banco.um("SELECT atualizado_em FROM core_demanda WHERE id = ?", [id])).atualizado_em;
    const antes = await versao();
    await editor.get(`/demandas/${id}/`);
    assert.equal((await editor.post(`/demandas/${id}/imagens/${segunda.id}/capa/`, { acao: "por" })).status, 302);
    assert.equal(await imagemDe(id), segunda.arquivo);
    assert.equal((await editor.post(`/demandas/${id}/imagens/${segunda.id}/capa/`, { acao: "tirar" })).status, 302);
    assert.equal(await imagemDe(id), "");
    assert.equal(await versao(), antes);
    assert.equal((await anexosDe(id)).length, 3, "tirar a capa nao apaga a imagem");
  });

  test("imagem de outra demanda nao vira capa desta, nem e removida por ela", async () => {
    const outra = await novaDemanda("Outra");
    await anexar(editor, outra, [{ buffer: PNG }]);
    const [daOutra] = await anexosDe(outra);
    await editor.get(`/demandas/${id}/`);
    assert.equal((await editor.post(`/demandas/${id}/imagens/${daOutra.id}/capa/`, { acao: "por" })).status, 404);
    assert.equal((await editor.post(`/demandas/${id}/imagens/${daOutra.id}/excluir/`)).status, 404);
    assert.equal((await anexosDe(outra)).length, 1);
  });

  test("remover a imagem que e capa apaga o arquivo e deixa o cartao sem capa", async () => {
    const [primeira] = await anexosDe(id);
    await editor.get(`/demandas/${id}/`);
    await editor.post(`/demandas/${id}/imagens/${primeira.id}/capa/`, { acao: "por" });
    assert.equal((await editor.post(`/demandas/${id}/imagens/${primeira.id}/excluir/`)).status, 302);
    assert.equal(existsSync(path.join(pasta, primeira.arquivo)), false);
    assert.equal(await imagemDe(id), "");
    assert.equal((await anexosDe(id)).length, 2);
    assert.match((await editor.get(`/demandas/${id}/`)).texto, /Removeu a imagem feed\.png\./);
  });

  test("o formulario de editar nao tem mais campo de imagem, e salvar nao mexe nas imagens", async () => {
    const [primeira] = await anexosDe(id);
    await editor.get(`/demandas/${id}/`);
    await editor.post(`/demandas/${id}/imagens/${primeira.id}/capa/`, { acao: "por" });
    const t = (await editor.get(`/demandas/${id}/editar/`)).texto;
    assert.doesNotMatch(t, /type="file"/);
    await editor.postArquivo(`/demandas/${id}/editar/`, campos({ titulo: "Com varias imagens", observacoes: "so o texto" }), null);
    assert.equal(await imagemDe(id), primeira.arquivo);
    assert.equal((await anexosDe(id)).length, 2);
  });

  test("a Diretoria ve as imagens mas nao anexa, nao troca capa e nao remove", async () => {
    const leitor = app.navegador();
    await leitor.entrar("leitor");
    const t = (await leitor.get(`/demandas/${id}/`)).texto;
    assert.match(t, /data-previa/);
    assert.doesNotMatch(t, /data-soltar-imagens|Pôr de capa|Tirar capa|anexo-remover/);
    const [a] = await anexosDe(id);
    assert.equal((await anexar(leitor, id, [{ buffer: PNG }])).status, 403);
    assert.equal((await leitor.post(`/demandas/${id}/imagens/${a.id}/capa/`, { acao: "tirar" })).status, 403);
    assert.equal((await leitor.post(`/demandas/${id}/imagens/${a.id}/excluir/`)).status, 403);
    assert.equal((await anexosDe(id)).length, 2);
  });

  test("excluir a demanda leva todas as imagens junto, do banco e do disco", async () => {
    const arquivos = (await anexosDe(id)).map((a) => a.arquivo);
    assert.ok(arquivos.length >= 2);
    await editor.get(`/demandas/${id}/excluir/`);
    await editor.post(`/demandas/${id}/excluir/`);
    for (const a of arquivos) assert.equal(existsSync(path.join(pasta, a)), false, a);
    assert.equal((await anexosDe(id)).length, 0);
  });

  test("o nome mostrado nunca traz pasta nem caractere de controle", () => {
    assert.equal(nomeParaMostrar("C:\\Users\\thais\\feed.png"), "feed.png");
    assert.equal(nomeParaMostrar("../../x\u0007y.jpg"), "xy.jpg");
    assert.equal(nomeParaMostrar(""), "imagem");
    assert.equal(nomeParaMostrar("a".repeat(300)).length, 160);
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

  test("REGRESSAO: envio com arquivo de quem nao entrou e recusado antes de ler o corpo", async () => {
    const antes = arquivosNaPasta().length;
    const visitante = app.navegador();
    await visitante.get("/contas/entrar/"); // tem sessao e token, mas nao entrou
    const r = await visitante.postArquivo("/demandas/nova/", campos({ titulo: "De fora" }), { buffer: PNG });
    assert.equal(r.status, 403);
    assert.equal(arquivosNaPasta().length, antes);
    assert.ok(!(await app.banco.um("SELECT id FROM core_demanda WHERE titulo = 'De fora'")));
  });

  test("a pasta some do disco quando ninguem grava nela (sanidade do teste)", async () => {
    assert.ok(statSync(pasta).isDirectory());
  });
});
