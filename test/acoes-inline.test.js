// Escrever direto na tela (static/js/acoes-inline.js) e o gancho do botão direito
// (static/js/menu-contexto.js): o que o servidor manda tem de carregar o script e
// marcar os formulários; e cada rota que ele usa tem de aceitar o envio de fundo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { criarGravacoesDosQuadros } from "../backend/dominio/quadros.js";
import { subir } from "./apoio-web.js";

let app, g, dona, quadroId, listaId, cartaoId;
const fetch = { cabecalhos: { "X-Requested-With": "fetch" } };

before(async () => {
  app = await subir();
  g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  const conta = await app.criarConta("dona", "Marketing");
  dona = app.navegador();
  await dona.entrar("dona");
  quadroId = await g.criarQuadro({ id: conta }, "Escrever direto");
  listaId = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao, id", [quadroId])).id;
  cartaoId = await g.criarCartao({ lista: listaId, titulo: "Primeira", tipo: "demanda" }, { id: conta });
});
after(() => app.encerrar());

test("o quadro carrega os scripts e marca os formulários de escrever direto e o botão direito", async () => {
  const html = (await dona.get(`/demandas/${quadroId}/`)).texto;
  assert.match(html, /js\/acoes-inline\.js/);
  assert.match(html, /js\/menu-contexto\.js/);
  assert.match(html, new RegExp(`data-envio-vivo="cartao-${listaId}"`));
  assert.match(html, /data-envio-vivo="lista-nova"/);
  assert.match(html, /data-menu-contexto="cartao" data-cartao="\d+"/);
  assert.match(html, /data-lista="\d+" data-menu-contexto="lista"/);
});

test("o cartão aberto marca o comentário e o checklist, mantendo o nome do checklist entre envios", async () => {
  const html = (await dona.get(`/demandas/cartoes/${cartaoId}/`)).texto;
  assert.match(html, /class="comentario-criar"[^>]*data-envio-vivo="comentario"/);
  assert.match(html, /class="checklist-criar"[^>]*data-envio-vivo="checklist"/);
  assert.match(html, /name="grupo"[^>]*data-manter/);
});

test("criar cartão pela caixa da lista redireciona ao salvar e devolve o formulário quando falta o título", async () => {
  const ok = await dona.post(`/demandas/cartoes/novo/?next=/demandas/${quadroId}/`, { lista: String(listaId), prioridade: "media", titulo: "Pelo Enter" }, fetch);
  assert.equal(ok.status, 302);
  assert.equal(ok.local, `/demandas/${quadroId}/`);
  assert.ok(await app.banco.um("SELECT id FROM core_cartao WHERE titulo = 'Pelo Enter' AND lista_id = ?", [listaId]));

  const vazio = await dona.post(`/demandas/cartoes/novo/?next=/demandas/${quadroId}/`, { lista: String(listaId), prioridade: "media", titulo: "   " }, fetch);
  assert.equal(vazio.status, 200);
  assert.match(vazio.cabecalhos.get("content-type"), /text\/html/);
});

test("comentar e adicionar item do checklist respondem 204 ao envio de fundo e 422 com o motivo", async () => {
  assert.equal((await dona.post(`/demandas/cartoes/${cartaoId}/comentarios/`, { texto: "Enter enviou" }, fetch)).status, 204);
  const recusa = await dona.post(`/demandas/cartoes/${cartaoId}/comentarios/`, { texto: "" }, fetch);
  assert.equal(recusa.status, 422);
  assert.match(recusa.texto, /comentário/);
  assert.equal((await dona.post(`/demandas/cartoes/${cartaoId}/checklist/`, { grupo: "Checklist", texto: "Revisar" }, fetch)).status, 204);
});

test("quadro novo entra no fim, não na ordem do nome", async () => {
  const conta = (await app.banco.um("SELECT id FROM auth_user WHERE username = 'dona'")).id;
  const nomes = ["Zebra", "Abelha"];
  for (const nome of nomes) {
    await app.banco.executar("UPDATE core_quadro SET criado_em = datetime(criado_em, '-1 minute') WHERE dono_id = ?", [conta]);
    await g.criarQuadro({ id: conta }, nome);
  }
  const html = (await dona.get("/demandas/")).texto;
  const posicoes = ["Escrever direto", ...nomes].map((n) => html.indexOf(`>${n}<`) >= 0 ? html.indexOf(`>${n}<`) : html.indexOf(n));
  assert.ok(posicoes.every((p) => p >= 0), "os três quadros aparecem");
  assert.deepEqual([...posicoes].sort((a, b) => a - b), posicoes, "na ordem em que foram criados");
});

test("sem descrição o painel some: quem edita vê só a linha de acrescentar", async () => {
  const html = (await dona.get(`/demandas/cartoes/${cartaoId}/`)).texto;
  assert.doesNotMatch(html, /Sem descrição\./);
  assert.doesNotMatch(html, /<h2>Descrição<\/h2>/);
  assert.match(html, new RegExp(`class="cartao-adicionar-descricao" href="/demandas/cartoes/${cartaoId}/editar/\\?next=`));
  await app.banco.executar("UPDATE core_cartao SET texto = 'Roteiro do vídeo' WHERE id = ?", [cartaoId]);
  const com = (await dona.get(`/demandas/cartoes/${cartaoId}/`)).texto;
  assert.match(com, /<h2>Descrição<\/h2>/);
  assert.match(com, /Roteiro do vídeo/);
  assert.doesNotMatch(com, /cartao-adicionar-descricao/);
});

test("a demanda criada de dentro da coluna não mostra o seletor de lista; do geral, mostra", async () => {
  const daColuna = (await dona.get(`/demandas/cartoes/novo/?lista=${listaId}&next=/demandas/${quadroId}/`)).texto;
  assert.doesNotMatch(daColuna, /<select name="lista"/);
  assert.match(daColuna, new RegExp(`<input type="hidden" name="lista" value="${listaId}">`));
  assert.match(daColuna, /class="campo-fixo"[^>]*>Escrever direto · /);
  const geral = (await dona.get("/demandas/cartoes/novo/")).texto;
  assert.match(geral, /<select name="lista"/);
  // O valor escondido continua sendo validado: lista de outra pessoa é recusada.
  const outra = await dona.post(`/demandas/cartoes/novo/?lista=${listaId}&next=/demandas/${quadroId}/`, { lista: "999999", prioridade: "media", titulo: "Forjada" }, fetch);
  assert.notEqual(outra.status, 302);
  assert.equal(await app.banco.um("SELECT id FROM core_cartao WHERE titulo = 'Forjada'"), undefined);
});

test("os scripts não têm manipulador inline e o menu só toma o clique quando há provedor", () => {
  const inline = readFileSync(new URL("../frontend/static/js/acoes-inline.js", import.meta.url), "utf8");
  const menu = readFileSync(new URL("../frontend/static/js/menu-contexto.js", import.meta.url), "utf8");
  for (const fonte of [inline, menu]) {
    assert.doesNotMatch(fonte, /\binnerHTML\s*=/, "texto de outra pessoa nunca vira HTML");
    assert.doesNotMatch(fonte, /\beval\(/);
  }
  assert.match(inline, /"X-Requested-With": "fetch"/);
  assert.match(inline, /evento\.key !== "Enter" \|\| evento\.shiftKey/, "Shift+Enter continua quebrando linha");
  assert.match(menu, /if \(!provedor\) return;/, "sem provedor, o menu do navegador continua");
  assert.match(menu, /window\.ZenMenu = \{ registrar: registrar/);
});
