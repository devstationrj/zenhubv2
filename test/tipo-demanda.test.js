import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { criarGravacoesDosQuadros } from "../backend/dominio/quadros.js";
import { subir } from "./apoio-web.js";

let app, gravar, dona, editor, leitor, externo;
const contas = {};
let sequencia = 0;
const detalhe = (id) => `/demandas/cartoes/${id}/`;
const obter = (id) => app.banco.um("SELECT * FROM core_cartao WHERE id = ?", [id]);

before(async () => {
  app = await subir();
  for (const [login, grupo] of [["dona", "Marketing"], ["editor", "Marketing"], ["leitor", "Diretoria"], ["externo", "Marketing"]]) {
    contas[login] = await app.criarConta(login, grupo);
  }
  [dona, editor, leitor, externo] = await Promise.all(Object.keys(contas).map(async (login) => {
    const navegador = app.navegador();
    assert.equal((await navegador.entrar(login)).status, 302);
    return navegador;
  }));
  gravar = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
});

after(() => app.encerrar());

async function cenario() {
  const quadro = await gravar.criarQuadro({ id: contas.dona }, `Tipos de demanda ${++sequencia}`);
  const listas = await app.banco.consultar("SELECT id, nome FROM core_lista WHERE quadro_id = ? ORDER BY posicao, id", [quadro]);
  return { quadro, lista: listas[0].id, feito: listas.at(-1).id };
}

function campos(c, extra = {}) {
  return {
    titulo: `Demanda do teste ${++sequencia}`, lista: String(c.lista), tipo_demanda: "evento",
    prazo: "2026-11-15", prioridade: "alta", cor: "roxo", texto: "Preparar o evento da equipe", etiquetas: "Equipe",
    ...extra,
  };
}

async function criar(c, dados = campos(c), tipo = "demanda") {
  const caminho = `/demandas/cartoes/novo/?lista=${c.lista}&tipo=${tipo}`;
  await dona.get(caminho);
  const resposta = await dona.post(caminho, dados);
  assert.equal(resposta.status, 302, resposta.texto.slice(-600));
  const linha = await app.banco.um("SELECT * FROM core_cartao WHERE titulo = ? ORDER BY id DESC", [dados.titulo]);
  assert.ok(linha);
  return linha;
}

test("nova demanda oferece os tipos do cadastro, incluindo Evento, sem mudar o tipo estrutural do cartão", async () => {
  const c = await cenario();
  const formulario = await dona.get(`/demandas/cartoes/novo/?lista=${c.lista}`);
  assert.equal(formulario.status, 200);
  const seletor = /<select[^>]*name="tipo_demanda"[^>]*>([\s\S]*?)<\/select>/.exec(formulario.texto)?.[1];
  assert.ok(seletor, "o cadastro da demanda tem seu próprio seletor de tipo");
  for (const tipo of ["geral", "gravacao", "live", "publicacao", "reuniao", "edicao", "entrega", "evento"]) {
    assert.match(seletor, new RegExp(`value="${tipo}"`));
  }
  const linha = await criar(c);
  assert.equal(linha.tipo, "demanda");
  assert.equal(linha.tipo_demanda, "evento");
});

test("editar uma demanda para Evento persiste a seleção, exibe o tipo na ficha e identifica o card do quadro", async () => {
  const c = await cenario();
  const linha = await criar(c, campos(c, { tipo_demanda: "publicacao" }));
  const dados = campos(c, { titulo: linha.titulo, tipo_demanda: "evento", versao: linha.atualizado_em });
  await dona.get(`${detalhe(linha.id)}editar/`);
  assert.equal((await dona.post(`${detalhe(linha.id)}editar/`, dados)).status, 302);
  const atual = await obter(linha.id);
  assert.equal(atual.tipo, "demanda");
  assert.equal(atual.tipo_demanda, "evento");
  const reabertura = await dona.get(`${detalhe(linha.id)}editar/`);
  assert.match(reabertura.texto, /<option value="evento"[^>]*selected[^>]*>Evento<\/option>/);
  const ficha = await dona.get(detalhe(linha.id));
  assert.equal(ficha.status, 200);
  assert.match(ficha.texto, /<dt>Tipo(?: da demanda)?<\/dt>\s*<dd[^>]*>\s*(?:<[^>]+>)*Evento(?:<[^>]+>)*\s*<\/dd>/);
  const quadro = await dona.get(`/demandas/${c.quadro}/`);
  assert.match(quadro.texto, new RegExp(`data-cartao="${linha.id}"`));
  assert.match(quadro.texto, />Evento<\/span>/);
});

test("criação rápida usa Geral e POST antigo de edição preserva o tipo já escolhido", async () => {
  const c = await cenario();
  const rapidos = campos(c);
  delete rapidos.tipo_demanda;
  const geral = await criar(c, rapidos);
  assert.equal(geral.tipo_demanda, "geral");
  const evento = await criar(c);
  const antigos = campos(c, { titulo: evento.titulo, versao: evento.atualizado_em, texto: "Descrição atualizada por formulário antigo" });
  delete antigos.tipo_demanda;
  await dona.get(`${detalhe(evento.id)}editar/`);
  assert.equal((await dona.post(`${detalhe(evento.id)}editar/`, antigos)).status, 302);
  const atual = await obter(evento.id);
  assert.equal(atual.tipo_demanda, "evento");
  assert.equal(atual.texto, antigos.texto);
});

test("tipo de demanda inválido é recusado tanto na criação como na edição", async () => {
  const c = await cenario();
  const invalidos = campos(c, { tipo_demanda: "nao-existe" });
  const caminho = `/demandas/cartoes/novo/?lista=${c.lista}`;
  await dona.get(caminho);
  const criacao = await dona.post(caminho, invalidos);
  assert.ok([200, 400].includes(criacao.status));
  assert.match(criacao.texto, /Faça uma escolha válida/);
  assert.equal(await app.banco.um("SELECT id FROM core_cartao WHERE titulo = ?", [invalidos.titulo]), undefined);
  const evento = await criar(c);
  await dona.get(`${detalhe(evento.id)}editar/`);
  const edicao = await dona.post(`${detalhe(evento.id)}editar/`, campos(c, { titulo: evento.titulo, tipo_demanda: "nao-existe", versao: evento.atualizado_em }));
  assert.ok([200, 400].includes(edicao.status));
  assert.match(edicao.texto, /Faça uma escolha válida/);
  const depois = await obter(evento.id);
  assert.equal(depois.tipo_demanda, "evento");
  assert.equal(depois.atualizado_em, evento.atualizado_em);
});

test("demanda do tipo Evento mantém prazo, prioridade e conclusão com movimento para Feito", async () => {
  const c = await cenario();
  const evento = await criar(c);
  assert.equal(String(evento.prazo).slice(0, 10), "2026-11-15");
  assert.equal(evento.prioridade, "alta");
  await dona.get(detalhe(evento.id));
  assert.equal((await dona.post(`${detalhe(evento.id)}concluir/`)).status, 302);
  const concluida = await obter(evento.id);
  assert.equal(concluida.tipo, "demanda");
  assert.equal(concluida.tipo_demanda, "evento");
  assert.equal(Number(concluida.concluida), 1);
  assert.equal(concluida.lista_id, c.feito);
  assert.equal(String(concluida.prazo).slice(0, 10), "2026-11-15");
  assert.equal(concluida.prioridade, "alta");
  assert.equal((await dona.post(`${detalhe(evento.id)}concluir/`)).status, 302);
  assert.equal(Number((await obter(evento.id)).concluida), 0);
});

test("anotações e separadores não oferecem nem adotam o tipo da demanda", async () => {
  const c = await cenario();
  for (const tipo of ["anotacao", "separador"]) {
    const caminho = `/demandas/cartoes/novo/?lista=${c.lista}&tipo=${tipo}`;
    assert.doesNotMatch((await dona.get(caminho)).texto, /name="tipo_demanda"/);
    const linha = await criar(c, campos(c, { titulo: `${tipo} ${++sequencia}` }), tipo);
    assert.equal(linha.tipo, tipo);
    assert.equal(linha.tipo_demanda, "geral", "campo forjado fora do formulário não classifica outros cartões");
    assert.doesNotMatch((await dona.get(`${detalhe(linha.id)}editar/`)).texto, /name="tipo_demanda"/);
  }
});

test("alterar o tipo respeita edição do quadro, leitura, privacidade e CSRF", async () => {
  const c = await cenario();
  const linha = await criar(c, campos(c, { tipo_demanda: "geral" }));
  for (const [login, podeEditar] of [["editor", 1], ["leitor", 0]]) {
    await app.banco.inserir("core_quadromembro", { quadro_id: c.quadro, usuario_id: contas[login], pode_editar: podeEditar });
  }
  const caminho = `${detalhe(linha.id)}editar/`;
  assert.equal((await leitor.get(detalhe(linha.id))).status, 200);
  assert.equal((await leitor.get(caminho)).status, 403);
  assert.equal((await leitor.post(caminho, campos(c, { titulo: linha.titulo }))).status, 403);
  assert.equal((await externo.get(caminho)).status, 404);
  await externo.get("/demandas/");
  assert.equal((await externo.post(caminho, campos(c, { titulo: linha.titulo }))).status, 404);
  await editor.get(caminho);
  assert.equal((await editor.post(caminho, campos(c, { titulo: linha.titulo }), { comCsrf: false })).status, 403);
  assert.equal((await obter(linha.id)).tipo_demanda, "geral");
  assert.equal((await editor.post(caminho, campos(c, { titulo: linha.titulo, versao: linha.atualizado_em }))).status, 302);
  assert.equal((await obter(linha.id)).tipo_demanda, "evento");
});
