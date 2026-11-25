import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { liberarAba } from "../backend/dominio/configuracao.js";
import * as quadros from "../backend/dominio/quadros.js";
import * as repo from "../backend/dominio/repositorio.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app, ana, caio, intruso, contas, direta, gravar;
let sequencia = 0;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const usuarioCaio = () => ({ id: contas.caio });
const recebidas = () => quadros.demandasRecebidasNoChat(app.banco, usuarioCaio(), "2026-10-22");
const mudou = (fluxo, assunto) => fluxo.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === assunto));

before(async () => {
  app = await subir();
  await liberarAba(app.banco, "chat", true);
  contas = {};
  for (const nome of ["ana", "caio", "intruso"]) contas[nome] = await app.criarConta(nome, "Marketing");
  [ana, caio, intruso] = await Promise.all(Object.keys(contas).map(async (nome) => {
    const n = app.navegador();
    await n.entrar(nome);
    return n;
  }));
  await ana.get("/chat/1/");
  const r = await ana.post(`/chat/com/${contas.caio}/`);
  direta = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
  gravar = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
});
after(() => app.encerrar());

async function cenario() {
  const quadro = await gravar.criarQuadro({ id: contas.ana }, `Quadro ${++sequencia}`);
  const lista = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [quadro])).id;
  const criar = (titulo) => repo.inserir(app.banco, "cartao", {
    titulo, tipo: "demanda", lista, prioridade: "alta", posicao: 0,
    criado_por: contas.ana, prazo: "2026-12-01",
  });
  const cartao = await criar(`Demanda recebida ${sequencia}`);
  const secreto = await criar(`Demanda privada ${sequencia}`);
  return { quadro, lista, cartao, secreto };
}

async function compartilhar(cartao, { conversa = direta, texto = "Veja esta demanda" } = {}) {
  await ana.get(`/chat/${conversa}/`);
  return ana.post(`/chat/${conversa}/compartilhar/`, { tipo: "cartao", ref: cartao, texto }, fundo);
}

test("enviar na direta atualiza Demandas por SSE e da leitura apenas do cartao original", async () => {
  const { quadro, cartao, secreto } = await cenario();
  assert.equal((await caio.get(`/demandas/cartoes/${cartao}/`)).status, 404);
  const fluxo = await abrirEventos(app.base, caio.cookies, `assuntos=meus-quadros:${contas.caio}`);
  try {
    assert.equal((await compartilhar(cartao)).status, 204);
    assert.ok(await mudou(fluxo, `meus-quadros:${contas.caio}`));
    const lista = (await caio.get("/demandas/?parcial=principal")).texto;
    assert.match(lista, /Recebidas pelo chat/);
    assert.match(lista, new RegExp(`href="/demandas/cartoes/${cartao}/"`));
    assert.ok(!lista.includes(`Demanda privada ${sequencia}`));
    const detalhe = await caio.get(`/demandas/cartoes/${cartao}/`);
    assert.equal(detalhe.status, 200);
    assert.match(detalhe.texto, /Recebida pelo chat · só leitura/);
    assert.match(detalhe.texto, /Voltar às demandas/);
    assert.equal((await caio.get(`/demandas/${quadro}/`)).status, 404);
    assert.equal((await caio.get(`/demandas/cartoes/${secreto}/`)).status, 404);
    assert.equal((await intruso.get(`/demandas/cartoes/${cartao}/`)).status, 404);
    for (const acao of ["editar", "excluir", "concluir", "mover"]) {
      assert.equal((await caio.post(`/demandas/cartoes/${cartao}/${acao}/`, {}, fundo)).status, 403, acao);
    }
    assert.ok(await quadros.podeAcompanhar(app.banco, usuarioCaio(), `cartao:${cartao}`));
    assert.ok(!await quadros.podeAcompanhar(app.banco, usuarioCaio(), `quadro:${quadro}`));
  } finally { await fluxo.fechar(); }
});

test("reenvio nao duplica a demanda nem as contagens; quem ja edita o quadro continua editando", async () => {
  const { quadro, cartao } = await cenario();
  await compartilhar(cartao);
  await compartilhar(cartao);
  assert.equal((await recebidas()).filter((c) => c.id === cartao).length, 1);
  const visao = await quadros.demandasNaVisao(app.banco, usuarioCaio(), "2026-10-22", "America/Sao_Paulo");
  assert.equal(visao.abertas, (await recebidas()).length);
  await app.banco.inserir("core_quadromembro", { quadro_id: quadro, usuario_id: contas.caio, pode_editar: 1 });
  const acesso = await quadros.acessoPeloCartao(app.banco, usuarioCaio(), cartao);
  assert.equal(acesso.papel, "editor");
  assert.equal(acesso.pode_editar, true);
  assert.equal((await caio.get(`/demandas/cartoes/${cartao}/editar/`)).status, 200);
});

test("a geral nao abre o quadro; referencia alheia, envio invalido e falta de CSRF nao dao acesso", async () => {
  const { cartao, secreto } = await cenario();
  assert.equal((await compartilhar(cartao, { conversa: 1 })).status, 204);
  assert.equal((await caio.get(`/demandas/cartoes/${cartao}/`)).status, 404);
  await intruso.get("/chat/1/");
  assert.equal((await intruso.post(`/chat/${direta}/compartilhar/`, { tipo: "cartao", ref: cartao }, fundo)).status, 404);
  assert.equal((await intruso.post("/chat/1/compartilhar/", { tipo: "cartao", ref: cartao }, fundo)).status, 404);
  assert.equal((await compartilhar(secreto, { texto: "x".repeat(2001) })).status, 422);
  assert.equal((await caio.get(`/demandas/cartoes/${secreto}/`)).status, 404);
  assert.equal((await ana.post(`/chat/${direta}/compartilhar/`, { tipo: "cartao", ref: secreto }, { ...fundo, comCsrf: false })).status, 403);
  assert.equal((await caio.get(`/demandas/cartoes/${secreto}/`)).status, 404);
});

test("alteracoes do original chegam por SSE e alteracoes de outro cartao nao vazam seu titulo", async () => {
  const { cartao, secreto } = await cenario();
  await compartilhar(cartao);
  const fluxo = await abrirEventos(app.base, caio.cookies, `assuntos=cartao:${cartao},cartao:${secreto},meus-quadros:${contas.caio}`);
  try {
    await ana.get(`/demandas/cartoes/${cartao}/`);
    assert.equal((await ana.post(`/demandas/cartoes/${cartao}/concluir/`, {}, fundo)).status, 204);
    assert.ok(await mudou(fluxo, `cartao:${cartao}`));
    assert.equal((await recebidas()).find((c) => c.id === cartao).concluida, true);
    fluxo.eventos.length = 0;
    await ana.get(`/demandas/cartoes/${secreto}/`);
    await ana.post(`/demandas/cartoes/${secreto}/concluir/`, {}, fundo);
    assert.ok(await mudou(fluxo, `meus-quadros:${contas.caio}`));
    assert.ok(!JSON.stringify(fluxo.eventos).includes(`Demanda privada ${sequencia}`));
    assert.ok(!fluxo.eventos.some((e) => e.dados.assunto === `cartao:${secreto}`));
  } finally { await fluxo.fechar(); }
});

test("limpar a conversa preserva a demanda; apagar a ultima mensagem de compartilhamento retira o acesso", async () => {
  const { cartao } = await cenario();
  await compartilhar(cartao);
  await compartilhar(cartao);
  await caio.get(`/chat/${direta}/`);
  assert.equal((await caio.post(`/chat/${direta}/apagar/`, {}, fundo)).status, 204);
  assert.equal((await caio.get(`/demandas/cartoes/${cartao}/`)).status, 200);
  const msgs = await app.banco.consultar("SELECT id FROM core_mensagem WHERE tipo = 'cartao' AND ref_id = ? ORDER BY id", [cartao]);
  await ana.get(`/chat/${direta}/`);
  await ana.post(`/chat/mensagens/${msgs[0].id}/apagar/`, {}, fundo);
  assert.equal((await caio.get(`/demandas/cartoes/${cartao}/`)).status, 200);
  const fluxo = await abrirEventos(app.base, caio.cookies, `assuntos=cartao:${cartao},meus-quadros:${contas.caio}`);
  try {
    await ana.post(`/chat/mensagens/${msgs[1].id}/apagar/`, {}, fundo);
    assert.ok(await mudou(fluxo, `meus-quadros:${contas.caio}`));
    assert.equal((await caio.get(`/demandas/cartoes/${cartao}/`)).status, 404);
    assert.ok(!(await recebidas()).some((c) => c.id === cartao));
    fluxo.eventos.length = 0;
    await ana.get(`/demandas/cartoes/${cartao}/`);
    await ana.post(`/demandas/cartoes/${cartao}/concluir/`, {}, fundo);
    await new Promise((ok) => setTimeout(ok, 150));
    assert.ok(!fluxo.eventos.some((e) => e.dados.assunto === `cartao:${cartao}`), "assinatura antiga nao recebe mais atividade depois da revogacao");
    assert.ok(!fluxo.eventos.some((e) => e.dados.novidade), "assinatura antiga nao recebe frases depois da revogacao");
  } finally { await fluxo.fechar(); }
});

for (const alvo of ["cartao", "lista", "quadro"]) {
  test(`excluir ${alvo} retira a demanda recebida e atualiza a tela do destinatario`, async () => {
    const c = await cenario();
    await compartilhar(c.cartao);
    const fluxo = await abrirEventos(app.base, caio.cookies, `assuntos=meus-quadros:${contas.caio}`);
    try {
      if (alvo === "cartao") await gravar.excluirCartao(c.cartao);
      if (alvo === "lista") await gravar.excluirLista(c.lista);
      if (alvo === "quadro") await gravar.excluirQuadro(c.quadro);
      assert.ok(await mudou(fluxo, `meus-quadros:${contas.caio}`));
      assert.ok(!(await recebidas()).some((r) => r.id === c.cartao));
      assert.equal((await caio.get(`/demandas/cartoes/${c.cartao}/`)).status, 404);
    } finally { await fluxo.fechar(); }
  });
}
