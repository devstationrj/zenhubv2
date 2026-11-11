// A tela Equipe: a foto de cada pessoa (entra, troca, sai) e o lugar do lider no topo.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { subir } from "./apoio-web.js";
import { equipePorId, salvarEquipe } from "../backend/dominio/equipes.js";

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
let chefe;
let time;
async function atualizarTime(lider = null) {
  const atual = time ? await equipePorId(app.banco, time) : null;
  const pessoas = await app.banco.consultar("SELECT id FROM core_responsavel");
  const r = await salvarEquipe(app.banco, { nome: "Marketing", cor: "azul", membros: pessoas.map((p) => p.id), lider: lider ?? atual?.lider?.id ?? null }, atual);
  time = r.id;
}

const pessoa = (nome) => app.banco.um("SELECT * FROM core_responsavel WHERE nome = ?", [nome]);

/** Envia o formulario de pessoa como o navegador: campos e, se houver, a foto. */
async function salvar(quem, caminho, campos, foto = null) {
  await quem.get(caminho);
  const form = new FormData();
  form.set("_csrf", quem.csrf);
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  if (foto) form.set("foto", new Blob([foto], { type: "image/png" }), "retrato.png");
  const r = await quem.pedir(caminho, { metodo: "POST", corpo: form });
  if (r.status === 302) await atualizarTime();
  return r;
}

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-equipe-"));
  app = await subir({ config: { pastaMidia: pasta }, equipeAutomatica: false });
  await app.criarConta("editor", "Marketing", { pessoa: "Editor" });
  await app.criarConta("leitor", "Diretoria", { pessoa: "Leitor" });
  await app.criarConta("chefe", "Administracao", { pessoa: "Chefe" });
  await app.criarConta("raiz", "Administracao", { pessoa: "Raiz", superusuario: true });
  await atualizarTime();
  editor = app.navegador();
  await editor.entrar("editor");
  leitor = app.navegador();
  await leitor.entrar("leitor");
  chefe = app.navegador();
  await chefe.entrar("chefe");
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("foto da pessoa", () => {
  test("sem foto, o cartao mostra as iniciais no lugar dela", async () => {
    assert.equal((await salvar(chefe, "/cadastro/responsavel/novo/", { nome: "Thais", area: "Design", ativo: "on" })).status, 302);
    assert.equal((await pessoa("Thais")).foto, "");
    const t = (await leitor.get("/equipe/")).texto;
    assert.match(t, /<span class="org-foto medio sem-foto" aria-hidden="true">TH<\/span>/);
  });

  test("a foto enviada ao criar vai para media/equipe e aparece no cartao — tambem para a Diretoria", async () => {
    assert.equal((await salvar(chefe, "/cadastro/responsavel/novo/", { nome: "Matsui", area: "", ativo: "on" }, PNG)).status, 302);
    const { foto } = await pessoa("Matsui");
    assert.match(foto, /^equipe\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    assert.ok(existsSync(path.join(pasta, foto)));
    const t = (await leitor.get("/equipe/")).texto;
    assert.ok(t.includes(`<img class="org-foto medio" src="/media/${foto}"`));
    assert.equal((await leitor.get(`/media/${foto}`)).status, 200);
  });

  test("editar sem mexer na foto deixa a foto como esta", async () => {
    const antes = await pessoa("Matsui");
    const r = await salvar(chefe, `/cadastro/responsavel/${antes.id}/editar/`, { nome: "Matsui", area: "Vídeo", ativo: "on" });
    assert.equal(r.status, 302);
    const depois = await pessoa("Matsui");
    assert.equal(depois.area, "Vídeo");
    assert.equal(depois.foto, antes.foto);
    assert.ok(existsSync(path.join(pasta, depois.foto)));
  });

  test("trocar a foto apaga a antiga do disco; arquivo que nao e imagem e recusado e nada muda", async () => {
    const antes = await pessoa("Matsui");
    const caminho = `/cadastro/responsavel/${antes.id}/editar/`;

    const ruim = await salvar(chefe, caminho, { nome: "Matsui", area: "Vídeo", ativo: "on" }, Buffer.from("<svg onload=alert(1)>"));
    assert.equal(ruim.status, 200);
    assert.match(ruim.texto, /Envie uma imagem PNG, JPEG, GIF ou WebP\./);
    assert.equal((await pessoa("Matsui")).foto, antes.foto);

    assert.equal((await salvar(chefe, caminho, { nome: "Matsui", area: "Vídeo", ativo: "on" }, JPG)).status, 302);
    const depois = await pessoa("Matsui");
    assert.match(depois.foto, /\.jpg$/);
    assert.ok(existsSync(path.join(pasta, depois.foto)));
    assert.ok(!existsSync(path.join(pasta, antes.foto)), "a antiga saiu do disco");
  });

  test("'remover a imagem atual' tira a foto e o arquivo", async () => {
    const antes = await pessoa("Matsui");
    const r = await salvar(chefe, `/cadastro/responsavel/${antes.id}/editar/`, { nome: "Matsui", area: "Vídeo", ativo: "on", "foto-limpar": "on" });
    assert.equal(r.status, 302);
    assert.equal((await pessoa("Matsui")).foto, "");
    assert.ok(!existsSync(path.join(pasta, antes.foto)));
  });

  test("excluir a pessoa leva a foto junto", async () => {
    await salvar(chefe, "/cadastro/responsavel/novo/", { nome: "De Passagem", area: "", ativo: "on" }, PNG);
    const p = await pessoa("De Passagem");
    assert.ok(existsSync(path.join(pasta, p.foto)));
    await chefe.get(`/cadastro/responsavel/${p.id}/excluir/`);
    assert.equal((await chefe.post(`/cadastro/responsavel/${p.id}/excluir/`)).status, 302);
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
  const topo = (t) => t.slice(t.indexOf('<div class="minha-equipe-raiz">'), t.indexOf('<div class="minha-equipe-ligacao"'));

  test("sem lider marcado, o topo guarda o lugar", async () => {
    const t = (await leitor.get("/equipe/")).texto;
    assert.match(topo(t), /class="minha-equipe-vaga"/);
    assert.match(topo(t), /Líder ainda não definido/);
  });

  test("liderança da equipe usa a atribuição do organograma, independente da marca antiga na pessoa", async () => {
    const p = await pessoa("Thais");
    // Dados antigos podem continuar marcados; a definição atual vem do setor.
    await app.banco.executar("UPDATE core_responsavel SET lider = 1 WHERE id = ?", [p.id]);
    assert.doesNotMatch((await chefe.get(`/cadastro/responsavel/${p.id}/editar/`)).texto, /name="lider"/);
    const r = await salvar(chefe, `/cadastro/responsavel/${p.id}/editar/`, { nome: "Thais", area: "Design", ativo: "on", lider: "on" });
    assert.equal(r.status, 302);
    assert.equal((await pessoa("Thais")).lider, 1);
    assert.match(topo((await leitor.get("/equipe/")).texto), /minha-equipe-vaga/);
    await atualizarTime(p.id);

    const t = (await leitor.get("/equipe/")).texto;
    assert.match(topo(t), /<b>Thais<\/b>/);
    assert.ok(!topo(t).includes("minha-equipe-vaga"));
    assert.ok(!topo(t).includes("Matsui"));
    assert.equal(t.split("<b>Thais</b>").length - 1, 1, "aparece uma vez so");
  });
});

describe("o cadastro de pessoas é de quem administra (revisão de segurança de 11/11/2026)", () => {
  test("o Marketing não cria, não edita, não desativa nem exclui pessoas: 404", async () => {
    const colega = await pessoa("Leitor");
    assert.equal((await editor.get("/cadastro/responsavel/novo/")).status, 404);
    assert.equal((await editor.get(`/cadastro/responsavel/${colega.id}/editar/`)).status, 404);
    const r = await editor.post(`/cadastro/responsavel/${colega.id}/editar/`, { nome: "HACKEADO", area: "", ativo: "" });
    assert.equal(r.status, 404);
    assert.equal((await editor.post(`/cadastro/responsavel/${colega.id}/excluir/`)).status, 404);
    const depois = await pessoa("Leitor");
    assert.equal(depois.nome, "Leitor");
    assert.equal(Boolean(depois.ativo), true);
  });

  test("quem administra sem ser superusuário não mexe na pessoa do superusuário", async () => {
    const raiz = await pessoa("Raiz");
    assert.equal((await chefe.get(`/cadastro/responsavel/${raiz.id}/editar/`)).status, 404);
    assert.equal((await chefe.post(`/cadastro/responsavel/${raiz.id}/excluir/`)).status, 404);
    assert.equal((await pessoa("Raiz")).nome, "Raiz");
    const super_ = app.navegador();
    await super_.entrar("raiz");
    assert.equal((await super_.get(`/cadastro/responsavel/${raiz.id}/editar/`)).status, 200);
  });
});
