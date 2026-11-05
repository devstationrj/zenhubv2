// O enquadramento das imagens personalizadas (03/11/2026): foco e zoom por arquivo de
// media/, em core_ajusteimagem. A tela /imagens/ajustar/ abre para quem edita (e, nas
// capas do Mural, para quem publica), so para arquivos que existem; o mapa vai no <body>
// de toda pagina inteira, e o formulario de capa/foto leva o link para ajustar.

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import * as ajustes from "../backend/dominio/ajuste-imagem.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import { subir } from "./apoio-web.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");

let app;
let pasta;
let editor;  // Marketing: edita o trabalho -> ajusta qualquer imagem
let leitor;  // Diretoria, no Corporativo: so ajusta as capas do Mural
let capaDoAviso;
let capaDoProjeto;

async function salvar(quem, caminho, campos, capa = null) {
  await quem.get(caminho);
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  if (capa) form.set("capa", new Blob([capa], { type: "image/png" }), "capa.png");
  return quem.pedir(caminho, { metodo: "POST", corpo: form });
}
const ajustar = (quem, arquivo, dados, next = "/mural/") => quem.post("/imagens/ajustar/", { arquivo, next, foco_x: "50", foco_y: "50", zoom: "100", ...dados });

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-ajuste-"));
  app = await subir({ config: { pastaMidia: pasta } });
  await liberarAba(app.banco, "perfis", true);
  await app.criarConta("editor", "Marketing", { pessoa: "Edna Editora" });
  await app.criarConta("leitor", "Diretoria", { pessoa: "Leo Leitor" });
  const equipe = await app.equipeDeTeste("Marketing", ["editor", "leitor"]);
  editor = app.navegador(); await editor.entrar("editor");
  leitor = app.navegador(); await leitor.entrar("leitor");
  assert.equal((await salvar(leitor, "/mural/novo/", { titulo: "Com capa", texto: "x" }, PNG)).status, 302);
  capaDoAviso = (await app.banco.um("SELECT capa FROM core_aviso WHERE titulo = 'Com capa'")).capa;
  assert.equal((await salvar(editor, "/cadastro/projeto/novo/", { nome: "Projeto com capa", status: "andamento", progresso: "10", cor: "azul", borda: "fina", fonte: "padrao", descricao: "", equipe: String(equipe) }, PNG)).status, 302);
  capaDoProjeto = (await app.banco.um("SELECT capa FROM core_projeto WHERE nome = 'Projeto com capa'")).capa;
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("enquadramento das imagens", () => {
  test("o dominio valida caminho e regua, e o padrao (centro, sem zoom) apaga a linha", async () => {
    assert.equal(ajustes.caminhoValido("mural/2026/11/a.png"), true);
    assert.equal(ajustes.caminhoValido("../etc/passwd"), false);
    assert.equal(ajustes.caminhoValido("/mural/a.png"), false);
    assert.equal(ajustes.caminhoValido("mural"), false);
    assert.deepEqual(ajustes.ajusteValido({ foco_x: "30", foco_y: "70.4", zoom: "150" }), { foco_x: 30, foco_y: 70, zoom: 150 });
    assert.equal(ajustes.ajusteValido({ foco_x: "101", foco_y: "0", zoom: "100" }), null);
    assert.equal(ajustes.ajusteValido({ foco_x: "50", foco_y: "50", zoom: "99" }), null);
    assert.equal(ajustes.ajusteValido({ foco_x: "x", foco_y: "50", zoom: "100" }), null);
    await ajustes.salvar(app.banco, "x/a.png", { foco_x: 10, foco_y: 20, zoom: 120 });
    assert.deepEqual(await ajustes.todos(app.banco), { "x/a.png": [10, 20, 120] });
    await ajustes.salvar(app.banco, "x/a.png", { foco_x: 50, foco_y: 50, zoom: 100 });
    assert.deepEqual(await ajustes.todos(app.banco), {});
    assert.deepEqual(await ajustes.obter(app.banco, "x/a.png"), { arquivo: "x/a.png", foco_x: 50, foco_y: 50, zoom: 100 });
  });

  test("a tela abre so para imagens que existem, com o link no formulario e na folha do aviso", async () => {
    const t = (await editor.get(`/imagens/ajustar/?arquivo=${encodeURIComponent(capaDoProjeto)}&next=/projetos/`)).texto;
    assert.match(t, /data-ajuste-imagem data-zoom-minimo="100" data-zoom-maximo="250"/);
    assert.match(t, new RegExp(`<img src="/media/${capaDoProjeto}" alt="" draggable="false" data-ajuste-imagem-alvo>`));
    assert.match(t, /name="foco_x" min="0" max="100" value="50"/);
    assert.match(t, /name="next" value="\/projetos\/"/);
    assert.match(t, /<script src="\/static\/js\/ajuste-imagem\.js[^"]*" defer><\/script>/);
    assert.equal((await editor.get("/imagens/ajustar/?arquivo=mural/2026/11/nao-existe.png")).status, 404);
    assert.equal((await editor.get("/imagens/ajustar/?arquivo=../db.sqlite3")).status, 404);
    assert.equal((await editor.get("/imagens/ajustar/")).status, 404);
    // O endereco de volta so pode ser deste site.
    assert.match((await editor.get(`/imagens/ajustar/?arquivo=${encodeURIComponent(capaDoProjeto)}&next=https://fora.com/`)).texto, /name="next" value="\/"/);

    const projeto = (await app.banco.um("SELECT id FROM core_projeto WHERE nome = 'Projeto com capa'")).id;
    const formulario = (await editor.get(`/cadastro/projeto/${projeto}/editar/`)).texto;
    assert.ok(formulario.includes(`/imagens/ajustar/?arquivo=${encodeURIComponent(capaDoProjeto)}&amp;next=`), "o formulario leva o link de ajustar");
    assert.match(formulario, /ajustar o enquadramento<\/a>/);
    const aviso = (await app.banco.um("SELECT id FROM core_aviso WHERE titulo = 'Com capa'")).id;
    assert.match((await leitor.get(`/mural/${aviso}/`)).texto, /Ajustar a capa/);
    assert.ok(!(await editor.get(`/mural/${aviso}/`)).texto.includes("Ajustar a capa"), "quem nao mexe no aviso nao ve o botao");
  });

  test("quem edita ajusta qualquer imagem; quem so publica no Mural ajusta so as capas dele; o mapa vai no body", async () => {
    await editor.get("/projetos/");
    assert.equal((await ajustar(editor, capaDoProjeto, { foco_x: "20", foco_y: "80", zoom: "140" }, "/projetos/")).status, 302);
    assert.deepEqual(await ajustes.obter(app.banco, capaDoProjeto), { arquivo: capaDoProjeto, foco_x: 20, foco_y: 80, zoom: 140 });
    const r = await ajustar(editor, capaDoProjeto, { foco_x: "20", foco_y: "80", zoom: "140" }, "https://fora.com/");
    assert.equal(r.status, 302);
    assert.equal(r.local, "/", "volta so para este site");

    await leitor.get("/mural/");
    assert.equal((await ajustar(leitor, capaDoProjeto, { foco_x: "10" })).status, 403, "a Diretoria nao mexe na capa do projeto");
    assert.equal((await leitor.get(`/imagens/ajustar/?arquivo=${encodeURIComponent(capaDoProjeto)}`)).status, 403);
    assert.equal((await ajustar(leitor, capaDoAviso, { foco_x: "90", foco_y: "10", zoom: "100" })).status, 302, "mas ajusta a capa do Mural, porque publica nele");
    assert.equal((await ajustar(leitor, capaDoAviso, { foco_x: "90", foco_y: "10", zoom: "300" })).status, 400, "fora da regua");
    assert.equal((await ajustar(leitor, capaDoAviso, { foco_x: "90", foco_y: "10", zoom: "100" }, "/mural/")).status, 302);
    assert.equal((await leitor.post("/imagens/ajustar/", { arquivo: capaDoAviso, foco_x: "1", foco_y: "1", zoom: "100" }, { comCsrf: false })).status, 403, "CSRF");

    // Toda pagina inteira leva o mapa no body, escapado; o bloco vivo nao.
    const pagina = (await leitor.get("/mural/")).texto;
    assert.match(pagina, new RegExp(`<body [^>]*data-ajustes="\\{[^"]*${capaDoAviso.replace(/[./]/g, (c) => `\\${c}`)}&quot;:\\[90,10,100\\]`));
    assert.match(pagina, /<script src="\/static\/js\/enquadramento\.js[^"]*" defer><\/script>/);
    assert.ok(!(await leitor.get("/mural/?parcial=principal")).texto.includes("data-ajustes"));
    assert.ok(!(await app.navegador().get("/contas/entrar/")).texto.includes("data-ajustes"), "sem login, sem mapa");

    // Voltar ao centro sem zoom limpa a linha, e o body deixa de levar essa imagem.
    assert.equal((await ajustar(editor, capaDoProjeto, { foco_x: "50", foco_y: "50", zoom: "100" }, "/projetos/")).status, 302);
    assert.ok(!(await editor.get("/projetos/")).texto.includes(capaDoProjeto + "&quot;:["));
  });
});
