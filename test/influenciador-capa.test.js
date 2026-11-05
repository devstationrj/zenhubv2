// A capa pelo formulario (22/10/2026): o influenciador ganhou capa (migracao 0017), e o
// campo "capa" do projeto e do arquivo passou a ser aceito pelo leitor de multipart (antes
// era ignorado em silencio). Entra ao criar, aparece no cartao, troca e sai pelo mesmo
// formulario, e some do disco na exclusao.

import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { subir } from "./apoio-web.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
let app;
let equipe;
let pasta;
let editor;

async function salvar(caminho, campos, capa = null) {
  await editor.get(caminho);
  const form = new FormData();
  form.set("_csrf", editor.csrf);
  for (const [k, v] of Object.entries(campos)) form.set(k, v);
  if (capa) form.set("capa", new Blob([capa], { type: "image/png" }), "perfil.png");
  return editor.pedir(caminho, { metodo: "POST", corpo: form });
}
/** Os erros que a pagina do formulario mostra (para a mensagem do assert). */
const erros = (texto) => (texto.match(/<title>[^<]*|role="alert"[^]{0,200}|class="[^"]*erro[^"]*"[^>]*>[^<]*/g) ?? []).join(" | ").replace(/\s+/g, " ");
const campos = { nome: "Maria Influência", rede: "instagram", handle: "@maria", seguidores: "1200", status: "ativo", entregas_mes: "2", observacoes: "" };

before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-influ-"));
  app = await subir({ config: { pastaMidia: pasta } });
  await app.criarConta("editor", "Marketing");
  equipe = await app.equipeDeTeste("Marketing", ["editor"]);
  editor = app.navegador();
  await editor.entrar("editor");
});
after(async () => {
  await app.encerrar();
  rmSync(pasta, { recursive: true, force: true });
});

describe("capa do influenciador", () => {
  test("o formulario pede a capa; ela aparece no cartao e sai com o registro", async () => {
    assert.match((await editor.get("/cadastro/influenciador/novo/")).texto, /name="capa"/);
    const r = await salvar("/cadastro/influenciador/novo/", campos, PNG);
    assert.equal(r.status, 302, erros(r.texto));
    const linha = await app.banco.um("SELECT id, capa FROM core_influenciador WHERE nome = ?", [campos.nome]);
    assert.match(linha.capa, /^influenciadores\/.+\.png$/);
    assert.ok(existsSync(path.join(pasta, linha.capa)), "a imagem foi para o disco");
    assert.match((await editor.get("/influenciadores/")).texto, new RegExp(`<img class="influ-capa" src="/media/${linha.capa}"`));

    // Tirar a capa pelo formulario: o arquivo sai do disco.
    const tira = await salvar(`/cadastro/influenciador/${linha.id}/editar/`, { ...campos, "capa-limpar": "on" });
    assert.equal(tira.status, 302, erros(tira.texto));
    assert.equal((await app.banco.um("SELECT capa FROM core_influenciador WHERE id = ?", [linha.id])).capa, "");
    assert.ok(!existsSync(path.join(pasta, linha.capa)));
    assert.ok(!(await editor.get("/influenciadores/")).texto.includes("influ-capa"));

    const outra = await salvar(`/cadastro/influenciador/${linha.id}/editar/`, campos, PNG);
    assert.equal(outra.status, 302, erros(outra.texto));
    const nova = (await app.banco.um("SELECT capa FROM core_influenciador WHERE id = ?", [linha.id])).capa;
    assert.ok(nova);
    await editor.get(`/cadastro/influenciador/${linha.id}/excluir/`);
    assert.equal((await editor.post(`/cadastro/influenciador/${linha.id}/excluir/`)).status, 302);
    assert.ok(!existsSync(path.join(pasta, nova)), "excluir apaga a capa do disco");
  });
});

describe("a capa do projeto e do arquivo (o mesmo campo \"capa\")", () => {
  test("entram pelo formulario e aparecem nos cartoes", async () => {
    const p = await salvar("/cadastro/projeto/novo/", { nome: "Projeto com capa", status: "andamento", progresso: "10", cor: "azul", borda: "fina", fonte: "padrao", descricao: "", equipe: String(equipe) }, PNG);
    assert.equal(p.status, 302, erros(p.texto));
    const proj = await app.banco.um("SELECT capa FROM core_projeto WHERE nome = ?", ["Projeto com capa"]);
    assert.match(proj.capa, /^projetos\/.+\.png$/);
    assert.match((await editor.get("/projetos/")).texto, new RegExp(`class="proj-capa" src="/media/${proj.capa}"`));

    const a = await salvar("/cadastro/arquivo/novo/", { nome: "Arte final", tipo: "documento", url: "https://drive.google.com/x", observacoes: "", equipe: String(equipe) }, PNG);
    assert.equal(a.status, 302, erros(a.texto));
    const arq = await app.banco.um("SELECT capa FROM core_arquivo WHERE nome = ?", ["Arte final"]);
    assert.match(arq.capa, /^arquivos\/.+\.png$/);
    assert.match((await editor.get("/arquivos/")).texto, new RegExp(`class="arquivo-capa" src="/media/${arq.capa}"`));
  });
});
