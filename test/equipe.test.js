// A tela Equipe: a foto de cada pessoa (entra, troca, sai) e o lugar do lider no topo.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { subir } from "./apoio-web.js";

// Um PNG de 1x1 pixel de verdade.
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==",
  "base64",
);
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);

let app;
let pasta;
let editor;
let leitor;

const pessoa = (nome) => app.banco.um("SELECT * FROM core_responsavel WHERE nome = ?", [nome]);

/** Envia o formulario de pessoa como o navegador: campos e, se houver, a foto. */
async function salvar(quem, caminho, campos, foto = null) {
  await quem.get(caminho);
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  if (foto) form.set("foto", new Blob([foto], { type: "image/png" }), "retrato.png");
  return quem.pedir(caminho, { metodo: "POST", corpo: form });
}

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-equipe-"));
  app = await subir({ config: { pastaMidia: pasta } });
  await app.criarConta("editor", "Marketing");
  await app.criarConta("leitor", "Diretoria");
  editor = app.navegador();
  await editor.entrar("editor");
  leitor = app.navegador();
  await leitor.entrar("leitor");
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("foto da pessoa", () => {
  test("sem foto, o cartao mostra as iniciais no lugar dela", async () => {
    assert.equal((await salvar(editor, "/cadastro/responsavel/novo/", { nome: "Thais", area: "Design", ativo: "on" })).status, 302);
    assert.equal((await pessoa("Thais")).foto, "");
    const t = (await leitor.get("/equipe/")).texto;
    assert.match(t, /<span class="pessoa-foto sem-foto" aria-hidden="true">TH<\/span>/);
  });

  test("a foto enviada ao criar vai para media/equipe e aparece no cartao — tambem para a Diretoria", async () => {
    assert.equal((await salvar(editor, "/cadastro/responsavel/novo/", { nome: "Matsui", area: "", ativo: "on" }, PNG)).status, 302);
    const { foto } = await pessoa("Matsui");
    assert.match(foto, /^equipe\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    assert.ok(existsSync(path.join(pasta, foto)));
    const t = (await leitor.get("/equipe/")).texto;
    assert.ok(t.includes(`<img class="pessoa-foto" src="/media/${foto}" alt="Foto de Matsui"`));
    assert.equal((await leitor.get(`/media/${foto}`)).status, 200);
  });

  test("editar sem mexer na foto deixa a foto como esta", async () => {
    const antes = await pessoa("Matsui");
    const r = await salvar(editor, `/cadastro/responsavel/${antes.id}/editar/`, { nome: "Matsui", area: "Vídeo", ativo: "on" });
    assert.equal(r.status, 302);
    const depois = await pessoa("Matsui");
    assert.equal(depois.area, "Vídeo");
    assert.equal(depois.foto, antes.foto);
    assert.ok(existsSync(path.join(pasta, depois.foto)));
  });

  test("trocar a foto apaga a antiga do disco; arquivo que nao e imagem e recusado e nada muda", async () => {
    const antes = await pessoa("Matsui");
    const caminho = `/cadastro/responsavel/${antes.id}/editar/`;

    const ruim = await salvar(editor, caminho, { nome: "Matsui", area: "Vídeo", ativo: "on" }, Buffer.from("<svg onload=alert(1)>"));
    assert.equal(ruim.status, 200);
    assert.match(ruim.texto, /Envie uma imagem PNG, JPEG, GIF ou WebP\./);
    assert.equal((await pessoa("Matsui")).foto, antes.foto);

    assert.equal((await salvar(editor, caminho, { nome: "Matsui", area: "Vídeo", ativo: "on" }, JPG)).status, 302);
    const depois = await pessoa("Matsui");
    assert.match(depois.foto, /\.jpg$/);
    assert.ok(existsSync(path.join(pasta, depois.foto)));
    assert.ok(!existsSync(path.join(pasta, antes.foto)), "a antiga saiu do disco");
  });

  test("'remover a imagem atual' tira a foto e o arquivo", async () => {
    const antes = await pessoa("Matsui");
    const r = await salvar(editor, `/cadastro/responsavel/${antes.id}/editar/`, { nome: "Matsui", area: "Vídeo", ativo: "on", "foto-limpar": "on" });
    assert.equal(r.status, 302);
    assert.equal((await pessoa("Matsui")).foto, "");
    assert.ok(!existsSync(path.join(pasta, antes.foto)));
  });

  test("excluir a pessoa leva a foto junto", async () => {
    await salvar(editor, "/cadastro/responsavel/novo/", { nome: "De Passagem", area: "", ativo: "on" }, PNG);
    const p = await pessoa("De Passagem");
    assert.ok(existsSync(path.join(pasta, p.foto)));
    await editor.get(`/cadastro/responsavel/${p.id}/excluir/`);
    assert.equal((await editor.post(`/cadastro/responsavel/${p.id}/excluir/`)).status, 302);
    assert.ok(!(await pessoa("De Passagem")));
    assert.ok(!existsSync(path.join(pasta, p.foto)));
  });

  test("quem so le nao envia foto: a rota barra", async () => {
    const p = await pessoa("Thais");
    const r = await salvar(leitor, `/cadastro/responsavel/${p.id}/editar/`, { nome: "Thais", area: "", ativo: "on" }, PNG);
    assert.equal(r.status, 403);
    assert.equal((await pessoa("Thais")).foto, "");
  });
});

describe("o lugar do lider", () => {
  const topo = (t) => t.slice(t.indexOf('<div class="equipe-lider">'), t.indexOf('<div class="registros equipe-pessoas">'));

  test("sem lider marcado, o topo guarda o lugar", async () => {
    const t = (await leitor.get("/equipe/")).texto;
    assert.match(topo(t), /class="pessoa-vaga"/);
    assert.match(topo(t), /Líder da equipe/);
    assert.ok(!topo(t).includes("pessoa-cartao"));
  });

  test("marcar 'líder da equipe' leva a pessoa para o topo e a tira da fileira de baixo", async () => {
    const p = await pessoa("Thais");
    const r = await salvar(editor, `/cadastro/responsavel/${p.id}/editar/`, { nome: "Thais", area: "Design", ativo: "on", lider: "on" });
    assert.equal(r.status, 302);
    assert.equal((await pessoa("Thais")).lider, 1);

    const t = (await leitor.get("/equipe/")).texto;
    assert.match(topo(t), /<h3>Thais<\/h3>/);
    assert.ok(!topo(t).includes("pessoa-vaga"));
    assert.ok(!topo(t).includes("Matsui"));
    assert.equal(t.split("<h3>Thais</h3>").length - 1, 1, "aparece uma vez so");
  });
});
