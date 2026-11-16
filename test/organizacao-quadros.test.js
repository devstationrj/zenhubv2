import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { criarGravacoesDosQuadros, quadrosDaConta } from "../backend/dominio/quadros.js";
import { abrirEventos, subir } from "./apoio-web.js";
let app, g, ana, beto, a, b;
const fetch = { cabecalhos: { "X-Requested-With": "fetch" } };
const ordemDe = async (id, grupo = "meus") => (await quadrosDaConta(app.banco, { id }, "2026-10-22"))[grupo].map(q => q.id);
const ordenar = (n, ids, quadro, antes = "", grupo = "meus") => n.post("/demandas/ordenar/", { quadro, antes, grupo, ordem: ids.join(",") }, fetch);
before(async () => {
  app = await subir(); g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  a = await app.criarConta("ana", "Marketing"); b = await app.criarConta("beto", "Diretoria");
  ana = app.navegador(); beto = app.navegador();
  await ana.entrar("ana"); await beto.entrar("beto"); await ana.get("/demandas/"); await beto.get("/demandas/");
});
after(() => app.encerrar());
test("a ordem começa pela criação (o quadro novo entra no fim), fica salva por conta e funciona sem JavaScript", async () => {
  // Criados nesta ordem, com nomes fora da ordem alfabética: o que manda é a criação (16/11/2026).
  const x = await g.criarQuadro({ id: a }, "Zeta"), y = await g.criarQuadro({ id: a }, "Alfa"), z = await g.criarQuadro({ id: a }, "Beta");
  assert.deepEqual(await ordemDe(a), [x, y, z]);
  assert.equal((await ordenar(ana, [x, y, z], z, x)).status, 204);
  assert.deepEqual(await ordemDe(a), [z, x, y]);
  const html = (await ana.get("/demandas/")).texto;
  assert.ok(html.indexOf(`data-quadro-id="${z}"`) < html.indexOf(`data-quadro-id="${x}"`));
  assert.match(html, /data-ordenar-quadros="meus"/);
  const r = await ana.post("/demandas/ordenar/", { quadro: z, grupo: "meus", ordem: [z, x, y].join(","), direcao: "descer" });
  assert.equal(r.status, 302); assert.deepEqual(await ordemDe(a), [x, z, y]);
  const outraAba = app.navegador(); await outraAba.entrar("ana");
  const recarregado = (await outraAba.get("/demandas/")).texto;
  assert.ok(recarregado.indexOf(`data-quadro-id="${z}"`) < recarregado.indexOf(`data-quadro-id="${y}"`));
});
test("quem só lê pode ordenar os compartilhados sem mudar a ordem do dono", async () => {
  const meus = await ordemDe(a);
  for (const id of meus) await g.definirMembro(id, b, false);
  const dela = await ordemDe(a), dele = await ordemDe(b, "compartilhados");
  assert.equal((await ordenar(beto, dele, dele.at(-1), dele[0], "compartilhados")).status, 204);
  assert.equal((await ordemDe(b, "compartilhados"))[0], dele.at(-1));
  assert.deepEqual(await ordemDe(a), dela);
  assert.equal((await ordenar(beto, dele, dele[0], "", "meus")).status, 409);
});
test("não aceita quadro alheio, grupo trocado, lista incompleta ou antiga", async () => {
  const ids = await ordemDe(a);
  const alheio = await g.criarQuadro({ id: b }, "Privado do Beto");
  for (const [ordem, id, antes, grupo] of [[ids, alheio, ids[0], "meus"], [ids, ids[0], alheio, "meus"], [ids.slice(1), ids[1], "", "meus"], [ids, ids[0], "", "compartilhados"], [[ids[0], ids[0], ids[2]], ids[0], "", "meus"]]) {
    assert.equal((await ordenar(ana, ordem, id, antes, grupo)).status, 409);
    assert.deepEqual(await ordemDe(a), ids);
  }
  await g.criarQuadro({ id: a }, "Novo durante o gesto");
  assert.equal((await ordenar(ana, ids, ids[0])).status, 409);
});
test("valida os campos e exige CSRF", async () => {
  const ids = await ordemDe(a), campos = { quadro: ids[0], grupo: "meus", ordem: ids.join(","), antes: "" };
  assert.equal((await ana.post("/demandas/ordenar/", campos, { ...fetch, comCsrf: false })).status, 403);
  for (const extra of [{ quadro: "abc" }, { antes: "abc" }, { ordem: "" }, { ordem: ["1", "2"] }, { grupo: "todos" }]) assert.equal((await ana.post("/demandas/ordenar/", { ...campos, ...extra }, fetch)).status, 400);
});
test("a ordem avisa a própria conta por SSE", async () => {
  const eventos = await abrirEventos(app.base, ana.cookies, `assuntos=meus-quadros:${a}`);
  try {
    const ids = await ordemDe(a);
    assert.equal((await ordenar(ana, ids, ids[0])).status, 204);
    assert.ok(await eventos.esperar(ev => ev.some(e => e.evento === "mudou" && e.dados.assunto === `meus-quadros:${a}`)));
  } finally { await eventos.fechar(); }
});
