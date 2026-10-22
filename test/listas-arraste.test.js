import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { criarGravacoesDosQuadros } from "../backend/dominio/quadros.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app, g, dona, editor, leitor, externo, raiz;
const contas = {};
const fetch = { cabecalhos: { "X-Requested-With": "fetch" } };
const listasDe = async (id) => (await app.banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao, id", [id])).map((l) => l.id);
const mover = (quem, id, ordem, antes = "", arquivadas = "0") => quem.post(`/demandas/listas/${id}/mover/`, { antes: String(antes), ordem: ordem.join(","), arquivadas }, fetch);
async function quadro() {
  const id = await g.criarQuadro({ id: contas.dona }, "Organização das listas");
  await g.criarLista(id, "Ideias");
  return { id, listas: await listasDe(id) };
}
before(async () => {
  app = await subir();
  g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  for (const [nome, grupo, superusuario] of [["dona", "Marketing"], ["editor", "Marketing"], ["leitor", "Diretoria"], ["externo", "Marketing"], ["raiz", null, true]]) {
    contas[nome] = await app.criarConta(nome, grupo, { superusuario });
  }
  [dona, editor, leitor, externo, raiz] = await Promise.all(Object.keys(contas).map(async (nome) => {
    const n = app.navegador(); await n.entrar(nome); await n.get("/demandas/"); return n;
  }));
});
after(() => app.encerrar());

test("arrastar uma lista para o meio e o fim salva a ordem sem mudar os cartões", async () => {
  const { id, listas: [a, b, c, d] } = await quadro();
  await g.criarCartao({ lista: a, titulo: "Entrega", tipo: "demanda" }, { id: contas.dona });
  const cartoes = await app.banco.consultar("SELECT id, lista_id, posicao FROM core_cartao");
  assert.equal((await mover(dona, a, [a, b, c, d], d)).status, 204);
  assert.deepEqual(await listasDe(id), [b, c, a, d]);
  assert.equal((await mover(dona, b, [b, c, a, d])).status, 204);
  assert.deepEqual(await listasDe(id), [c, a, d, b]);
  assert.equal((await mover(dona, b, [c, a, d, b], c)).status, 204);
  assert.deepEqual(await listasDe(id), [b, c, a, d]);
  assert.deepEqual(await app.banco.consultar("SELECT id, lista_id, posicao FROM core_cartao"), cartoes);
  assert.deepEqual((await app.banco.consultar("SELECT posicao FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [id])).map((l) => l.posicao), [0, 1, 2, 3]);
  const html = (await dona.get(`/demandas/${id}/`)).texto;
  assert.match(html, new RegExp(`data-mover-lista="/demandas/listas/${a}/mover/"`));
  assert.match(html, /data-alca-lista/);
  assert.match(html, new RegExp(`aria-controls="lista-menu-${a}"`));
});

test("editor pode ordenar; leitor e contas de fora não podem", async () => {
  const { id, listas } = await quadro();
  await g.definirMembro(id, contas.editor, true);
  await g.definirMembro(id, contas.leitor, false);
  assert.equal((await mover(editor, listas[3], listas, listas[0])).status, 204);
  const atual = await listasDe(id);
  for (const [quem, status] of [[leitor, 403], [externo, 404], [raiz, 404]]) {
    assert.equal((await mover(quem, atual[0], atual)).status, status);
  }
  assert.deepEqual(await listasDe(id), atual);
  const html = (await leitor.get(`/demandas/${id}/`)).texto;
  assert.doesNotMatch(html, /data-mover-lista|data-alca-lista/);
  assert.match(html, /data-navegar-quadro/, "quem lê também pode puxar o fundo");
});

test("CSRF continua obrigatório e o menu anterior continua funcionando", async () => {
  const { id, listas } = await quadro();
  const rota = `/demandas/listas/${listas[0]}/mover/`;
  assert.equal((await dona.post(rota, { antes: "", ordem: listas.join(","), arquivadas: "0" }, { ...fetch, comCsrf: false })).status, 403);
  assert.deepEqual(await listasDe(id), listas);
  const menu = await dona.post(rota, { direcao: "direita" });
  assert.equal(menu.status, 302);
  assert.equal(menu.local, `/demandas/${id}/`);
  assert.deepEqual(await listasDe(id), [listas[1], listas[0], ...listas.slice(2)]);
});

test("ordem antiga, incompleta, duplicada ou destino alheio não sobrescrevem o quadro", async () => {
  const { id, listas: [a, b, c, d] } = await quadro();
  const { listas: [alheia] } = await quadro();
  for (const [ordem, antes] of [[[a, b, c], d], [[a, b, c, c], d], [[a, b, c, alheia], d], [[a, b, c, d], alheia], [[a, b, c, d], a], [[a, b, c, d], 2147483647]]) {
    assert.equal((await mover(dona, a, ordem, antes)).status, 409);
    assert.deepEqual(await listasDe(id), [a, b, c, d]);
  }
  assert.equal((await mover(dona, d, [a, b, c, d], a)).status, 204);
  assert.equal((await mover(dona, b, [a, b, c, d])).status, 409);
  assert.deepEqual(await listasDe(id), [d, a, b, c]);
  assert.equal((await mover(dona, 2147483647, [d, a, b, c])).status, 404);
});

test("campos inválidos são recusados antes de gravar", async () => {
  const { id, listas } = await quadro();
  const campos = { antes: "", ordem: listas.join(","), arquivadas: "0" };
  for (const extra of [{ antes: "abc" }, { antes: "0" }, { antes: ["", "1"] }, { ordem: "" }, { ordem: "1,abc" }, { ordem: ["1", "2"] }, { arquivadas: "sim" }]) {
    assert.equal((await dona.post(`/demandas/listas/${listas[0]}/mover/`, { ...campos, ...extra }, fetch)).status, 400);
  }
  assert.deepEqual(await listasDe(id), listas);
});

test("listas arquivadas ocultas conservam o lugar e a tela de arquivos ordena todas", async () => {
  const { id, listas: [a, b, c, d] } = await quadro();
  await app.banco.executar("UPDATE core_lista SET arquivada = 1 WHERE id = ?", [b]);
  assert.equal((await mover(dona, d, [a, c, d], a)).status, 204);
  assert.deepEqual(await listasDe(id), [d, b, a, c]);
  assert.equal((await mover(dona, b, [d, a, c], a)).status, 409, "arquivada não pode ser forjada na tela normal");
  assert.equal((await mover(dona, b, [d, b, a, c], d, "1")).status, 204);
  assert.deepEqual(await listasDe(id), [b, d, a, c]);
  assert.match((await dona.get(`/demandas/${id}/?estado=arquivados`)).texto, /data-listas-arquivadas="1"/);
});

test("criar ou arquivar uma lista durante o gesto invalida a ordem anterior", async () => {
  const { id, listas } = await quadro();
  const nova = await g.criarLista(id, "Nova durante o arraste");
  assert.equal((await mover(dona, listas[0], listas)).status, 409);
  const atual = [...listas, nova];
  await app.banco.executar("UPDATE core_lista SET arquivada = 1 WHERE id = ?", [listas[1]]);
  assert.equal((await mover(dona, listas[0], atual)).status, 409);
  assert.deepEqual(await listasDe(id), atual);
});

test("reordenar avisa os participantes por SSE", async () => {
  const { id, listas } = await quadro();
  await g.definirMembro(id, contas.leitor, false);
  const eventos = await abrirEventos(app.base, leitor.cookies, `assuntos=quadro:${id}`);
  try {
    assert.equal((await mover(dona, listas[0], listas)).status, 204);
    assert.ok(await eventos.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === `quadro:${id}`)));
    const html = (await leitor.get(`/demandas/${id}/?parcial=principal`)).texto;
    assert.ok(html.indexOf(`data-lista="${listas[1]}"`) < html.indexOf(`data-lista="${listas[0]}"`));
  } finally { await eventos.fechar(); }
});
