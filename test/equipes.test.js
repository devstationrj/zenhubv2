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
  app = await subir({ equipeAutomatica: false });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin da Silva" });
  await app.criarConta("editor", "Marketing", { pessoa: "Erick Lima" });
  await app.criarConta("dono", null, { superusuario: true, pessoa: "Guilherme" });
  const thais = await repo.inserir(app.banco, "responsavel", { nome: "Thais Souza", area: "Design", ativo: true });
  const matsui = await repo.inserir(app.banco, "responsavel", { nome: "Matsui", area: "Vídeo", ativo: true });
  const fora = await repo.inserir(app.banco, "responsavel", { nome: "Saiu da Empresa", area: "", ativo: false });
  const erick = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", ["Erick Lima"])).id;
  const gui = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", ["Guilherme"])).id;
  pessoas = { thais, matsui, fora, erick, gui };
  // Conta sem equipe nao ve aba nenhuma (05/11/2026): o editor precisa da dele.
  await app.equipeDeTeste("Equipe do Erick", ["editor"]);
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
    assert.ok("conexoes" in liberadas && "perfis" in liberadas && "chat" in liberadas);
    for (const caminho of ["/conexoes/", "/perfis/", "/cadastro/perfil/novo/", "/chat/"]) {
      assert.equal((await editor.get(caminho)).status, 404, caminho);
      assert.equal((await admin.get(caminho)).status, 404, caminho);
    }
    // O Mural e da empresa inteira (03/11/2026): nao se esconde de ninguem.
    assert.equal((await editor.get("/mural/")).status, 200);
    // (a Visao geral tem um link "onde ligar" para as Conexoes no texto; o que importa e o menu)
    const menu = (await editor.get("/")).texto;
    assert.ok(!/class="aba" href="\/conexoes\/"/.test(menu), "sem Conexoes no menu");
    assert.ok(!/class="aba" href="\/perfis\/"/.test(menu), "sem Corporativo no menu");
  });

  test("o superusuario ve as duas, com a marca dev, e so ele libera", async () => {
    const menu = (await dono.get("/")).texto;
    assert.match(menu, /class="aba" href="\/conexoes\/"[^>]*>[^<]*(<svg[\s\S]*?<\/svg>)?\s*<span>Integrações<\/span><i class="aba-dev"/);
    assert.equal((await dono.get("/conexoes/")).status, 200);
    assert.equal((await dono.get("/perfis/")).status, 200);
    for (const caminho of ["/mural/"]) assert.equal((await dono.get(caminho)).status, 200, caminho);
    assert.equal((await dono.get("/chat/")).status, 302, "o chat abre a conversa geral");

    // O administrador comum nem ve o bloco, e a rota recusa.
    assert.ok(!(await admin.get("/administracao/?secao=permissoes")).texto.includes("Abas em desenvolvimento"));
    await admin.get("/administracao/");
    assert.equal((await admin.post("/administracao/abas/conexoes/", { visivel: "1" })).status, 403);

    await dono.get("/administracao/");
    assert.match((await dono.get("/administracao/?secao=permissoes")).texto, /Abas em desenvolvimento/);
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
  test("criar: lider entra como membro, o superusuario tambem pode entrar (desde 22/10/2026), e o organograma mostra tudo", async () => {
    const tela = html((await admin.get("/administracao/equipes/nova/")).texto);
    assert.match(tela, /name="membros" value="[0-9]+"/);
    assert.ok(tela.includes(">Guilherme<"), "a pessoa do superusuario e opcao de membro");
    assert.ok(!tela.includes("Saiu da Empresa"), "quem saiu nao e opcao");

    const r = await admin.post("/administracao/equipes/nova/", {
      nome: "Audiovisual", cor: "verde", lider: String(pessoas.erick), membros: [String(pessoas.thais)],
      descricao: "Grava e edita.",
    });
    assert.equal(r.status, 302, r.texto);
    // O superusuario entra (e pode liderar); quem saiu da empresa continua de fora.
    const com = await equipes.salvarEquipe(app.banco, { nome: "Temporária", cor: "cinza", membros: [pessoas.gui, pessoas.fora], lider: pessoas.gui });
    assert.deepEqual(com.membros, [pessoas.gui]);
    assert.equal(com.lider, pessoas.gui);
    await equipes.excluirEquipe(app.banco, com.id);
    const [equipe] = await equipes.listarEquipes(app.banco);
    assert.equal(equipe.nome, "Audiovisual");
    assert.equal(equipe.lider.nome, "Erick Lima");
    assert.deepEqual(equipe.membros.map((m) => m.nome), ["Thais Souza"]);
    assert.equal(equipe.total, 2);

    const org = html((await admin.get("/administracao/?secao=equipes")).texto);
    assert.match(org, /class="org-equipe cor-verde"/);
    assert.match(org, /Erick Lima<\/b><small>Líder · Video|Erick Lima<\/b><small>Líder/);
    assert.match(org, /org-admin[\s\S]*Zen[\s\S]*Administração e desenvolvimento/);
    assert.match(org, /org-admin-nota[\s\S]*Guilherme/);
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
    assert.equal((await equipes.listarEquipes(app.banco)).length, 2, "a nova e a do Erick");
  });

  test("reabrir a edição mantém o líder selecionado e salvar descrição não apaga a liderança", async () => {
    const [equipe] = await equipes.listarEquipes(app.banco);
    const rota = `/administracao/equipes/${equipe.id}/editar/`;
    const pagina = (await admin.get(rota)).texto;
    const seletor = /<select name="lider"[^>]*>([\s\S]*?)<\/select>/.exec(pagina)?.[1];
    assert.match(seletor || "", new RegExp(`<option value="${pessoas.erick}" selected`));
    const selecionado = /<option value="([^"]*)" selected/.exec(seletor)?.[1];
    assert.equal((await admin.post(rota, { nome: equipe.nome, cor: equipe.cor, descricao: "Descrição para a apresentação", lider: selecionado, membros: [String(pessoas.thais)] })).status, 302);
    assert.equal((await equipes.equipePorId(app.banco, equipe.id)).lider.id, pessoas.erick);
  });

  test("administrador define líder do setor, inclusive superusuário, sem mudar níveis de acesso", async () => {
    const pagina = (await admin.get("/administracao/equipes/nova/")).texto;
    assert.match(pagina, /líder do setor/);
    assert.doesNotMatch(pagina, /superusuário não entra em equipe/);
    const base = { nome: "Setor da apresentação", cor: "azul", lider: String(pessoas.gui), membros: [], descricao: "" };
    assert.equal((await admin.post("/administracao/equipes/nova/", base)).status, 302);
    const equipe = (await equipes.listarEquipes(app.banco)).find((e) => e.nome === base.nome);
    const rota = `/administracao/equipes/${equipe.id}/editar/`;
    try {
      assert.equal(equipe.lider.id, pessoas.gui);
      assert.equal(equipe.total, 1, "líder entra automaticamente como membro");
      assert.match((await admin.get(rota)).texto, new RegExp(`<option value="${pessoas.gui}" selected`));
      assert.equal((await admin.post(rota, base, { comCsrf: false })).status, 403);
      assert.equal((await editor.get(rota)).status, 403);
      assert.equal((await editor.post(rota, { ...base, lider: String(pessoas.erick) })).status, 403);
      const invalido = await admin.post(rota, { ...base, lider: "999999" });
      assert.equal(invalido.status, 200); assert.match(invalido.texto, /Faça uma escolha válida/);
      assert.equal((await equipes.equipePorId(app.banco, equipe.id)).lider.id, pessoas.gui);
      // Integrante atual inativo permanece selecionável em uma edição sem mudanças.
      await app.banco.executar("UPDATE core_responsavel SET ativo = 0 WHERE id = ?", [pessoas.gui]);
      assert.match((await admin.get(rota)).texto, new RegExp(`<option value="${pessoas.gui}" selected`));
      assert.equal((await admin.post(rota, { ...base, descricao: "Liderança mantida" })).status, 302);
      assert.equal((await equipes.equipePorId(app.banco, equipe.id)).lider.id, pessoas.gui);
      assert.equal(Number((await app.banco.um("SELECT is_superuser FROM auth_user WHERE username = 'admin'")).is_superuser), 0);
      assert.equal(Number((await app.banco.um("SELECT is_superuser FROM auth_user WHERE username = 'dono'")).is_superuser), 1);
      assert.doesNotMatch((await admin.get(`/administracao/${pessoas.erick}/editar/`)).texto, /name="lider"/);
      assert.match((await admin.get(`/administracao/${pessoas.erick}/editar/`)).texto, /Gerenciar líderes/);
    } finally {
      await app.banco.executar("UPDATE core_responsavel SET ativo = 1 WHERE id = ?", [pessoas.gui]);
      await equipes.excluirEquipe(app.banco, equipe.id);
    }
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

  test("equipe sem lider de proposito (06/11/2026): a caixa apaga o lider escolhido e o organograma nao mostra a vaga", async () => {
    await admin.get("/administracao/equipes/nova/");
    const r = await admin.post("/administracao/equipes/nova/", { nome: "Fundadores", cor: "azul", lider: String(pessoas.erick), sem_lider: "on", membros: [String(pessoas.matsui)] });
    assert.equal(r.status, 302, r.texto);
    const fund = (await equipes.listarEquipes(app.banco)).find((e) => e.nome === "Fundadores");
    assert.equal(fund.sem_lider, true);
    assert.equal(fund.lider, null, "a caixa vence o lider escolhido");
    assert.deepEqual(fund.membros.map((m) => m.nome), ["Matsui"], "o lider descartado nao entra como membro");
    const org = html((await admin.get("/administracao/?secao=equipes")).texto);
    const cartao = [...org.matchAll(/<article\b[^>]*class="org-equipe[^"]*"[^>]*>[\s\S]*?<\/article>/g)].map(m=>m[0]).find(c=>c.includes("<h3>Fundadores</h3>")) ?? "";
    assert.ok(cartao, "o cartao de Fundadores");
    assert.ok(!cartao.includes("Sem líder") && !cartao.includes("Definir líder") && !cartao.includes("org-lider"), "sem a vaga de lider");
    assert.match(html((await admin.get(`/administracao/equipes/${fund.id}/editar/`)).texto), /name="sem_lider" id="id_sem_lider" checked/, "a caixa vem marcada ao editar");
    const empresa = html((await admin.get("/equipe/?ver=empresa")).texto);
    assert.ok(!/Fundadores[^]*?Ainda não definido/.test(empresa.split("Sem equipe")[0]), "na tela Equipe tambem nao");
    await equipes.excluirEquipe(app.banco, fund.id);
  });

  test("excluir apaga a equipe e os vinculos, nunca as pessoas; quem nao administra nao mexe", async () => {
    const design = (await equipes.listarEquipes(app.banco)).find((e) => e.nome === "Design");
    assert.equal((await editor.get(`/administracao/equipes/${design.id}/editar/`)).status, 403);
    assert.match((await admin.get(`/administracao/equipes/${design.id}/excluir/`)).texto, /Ninguém é apagado/);
    assert.equal((await admin.post(`/administracao/equipes/${design.id}/excluir/`)).status, 302);
    assert.equal((await equipes.listarEquipes(app.banco)).length, 2, "a nova e a do Erick");
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_equipemembro WHERE equipe_id = ?", [design.id])).n, 0);
    assert.ok(await app.banco.um("SELECT id FROM core_responsavel WHERE id = ?", [pessoas.thais]));
    assert.equal((await admin.get("/administracao/equipes/999/editar/")).status, 404);
  });
});
