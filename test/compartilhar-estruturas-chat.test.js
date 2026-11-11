import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as chat from "../backend/dominio/chat.js";
import * as quadros from "../backend/dominio/quadros.js";
import { abrirEventos, subir } from "./apoio-web.js";
let app, g, gc, ana, beto, lia, raiz, ids = {}, conversa, geral;
const fetch = { cabecalhos: { "X-Requested-With": "fetch" } };
async function cenario() {
  const q = await g.criarQuadro({ id: ids.ana }, "Campanha privada");
  const [l, privada] = await app.banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [q]);
  const c = await g.criarCartao({ lista: l.id, tipo: "demanda", titulo: "Entrega compartilhável" }, { id: ids.ana });
  await g.criarCartao({ lista: privada.id, tipo: "demanda", titulo: `SEGREDO DE OUTRA LISTA ${q}` }, { id: ids.ana });
  return { q, l: l.id, privada: privada.id, c };
}
const enviar = (tipo, ref, editar = false) => ana.post(`/chat/${conversa}/compartilhar/`, { tipo, ref, ref_edicao: editar ? "1" : "0", texto: "Veja este conteúdo" }, fetch);
before(async () => {
  app = await subir(); await liberarAba(app.banco, "chat", true);
  g = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub }); gc = chat.criarGravacoesDoChat({ banco: app.banco, hub: app.hub });
  for (const nome of ["ana", "beto", "lia", "raiz"]) ids[nome] = await app.criarConta(nome, nome === "raiz" ? null : "Marketing", { superusuario: nome === "raiz" });
  [ana, beto, lia, raiz] = await Promise.all(Object.keys(ids).map(async nome => { const n = app.navegador(); await n.entrar(nome); await n.get("/demandas/"); return n; }));
  conversa = await gc.abrirDireta({ id: ids.ana }, ids.beto);
  geral = (await app.banco.um("SELECT id FROM core_conversa WHERE tipo = 'geral'")).id;
});
after(() => app.encerrar());
test("enviar quadro concede leitura, aparece nas Demandas e envia cartão com link", async () => {
  const { q } = await cenario();
  assert.equal((await beto.get(`/demandas/${q}/`)).status, 404);
  assert.equal((await enviar("quadro", q)).status, 204);
  assert.equal((await beto.get(`/demandas/${q}/`)).status, 200);
  assert.match((await beto.get("/demandas/")).texto, new RegExp(`data-quadro-id="${q}"`));
  assert.equal((await app.banco.um("SELECT pode_editar FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?", [q, ids.beto])).pode_editar, 0);
  assert.match((await beto.get(`/chat/${conversa}/`)).texto, /Quadro completo/);
  const mensagem = await app.banco.um("SELECT id FROM core_mensagem WHERE tipo = 'quadro' AND ref_id = ?", [q]);
  assert.equal((await ana.post(`/chat/mensagens/${mensagem.id}/apagar/`, {}, fetch)).status, 204);
  assert.equal((await beto.get(`/demandas/${q}/`)).status, 200, "o convite é gerenciado separadamente da mensagem");
  await g.removerMembro(q, ids.beto);
  assert.equal((await beto.get(`/demandas/${q}/`)).status, 404);
});
test("edição de quadro permite trabalhar e reenviar leitura preserva a edição", async () => {
  const { q, l } = await cenario();
  assert.equal((await enviar("quadro", q, true)).status, 204);
  assert.equal((await enviar("quadro", q, false)).status, 204);
  assert.equal((await app.banco.um("SELECT pode_editar FROM core_quadromembro WHERE quadro_id = ? AND usuario_id = ?", [q, ids.beto])).pode_editar, 1);
  assert.equal((await beto.post(`/demandas/${q}/listas/nova/`, { nome: "Lista do convidado" })).status, 302);
  assert.equal((await beto.get(`/demandas/${q}/compartilhar/`)).status, 403);
  assert.equal((await beto.post(`/chat/${conversa}/compartilhar/`, { tipo: "quadro", ref: q }, fetch)).status, 404);
  assert.equal((await beto.post(`/chat/${conversa}/compartilhar/`, { tipo: "lista", ref: l }, fetch)).status, 404);
});
test("lista compartilhada abre só seus cartões, sem nomes, pessoas ou dados das outras listas", async () => {
  const { q, l, privada, c } = await cenario();
  await app.banco.executar("UPDATE core_quadro SET descricao = ? WHERE id = ?", ["DESCRIÇÃO PRIVADA DO QUADRO", q]);
  assert.equal((await enviar("lista", l)).status, 204);
  const r = await beto.get(`/demandas/listas/${l}/`);
  assert.equal(r.status, 200); assert.match(r.texto, /Entrega compartilhável/);
  assert.doesNotMatch(r.texto, /SEGREDO DE OUTRA LISTA|DESCRIÇÃO PRIVADA DO QUADRO|data-mover-lista|data-alca-lista|lista-nova|quadro-pessoas/);
  assert.equal((await beto.get(`/demandas/${q}/`)).status, 404);
  assert.equal((await beto.get(`/demandas/listas/${privada}/`)).status, 404);
  assert.equal((await beto.get(`/demandas/cartoes/${c}/`)).status, 200);
  assert.equal((await beto.get(`/demandas/cartoes/${c}/editar/`)).status, 403);
  assert.match((await beto.get("/demandas/")).texto, /Listas compartilhadas comigo/);
  const home = (await beto.get("/")).texto; assert.match(home, /Entrega compartilhável/); assert.ok(!home.includes(`SEGREDO DE OUTRA LISTA ${q}`));
  assert.ok(await quadros.podeAcompanhar(app.banco, { id: ids.beto }, `lista:${l}`));
  assert.equal(await quadros.podeAcompanhar(app.banco, { id: ids.beto }, `quadro:${q}`), false);
});
test("editor de lista cria e edita cartões, sem mover a coluna ou alcançar outras listas", async () => {
  const { q, l, privada, c } = await cenario(); await enviar("lista", l, true);
  const edicao = await beto.get(`/demandas/cartoes/${c}/editar/`);
  assert.equal(edicao.status, 200); assert.doesNotMatch(edicao.texto, new RegExp(`<option value="${privada}"`));
  assert.equal((await beto.post(`/demandas/cartoes/${c}/checklist/`, { texto: "Conferir" })).status, 302);
  assert.equal((await beto.post(`/demandas/cartoes/${c}/mover/`, { lista: privada, de: l }, fetch)).status, 404);
  assert.equal((await beto.post(`/demandas/listas/${l}/mover/`, { direcao: "direita" }, fetch)).status, 403);
  for (const operacao of ["editar", "excluir", "arquivar"]) assert.equal((await beto.post(`/demandas/listas/${l}/${operacao}/`, { nome: "Mudança", arquivada: "1" })).status, 403);
  await beto.get(`/demandas/cartoes/novo/?lista=${l}`);
  assert.equal((await beto.post("/demandas/cartoes/novo/", { lista: l, titulo: "Nova na lista recebida", prioridade: "media" })).status, 302);
  assert.equal((await beto.post(`/demandas/${q}/listas/nova/`, { nome: "Invasão" })).status, 404);
  await g.definirMembro(q, ids.beto, false);
  assert.equal((await beto.post(`/demandas/cartoes/${c}/mover/`, { lista: privada, de: l }, fetch)).status, 404, "leitura do quadro não autoriza mover para outra lista");
  assert.equal((await app.banco.um("SELECT lista_id FROM core_cartao WHERE id = ?", [c])).lista_id, l);
});
test("dono ajusta o convite de lista e destinatário pode sair, sem afetar outros acessos", async () => {
  const { q, l, c } = await cenario(); await enviar("lista", l, true); await enviar("cartao", c);
  const pagina = await ana.get(`/demandas/listas/${l}/enviar-chat/`); assert.equal(pagina.status, 200); assert.match(pagina.texto, /Convites desta lista/);
  assert.equal((await ana.post(`/demandas/listas/${l}/enviar-chat/`, { acao: "papel", conta: ids.beto, papel: "leitor" })).status, 302);
  assert.equal((await beto.get(`/demandas/cartoes/${c}/editar/`)).status, 403);
  assert.equal((await beto.post(`/demandas/listas/${l}/sair/`)).status, 302);
  assert.equal((await beto.get(`/demandas/listas/${l}/`)).status, 404);
  assert.equal((await beto.get(`/demandas/cartoes/${c}/`)).status, 200, "cartão individual continua recebido");
  await enviar("lista", l); await g.definirMembro(q, ids.beto, false);
  assert.equal((await ana.post(`/demandas/listas/${l}/compartilhar/${ids.beto}/remover/`)).status, 302);
  assert.equal((await beto.get(`/demandas/listas/${l}/`)).status, 200, "acesso pelo quadro continua valendo");
});
test("só dono compartilha quadro/lista; CSRF, referência forjada e grupo não abrem acesso", async () => {
  const { q, l } = await cenario();
  for (const n of [beto, lia, raiz]) for (const [tipo, ref] of [["quadro", q], ["lista", l]]) {
    assert.equal((await n.post(`/chat/${conversa}/compartilhar/`, { tipo, ref }, fetch)).status, 404);
    assert.equal((await n.get(`/demandas/${tipo === "lista" ? "listas/" : ""}${ref}/enviar-chat/`)).status, 404);
  }
  assert.equal((await ana.post(`/chat/${conversa}/compartilhar/`, { tipo: "quadro", ref: q }, { ...fetch, comCsrf: false })).status, 403);
  assert.equal((await enviar("quadro", 2147483647)).status, 404);
  assert.equal((await enviar("qualquer", q)).status, 400);
  assert.equal((await ana.post(`/chat/${geral}/compartilhar/`, { tipo: "lista", ref: l, ref_edicao: "1" }, fetch)).status, 204);
  assert.equal((await beto.get(`/demandas/listas/${l}/`)).status, 404, "grupo envia link sem conceder acesso");
});
test("seletores incluem quadros, listas, demandas concluídas, anotações e separadores", async () => {
  const { q, l, c } = await cenario(); await g.alternarConcluida(c);
  for (const tipo of ["anotacao", "separador"]) await g.criarCartao({ lista: l, tipo, titulo: tipo }, { id: ids.ana });
  const dados = await chat.compartilhaveis(app.banco, { id: ids.ana }, { busca: "" , limite: 100 });
  assert.ok(dados.quadros.some(x => x.id === q)); assert.ok(dados.listas.some(x => x.id === l));
  assert.ok(dados.cartoes.some(x => x.id === c)); assert.ok(dados.cartoes.some(x => x.tipo === "anotacao")); assert.ok(dados.cartoes.some(x => x.tipo === "separador"));
  const recebidos = await chat.compartilhaveis(app.banco, { id: ids.lia });
  assert.ok(!recebidos.quadros.some(x => x.id === q)); assert.ok(!recebidos.listas.some(x => x.id === l));
});
test("mensagem e convite são recusados juntos se o destinatário foi bloqueado", async () => {
  const { q } = await cenario();
  await app.banco.executar("UPDATE auth_user SET is_active = 0 WHERE id = ?", [ids.beto]);
  try {
    assert.equal(await gc.enviar({ id: ids.ana }, { id: conversa, tipo: "direta" }, "", { tipo: "quadro", ref_id: q }), null);
    assert.ok(!await app.banco.um("SELECT id FROM core_quadromembro WHERE quadro_id = ?", [q]));
    assert.ok(!await app.banco.um("SELECT id FROM core_mensagem WHERE tipo = 'quadro' AND ref_id = ?", [q]));
  } finally { await app.banco.executar("UPDATE auth_user SET is_active = 1 WHERE id = ?", [ids.beto]); }
});
test("recebimento e alterações da lista atualizam o destinatário por SSE", async () => {
  const { l } = await cenario(); const ev = await abrirEventos(app.base, beto.cookies, `assuntos=meus-quadros:${ids.beto}`);
  try { assert.equal((await enviar("lista", l)).status, 204); assert.ok(await ev.esperar(es => es.some(e => e.evento === "mudou" && e.dados.assunto === `meus-quadros:${ids.beto}`))); }
  finally { await ev.fechar(); }
  const eventos = await abrirEventos(app.base, beto.cookies, `assuntos=lista:${l}`);
  try {
    await g.criarCartao({ lista: l, tipo: "demanda", titulo: "Recebida ao vivo" }, { id: ids.ana });
    assert.ok(await eventos.esperar(es => es.some(e => e.evento === "mudou" && e.dados.assunto === `lista:${l}`)));
    assert.match((await beto.get(`/demandas/listas/${l}/?parcial=principal`)).texto, /Recebida ao vivo/);
  } finally { await eventos.fechar(); }
});

test("excluir lista/quadro remove convites e posições sem quebrar as mensagens antigas", async () => {
  const { q, l } = await cenario(); await enviar("lista", l); await enviar("quadro", q);
  await app.banco.inserir("core_quadroordem", { usuario_id: ids.beto, quadro_id: q, posicao: 0 });
  await g.excluirLista(l);
  assert.ok(!await app.banco.um("SELECT id FROM core_listamembro WHERE lista_id = ?", [l]));
  assert.equal((await beto.get(`/demandas/listas/${l}/`)).status, 404);
  assert.match((await beto.get(`/chat/${conversa}/`)).texto, /Lista indisponível/);
  await g.excluirQuadro(q);
  assert.ok(!await app.banco.um("SELECT id FROM core_quadroordem WHERE quadro_id = ?", [q]));
  assert.equal((await beto.get(`/demandas/${q}/`)).status, 404);
  assert.match((await beto.get(`/chat/${conversa}/`)).texto, /Quadro indisponível/);
});
test("editor de lista conclui a demanda e ela fica na lista dele, sem ir para o Feito do quadro", async () => {
  const { l, c } = await cenario(); await enviar("lista", l, true);
  await beto.get(`/demandas/listas/${l}/`);
  const r = await beto.post(`/demandas/cartoes/${c}/concluir/`, {});
  assert.equal(r.status, 302);
  assert.match(r.local, new RegExp(`/demandas/listas/${l}/`), "volta para a lista, não para o quadro que ele não vê");
  const cartao = await app.banco.um("SELECT lista_id, concluida FROM core_cartao WHERE id = ?", [c]);
  assert.equal(cartao.lista_id, l, "o cartão continua na lista compartilhada");
  assert.equal(Boolean(cartao.concluida), true);
});
