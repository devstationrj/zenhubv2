// A esteira de producao (22/10/2026): etapas e trabalhos, as tres visoes
// (Esteira, Pauta, Zen Fluxo), o arrastar entre etapas e a permissao por equipe.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import * as esteira from "../backend/dominio/esteira.js";
import * as repo from "../backend/dominio/repositorio.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

let app;
let hoje;
let ana;
let caio;
let admin;
let leitor;
let design;
let etapas;
let projeto;

const html = (t) => t.replace(/\s+/g, " ");
const porTitulo = (titulo) => app.banco.um("SELECT * FROM core_trabalho WHERE titulo = ?", [titulo]);
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };

before(async () => {
  app = await subir();
  hoje = hojeNoFuso(app.config.fuso);
  for (const aba of ["esteira", "pauta", "fluxo"]) await liberarAba(app.banco, aba, true);
  await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" });
  await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" });
  await app.criarConta("admin", "Administracao", { pessoa: "Admin Geral" });
  await app.criarConta("leitor", "Diretoria");
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("Ana Lima"), membros: [] });
  // O projeto e de uma equipe com todo mundo (05/11/2026); a de Design continua so da Ana, para a permissao por equipe dos trabalhos.
  const todos = await app.equipeDeTeste("Marketing", ["ana", "caio", "admin", "leitor"]);
  projeto = await repo.inserir(app.banco,"projeto",{nome:"Projeto de teste",status:"andamento",equipe:todos});
  etapas = await esteira.etapas(app.banco, hoje, projeto);
  [ana, caio, admin, leitor] = await Promise.all(["ana", "caio", "admin", "leitor"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
});
after(() => app.encerrar());

describe("etapas", () => {
  test("a migracao cria as seis etapas, na ordem, com a ultima entregue", async () => {
    assert.deepEqual(etapas.map((e) => e.nome), ["Pedido", "Roteiro", "Produção", "Revisão", "Aprovação", "Publicado"]);
    assert.equal(etapas[5].entregue, true);
    assert.equal(etapas[0].primeira, true);
    assert.equal(etapas[5].ultima, true);
  });

  test("o Zen Fluxo mostra as etapas; so quem administra cria, move e apaga", async () => {
    const t = (await ana.get(`/projetos/${projeto}/fluxo/`)).texto;
    assert.match(t, /class="fluxo-no cor-azul/);
    assert.ok(!t.includes("/fluxo/etapas/nova/"), "editor nao ve o botao");
    assert.equal((await ana.get(`/fluxo/etapas/nova/?projeto=${projeto}`)).status, 403);

    await admin.get(`/fluxo/etapas/nova/?projeto=${projeto}`);
    const r = await admin.post(`/fluxo/etapas/nova/?projeto=${projeto}`, { nome: "Agendado", cor: "ciano", descricao: "", equipe: String(design.id), entregue: "" });
    assert.equal(r.status, 302);
    let lista = await esteira.etapas(app.banco, hoje, projeto);
    assert.equal(lista[6].nome, "Agendado", "entra no fim");
    assert.equal(lista[6].equipe, "Design");

    await admin.get(`/projetos/${projeto}/fluxo/`);
    await admin.post(`/fluxo/etapas/${lista[6].id}/mover/`, { direcao: "esquerda" });
    lista = await esteira.etapas(app.banco, hoje, projeto);
    assert.deepEqual(lista.slice(5).map((e) => e.nome), ["Agendado", "Publicado"]);

    // Apagar leva os trabalhos para a vizinha.
    const dentro = await repo.inserir(app.banco, "trabalho", { titulo: "Na agendada", etapa: lista[5].id, tipo: "post" });
    assert.match((await admin.get(`/fluxo/etapas/${lista[5].id}/excluir/`)).texto, /1 trabalho vai para a etapa Aprovação/);
    assert.equal((await admin.post(`/fluxo/etapas/${lista[5].id}/excluir/`)).status, 302);
    assert.equal((await app.banco.um("SELECT etapa_id FROM core_trabalho WHERE id = ?", [dentro])).etapa_id, lista[4].id);
    await app.banco.executar("DELETE FROM core_trabalho WHERE id = ?", [dentro]);
    assert.equal((await esteira.etapas(app.banco, hoje, projeto)).length, 6);
  });
});

describe("trabalhos", () => {
  test("criar pelo formulario: vai para o fim da etapa, lembra quem criou, aparece nas tres visoes", async () => {
    await ana.get("/esteira/novo/?etapa=" + etapas[1].id);
    const r = await ana.post("/esteira/novo/", {
      titulo: "Carrossel seguro residencial", tipo: "carrossel", etapa: String(etapas[1].id), prazo: somarDias(hoje, 3),
      prioridade: "alta", urgente: "on", equipe: "", responsavel: "", projeto: "", aprovacao: "", descricao: "Sete slides.",
    });
    assert.equal(r.status, 302, r.texto.slice(0, 300));
    const t = await porTitulo("Carrossel seguro residencial");
    assert.equal(t.etapa_id, etapas[1].id);
    assert.equal(t.urgente, 1);
    assert.equal(t.criado_por_id, (await app.banco.um("SELECT id FROM auth_user WHERE username = 'ana'")).id);

    const quadro = html((await caio.get(`/projetos/${projeto}/`)).texto);
    assert.match(quadro, new RegExp(`data-cartao="${t.id}" data-arrastar data-mover="/esteira/${t.id}/mover/" data-de="${etapas[1].id}"`), "sem equipe, qualquer editor arrasta");
    assert.match(quadro, /class="trab-bandeira"/);
    assert.match(quadro, /selo-caixa tipo">Carrossel/);
    assert.match((await caio.get(`/projetos/${projeto}/pauta/`)).texto, /Carrossel seguro residencial/);
    assert.match((await caio.get(`/projetos/${projeto}/fluxo/`)).texto, /<b>1<\/b> trabalho/);
    const detalhe = (await leitor.get(`/esteira/${t.id}/`)).texto;
    assert.match(detalhe, /class="cor-roxo atual"/);
    assert.ok(!detalhe.includes("/editar/"), "a Diretoria so le");
  });

  test("arrastar entre etapas e dentro da etapa; 409 se alguem ja moveu", async () => {
    const t = await porTitulo("Carrossel seguro residencial");
    const outro = await repo.inserir(app.banco, "trabalho", { titulo: "Outro", etapa: etapas[2].id, tipo: "post", projeto, posicao: 0 });
    await ana.get(`/projetos/${projeto}/`);
    assert.equal((await ana.post(`/esteira/${t.id}/mover/`, { etapa: etapas[2].id, de: etapas[1].id, antes: outro }, fundo)).status, 204);
    const ordem = (await app.banco.consultar("SELECT id FROM core_trabalho WHERE etapa_id = ? ORDER BY posicao, id", [etapas[2].id])).map((l) => l.id);
    assert.deepEqual(ordem, [t.id, outro], "entrou antes do outro");
    assert.equal((await ana.post(`/esteira/${t.id}/mover/`, { etapa: etapas[3].id, de: etapas[1].id }, fundo)).status, 409, "a pessoa viu uma etapa velha");
    assert.equal((await ana.post(`/esteira/${t.id}/mover/`, { etapa: "999", de: etapas[2].id }, fundo)).status, 404);
    assert.equal((await leitor.post(`/esteira/${t.id}/mover/`, { etapa: etapas[3].id, de: etapas[2].id }, fundo)).status, 403);
    await app.banco.executar("DELETE FROM core_trabalho WHERE id = ?", [outro]);
  });

  test("permissao por equipe: trabalho do Design so o Design e quem administra mexem", async () => {
    // Caio nao e do Design: o formulario nem oferece a equipe, e a rota recusa.
    await caio.get("/esteira/novo/");
    const tentativa = await caio.post("/esteira/novo/", { titulo: "Intruso", tipo: "post", etapa: String(etapas[0].id), equipe: String(design.id), prioridade: "media" });
    assert.equal(tentativa.status, 200);
    assert.match(tentativa.texto, /Sua escolha não é uma das disponíveis/);

    await ana.get("/esteira/novo/");
    assert.equal((await ana.post("/esteira/novo/", { titulo: "Arte do Design", tipo: "arte", etapa: String(etapas[0].id), equipe: String(design.id), prioridade: "media" })).status, 302);
    const t = await porTitulo("Arte do Design");
    assert.equal(t.equipe_id, design.id);

    const deCaio = html((await caio.get(`/projetos/${projeto}/`)).texto);
    assert.match(deCaio, new RegExp(`data-cartao="${t.id}"(?! data-arrastar)`), "Caio ve, mas nao arrasta");
    assert.equal((await caio.get(`/esteira/${t.id}/editar/`)).status, 404, "editar: como se nao existisse");
    assert.equal((await caio.post(`/esteira/${t.id}/mover/`, { etapa: etapas[1].id, de: etapas[0].id }, fundo)).status, 403);
    assert.equal((await caio.post(`/esteira/${t.id}/aprovacao/`, { valor: "aprovado" }, fundo)).status, 403);
    assert.equal((await porTitulo("Arte do Design")).aprovacao, "");

    assert.equal((await admin.post(`/esteira/${t.id}/aprovacao/`, { valor: "aprovado" }, fundo)).status, 204);
    assert.equal((await porTitulo("Arte do Design")).aprovacao, "aprovado");
    assert.match((await ana.get(`/projetos/${projeto}/`)).texto, /class="trab-aprovacao aprovado">Aprovado</);
    assert.equal((await ana.post(`/esteira/${t.id}/aprovacao/`, { valor: "lixo" }, fundo)).status, 409);
    assert.equal((await ana.get(`/esteira/${t.id}/editar/`)).status, 200, "Ana e do Design");
  });

  test("pauta: filtros por equipe, etapa e 'minhas'; atrasado em vermelho; entregues no fim", async () => {
    const atrasado = await repo.inserir(app.banco, "trabalho", { titulo: "Atrasadissimo", etapa: etapas[0].id, tipo: "video", projeto, prazo: somarDias(hoje, -2) });
    const entregue = await repo.inserir(app.banco, "trabalho", { titulo: "Ja publicado", etapa: etapas[5].id, tipo: "post", projeto, prazo: somarDias(hoje, -10) });
    const t = html((await ana.get(`/projetos/${projeto}/pauta/`)).texto);
    assert.match(t, /class="atrasado">[\s\S]*Atrasadissimo[\s\S]*\(2d atrás\)/);
    assert.ok(t.indexOf("Ja publicado") > t.indexOf("Atrasadissimo"), "entregue no fim, mesmo com prazo mais antigo");

    assert.ok(!(await ana.get(`/projetos/${projeto}/pauta/?equipe=${design.id}`)).texto.includes("Atrasadissimo"));
    assert.match((await ana.get(`/projetos/${projeto}/pauta/?equipe=${design.id}`)).texto, /Arte do Design/);
    assert.match((await ana.get(`/projetos/${projeto}/pauta/?etapa=${etapas[5].id}`)).texto, /Ja publicado/);
    assert.ok(!(await ana.get(`/projetos/${projeto}/pauta/?etapa=${etapas[5].id}`)).texto.includes("Atrasadissimo"));
    const minhas = (await ana.get(`/projetos/${projeto}/pauta/?so=minhas`)).texto;
    assert.match(minhas, /Arte do Design/);
    assert.ok(!minhas.includes("Atrasadissimo"));
    assert.ok(!(await ana.get(`/projetos/${projeto}/pauta/?so=abertos`)).texto.includes("Ja publicado"));
    assert.equal((await ana.get(`/projetos/${projeto}/pauta/?equipe=lixo&etapa=%00`)).status, 200);

    const fluxo = (await ana.get(`/projetos/${projeto}/fluxo/`)).texto;
    assert.match(fluxo, /1 atrasado/);
    await app.banco.executar("DELETE FROM core_trabalho WHERE id IN (?, ?)", [atrasado, entregue]);
  });

  test("a Visao geral da esteira: o que e meu e o que pede atencao", async () => {
    const a = await esteira.alcanceNaEsteira(app.banco, { responsavel: { id: (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Ana Lima'")).id }, grupos: ["Marketing"] });
    const v = await esteira.esteiraNaVisao(app.banco, hoje, a);
    assert.deepEqual(v.meus.map((t) => t.titulo), ["Arte do Design"]);
    assert.equal(v.n_abertos, 2);
  });

  test("a Visao geral prioriza trabalho existente antes de integracoes vazias, em todos os perfis", async () => {
    const deAna = (await ana.get("/")).texto;
    assert.match(deAna, /data-fonte="tudo esteira" data-ordem="0"/);
    assert.match(deAna, /Seus trabalhos[\s\S]*Arte do Design/);
    const doLeitor = (await leitor.get("/")).texto;
    assert.match(doLeitor, /data-fonte="tudo esteira" data-ordem="0"/);
    assert.ok(Number(/data-fonte="(?:tudo )?vendas" data-ordem="(\d)"/.exec(doLeitor)?.[1]) > 0);
    assert.match((await admin.get("/")).texto, /data-fonte="tudo esteira" data-ordem="0"/);
    assert.match(deAna, /href="\?ver=esteira"/, "a esteira entra no seletor");
  });

  test("excluir some das tres visoes; id que nao existe da 404", async () => {
    const t = await porTitulo("Arte do Design");
    await ana.get(`/esteira/${t.id}/excluir/`);
    assert.equal((await ana.post(`/esteira/${t.id}/excluir/`)).status, 302);
    assert.equal(await porTitulo("Arte do Design"), undefined);
    assert.equal((await ana.get("/esteira/999999/")).status, 404);
    assert.equal((await ana.get("/esteira/abc/editar/")).status, 404);
  });
});
