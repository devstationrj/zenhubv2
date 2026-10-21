// Equipes (organograma da Administracao) e as abas em desenvolvimento.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { abasLiberadas } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import * as repo from "../backend/dominio/repositorio.js";
import { subir } from "./apoio-web.js";

let app;
let admin;
let dono;
let editor;
let pessoas;

const html = (t) => t.replace(/\s+/g, " ");

before(async () => {
  app = await subir();
  await app.criarConta("admin", "Administracao", { pessoa: "Admin da Silva" });
  await app.criarConta("editor", "Marketing", { pessoa: "Erick Lima" });
  await app.criarConta("dono", null, { superusuario: true, pessoa: "Guilherme" });
  const thais = await repo.inserir(app.banco, "responsavel", { nome: "Thais Souza", area: "Design", ativo: true });
  const matsui = await repo.inserir(app.banco, "responsavel", { nome: "Matsui", area: "Vídeo", ativo: true });
  const fora = await repo.inserir(app.banco, "responsavel", { nome: "Saiu da Empresa", area: "", ativo: false });
  const erick = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", ["Erick Lima"])).id;
  const gui = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", ["Guilherme"])).id;
  pessoas = { thais, matsui, fora, erick, gui };
  admin = app.navegador();
  await admin.entrar("admin");
  dono = app.navegador();
  await dono.entrar("dono");
  editor = app.navegador();
  await editor.entrar("editor");
});
after(() => app.encerrar());

describe("abas em desenvolvimento", () => {
  test("nascem escondidas: quem nao e superusuario recebe 404 e nem ve no menu", async () => {
    const liberadas = await abasLiberadas(app.banco);
    assert.deepEqual(Object.values(liberadas), Object.values(liberadas).map(() => false));
    assert.ok("conexoes" in liberadas && "perfis" in liberadas && "esteira" in liberadas && "chat" in liberadas);
    for (const caminho of ["/conexoes/", "/perfis/", "/cadastro/perfil/novo/", "/esteira/", "/pauta/", "/fluxo/", "/mural/", "/chat/"]) {
      assert.equal((await editor.get(caminho)).status, 404, caminho);
      assert.equal((await admin.get(caminho)).status, 404, caminho);
    }
    // (a Visao geral tem um link "onde ligar" para as Conexoes no texto; o que importa e o menu)
    const menu = (await editor.get("/")).texto;
    assert.ok(!/class="aba" href="\/conexoes\/"/.test(menu), "sem Conexoes no menu");
    assert.ok(!/class="aba" href="\/perfis\/"/.test(menu), "sem Corporativo no menu");
  });

  test("o superusuario ve as duas, com a marca dev, e so ele libera", async () => {
    const menu = (await dono.get("/")).texto;
    assert.match(menu, /class="aba" href="\/conexoes\/"[^>]*>[^<]*(<svg[\s\S]*?<\/svg>)?\s*<span>Conexões<\/span><i class="aba-dev"/);
    assert.equal((await dono.get("/conexoes/")).status, 200);
    assert.equal((await dono.get("/perfis/")).status, 200);
    for (const caminho of ["/esteira/", "/pauta/", "/fluxo/", "/mural/"]) assert.equal((await dono.get(caminho)).status, 200, caminho);
    for (const caminho of ["/chat/"]) {
      const r = await dono.get(caminho);
      assert.equal(r.status, 200, caminho);
      assert.match(r.texto, /em construção/, caminho);
    }

    // O administrador comum nem ve o bloco, e a rota recusa.
    assert.ok(!(await admin.get("/administracao/")).texto.includes("Abas em desenvolvimento"));
    await admin.get("/administracao/");
    assert.equal((await admin.post("/administracao/abas/conexoes/", { visivel: "1" })).status, 403);

    await dono.get("/administracao/");
    assert.match((await dono.get("/administracao/")).texto, /Abas em desenvolvimento/);
    const r = await dono.post("/administracao/abas/conexoes/", { visivel: "1" });
    assert.equal(r.status, 302);
    assert.equal((await editor.get("/conexoes/")).status, 200, "liberada, todo mundo abre");
    assert.match((await editor.get("/")).texto, /class="aba" href="\/conexoes\/"/);
    assert.equal((await editor.get("/perfis/")).status, 404, "a outra continua escondida");

    await dono.post("/administracao/abas/conexoes/", { visivel: "0" });
    assert.equal((await editor.get("/conexoes/")).status, 404, "escondida de novo");
    assert.equal((await dono.post("/administracao/abas/inexistente/", { visivel: "1" })).status, 404);
  });
});

describe("equipes", () => {
  test("criar: lider entra como membro, superusuario fica de fora, e o organograma mostra tudo", async () => {
    const tela = html((await admin.get("/administracao/equipes/nova/")).texto);
    assert.match(tela, /name="membros" value="[0-9]+"/);
    assert.ok(!tela.includes(">Guilherme<"), "superusuario nao e opcao de membro");
    assert.ok(!tela.includes("Saiu da Empresa"), "quem saiu nao e opcao");

    const r = await admin.post("/administracao/equipes/nova/", {
      nome: "Audiovisual", cor: "verde", lider: String(pessoas.erick), membros: [String(pessoas.thais)],
      descricao: "Grava e edita.",
    });
    assert.equal(r.status, 302, r.texto);
    // Pelo formulario o superusuario nem e opcao (acima); por dentro, a gravacao tambem o ignora.
    const sem = await equipes.salvarEquipe(app.banco, { nome: "Temporária", cor: "cinza", membros: [pessoas.gui, pessoas.fora], lider: pessoas.gui });
    assert.deepEqual(sem.membros, []);
    assert.equal(sem.lider, null);
    await equipes.excluirEquipe(app.banco, sem.id);
    const [equipe] = await equipes.listarEquipes(app.banco);
    assert.equal(equipe.nome, "Audiovisual");
    assert.equal(equipe.lider.nome, "Erick Lima");
    assert.deepEqual(equipe.membros.map((m) => m.nome), ["Thais Souza"]);
    assert.equal(equipe.total, 2);

    const org = html((await admin.get("/administracao/")).texto);
    assert.match(org, /class="org-equipe cor-verde"/);
    assert.match(org, /Erick Lima<\/b><small>Líder · Video|Erick Lima<\/b><small>Líder/);
    assert.match(org, /org-admin[\s\S]*Guilherme[\s\S]*Administração e desenvolvimento/);
    assert.match(org, /Sem equipe[\s\S]*Matsui/);
  });

  test("validacao: nome repetido e membro inexistente sao recusados", async () => {
    await admin.get("/administracao/equipes/nova/");
    const repetido = await admin.post("/administracao/equipes/nova/", { nome: "Audiovisual", cor: "azul" });
    assert.match(repetido.texto, /Já existe uma equipe com este nome\./);
    const invalido = await admin.post("/administracao/equipes/nova/", { nome: "Design", cor: "azul", membros: "999999" });
    assert.match(invalido.texto, /Um dos itens marcados não existe\./);
    const corErrada = await admin.post("/administracao/equipes/nova/", { nome: "Design", cor: "dourado" });
    assert.match(corErrada.texto, /Faça uma escolha válida/);
    assert.equal((await equipes.listarEquipes(app.banco)).length, 1);
  });

  test("editar troca membros e lider; uma pessoa pode estar em duas equipes", async () => {
    const [equipe] = await equipes.listarEquipes(app.banco);
    const tela = html((await admin.get(`/administracao/equipes/${equipe.id}/editar/`)).texto);
    assert.match(tela, new RegExp(`name="membros" value="${pessoas.thais}" checked`));
    const r = await admin.post(`/administracao/equipes/${equipe.id}/editar/`, {
      nome: "Audiovisual", cor: "roxo", lider: String(pessoas.thais), membros: [String(pessoas.matsui)], descricao: "",
    });
    assert.equal(r.status, 302, r.texto);
    const depois = await equipes.equipePorId(app.banco, equipe.id);
    assert.equal(depois.lider.nome, "Thais Souza");
    assert.deepEqual(depois.membros.map((m) => m.nome), ["Matsui"]);
    assert.equal(depois.cor, "roxo");

    await admin.get("/administracao/equipes/nova/");
    await admin.post("/administracao/equipes/nova/", { nome: "Design", cor: "rosa", lider: String(pessoas.thais), membros: [] });
    const dela = await equipes.equipesDaPessoa(app.banco, pessoas.thais);
    assert.deepEqual(dela.map((e) => e.nome), ["Audiovisual", "Design"]);
  });

  test("excluir apaga a equipe e os vinculos, nunca as pessoas; quem nao administra nao mexe", async () => {
    const design = (await equipes.listarEquipes(app.banco)).find((e) => e.nome === "Design");
    assert.equal((await editor.get(`/administracao/equipes/${design.id}/editar/`)).status, 403);
    assert.match((await admin.get(`/administracao/equipes/${design.id}/excluir/`)).texto, /Ninguém é apagado/);
    assert.equal((await admin.post(`/administracao/equipes/${design.id}/excluir/`)).status, 302);
    assert.equal((await equipes.listarEquipes(app.banco)).length, 1);
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_equipemembro WHERE equipe_id = ?", [design.id])).n, 0);
    assert.ok(await app.banco.um("SELECT id FROM core_responsavel WHERE id = ?", [pessoas.thais]));
    assert.equal((await admin.get("/administracao/equipes/999/editar/")).status, 404);
  });
});
