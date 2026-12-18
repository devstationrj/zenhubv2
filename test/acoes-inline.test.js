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
    // Os quadros que já existem vão para o passado, na ordem em que estão. Datas escritas
    // por extenso: datetime() só existe no SQLite e o CI roda no PostgreSQL.
    const antigos = await app.banco.consultar("SELECT id FROM core_quadro WHERE dono_id = ? ORDER BY criado_em, id", [conta]);
    for (const [i, quadro] of antigos.entries()) {
      await app.banco.executar("UPDATE core_quadro SET criado_em = ? WHERE id = ?", [`2026-01-01 00:0${i}:00.000000`, quadro.id]);
    }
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
  assert.match(menu, /if \(!provedor\) return false;/, "sem provedor, o menu do navegador continua");
  assert.match(menu, /if \(abrirEm\(alvo, evento\.clientX, evento\.clientY\)\) evento\.preventDefault\(\);/, "só toma o clique quando o menu abriu");
  assert.match(menu, /window\.ZenMenu = \{ registrar: registrar/);
});

// ------------------------------------------------- as ações do botão direito (18/11/2026)

test("o cartão leva ao menu só os endereços do que a pessoa pode fazer; quem só vê só abre", async () => {
  const html = (await dona.get(`/demandas/${quadroId}/`)).texto;
  assert.match(html, /js\/menu-quadro\.js/);
  const marca = new RegExp(`data-cartao="${cartaoId}"[^>]*`).exec(html)[0];
  assert.match(marca, new RegExp(`data-menu-abrir="/demandas/cartoes/${cartaoId}/"`));
  assert.match(marca, new RegExp(`data-menu-editar="/demandas/cartoes/${cartaoId}/editar/[?]next=`));
  assert.match(marca, new RegExp(`data-menu-concluir="/demandas/cartoes/${cartaoId}/concluir/" data-menu-concluida="0"`));
  assert.match(marca, new RegExp(`data-menu-arquivar="/demandas/cartoes/${cartaoId}/arquivar/" data-menu-arquivado="0"`));
  assert.match(marca, new RegExp(`data-menu-excluir="/demandas/cartoes/${cartaoId}/excluir/"`));

  const idLeitor = await app.criarConta("so-ve", "Marketing");
  await app.banco.inserir("core_quadromembro", { quadro_id: quadroId, usuario_id: idLeitor, pode_editar: 0 });
  const leitor = app.navegador();
  await leitor.entrar("so-ve");
  const doLeitor = new RegExp(`data-cartao="${cartaoId}"[^>]*`).exec((await leitor.get(`/demandas/${quadroId}/`)).texto)[0];
  assert.match(doLeitor, /data-menu-abrir=/);
  assert.doesNotMatch(doLeitor, /data-menu-(editar|concluir|arquivar|excluir)=|data-mover=/);
  // E as rotas barram de qualquer jeito, mesmo com o endereço na mão.
  await leitor.get(`/demandas/${quadroId}/`);
  for (const [rota, corpo] of [["concluir", {}], ["arquivar", { arquivado: "1" }], ["mover", { lista: listaId }]]) {
    assert.equal((await leitor.post(`/demandas/cartoes/${cartaoId}/${rota}/`, corpo, fetch)).status, 403, rota);
  }
});

test("as rotas que o menu chama respondem ao envio de fundo: mover, concluir e arquivar", async () => {
  const novo = await g.criarCartao({ lista: listaId, titulo: "Do menu", tipo: "demanda" }, { id: (await app.banco.um("SELECT id FROM auth_user WHERE username = 'dona'")).id });
  const listas = await app.banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao, id", [quadroId]);
  const destino = listas[1].id;
  await dona.get(`/demandas/${quadroId}/`);
  const ver = () => app.banco.um("SELECT lista_id, concluida, arquivado FROM core_cartao WHERE id = ?", [novo]);

  assert.equal((await dona.post(`/demandas/cartoes/${novo}/mover/`, { de: listaId, lista: destino }, fetch)).status, 204);
  assert.equal((await ver()).lista_id, destino);
  // "de" desatualizado (alguém moveu antes): 409, e nada muda.
  assert.equal((await dona.post(`/demandas/cartoes/${novo}/mover/`, { de: listaId, lista: listaId }, fetch)).status, 409);
  assert.equal((await ver()).lista_id, destino);

  assert.equal((await dona.post(`/demandas/cartoes/${novo}/concluir/`, {}, fetch)).status, 204);
  assert.equal(Number((await ver()).concluida), 1);
  assert.equal((await dona.post(`/demandas/cartoes/${novo}/arquivar/`, { arquivado: "1" }, fetch)).status, 204);
  assert.equal(Number((await ver()).arquivado), 1);
  assert.equal((await dona.post(`/demandas/cartoes/${novo}/arquivar/`, { arquivado: "0" }, fetch)).status, 204);
  assert.equal(Number((await ver()).arquivado), 0);
});

test("trocar a cor pelo menu: só cor que existe, e quem só vê não troca", async () => {
  const html = (await dona.get(`/demandas/${quadroId}/`)).texto;
  assert.match(html, /data-menu-cores="\[\{&quot;valor&quot;:&quot;amarelo&quot;,&quot;rotulo&quot;:&quot;Amarelo&quot;\}/);
  assert.match(html, new RegExp(`data-menu-mudar-cor="/demandas/cartoes/${cartaoId}/cor/" data-menu-cor="amarelo"`));
  const cor = async () => (await app.banco.um("SELECT cor FROM core_cartao WHERE id = ?", [cartaoId])).cor;

  assert.equal((await dona.post(`/demandas/cartoes/${cartaoId}/cor/`, { cor: "roxo" }, fetch)).status, 204);
  assert.equal(await cor(), "roxo");
  for (const invalida of ["", "preto", "p999999", "roxo\" onload=\"x"]) {
    assert.equal((await dona.post(`/demandas/cartoes/${cartaoId}/cor/`, { cor: invalida }, fetch)).status, 422, invalida);
  }
  assert.equal(await cor(), "roxo");
  // Uma cor criada na paleta também vale.
  const { garantirCor } = await import("../backend/dominio/paleta.js");
  const criada = await garantirCor(app.banco, "#123456");
  assert.equal((await dona.post(`/demandas/cartoes/${cartaoId}/cor/`, { cor: criada }, fetch)).status, 204);
  assert.equal(await cor(), criada);

  const leitor = app.navegador();
  await leitor.entrar("so-ve");
  const doLeitor = (await leitor.get(`/demandas/${quadroId}/`)).texto;
  assert.doesNotMatch(doLeitor, /data-menu-cores=|data-menu-mudar-cor=|data-menu-duplicar=/);
  assert.equal((await leitor.post(`/demandas/cartoes/${cartaoId}/cor/`, { cor: "azul" }, fetch)).status, 403);
  assert.equal((await leitor.post(`/demandas/cartoes/${cartaoId}/duplicar/`, {}, fetch)).status, 403);
  assert.equal((await leitor.post(`/demandas/cartoes/${cartaoId}/cor/`, { cor: "azul" }, { comCsrf: false })).status, 403);
  assert.equal(await cor(), criada);
});

test("duplicar: a cópia nasce logo abaixo, aberta, com o conteúdo e o checklist desmarcado", async () => {
  const idDona = (await app.banco.um("SELECT id FROM auth_user WHERE username = 'dona'")).id;
  const original = await g.criarCartao({ lista: listaId, titulo: "Roteiro", texto: "Três blocos", tipo: "demanda", prioridade: "alta", prazo: "2026-12-01", cor: "azul" }, { id: idDona });
  await app.banco.inserir("core_cartaoitem", { cartao_id: original, grupo: "Checklist", texto: "Gravar", feito: 1, posicao: 0 });
  await app.banco.inserir("core_cartaocomentario", { cartao_id: original, usuario_id: idDona, autor_externo: "", texto: "não vai", criado_em: "2026-11-18 10:00:00.000000" });
  await app.banco.executar("UPDATE core_cartao SET concluida = 1, responsavel_id = ?, imagem = 'quadros/x.png' WHERE id = ?", [idDona, original]);
  const antes = Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_cartao WHERE lista_id = ?", [listaId])).n);
  await dona.get(`/demandas/${quadroId}/`);

  assert.equal((await dona.post(`/demandas/cartoes/${original}/duplicar/`, {}, fetch)).status, 204);
  const copia = await app.banco.um("SELECT * FROM core_cartao WHERE titulo = 'Roteiro (cópia)'");
  const o = await app.banco.um("SELECT * FROM core_cartao WHERE id = ?", [original]);
  assert.equal(Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_cartao WHERE lista_id = ?", [listaId])).n), antes + 1);
  assert.equal(copia.lista_id, listaId);
  assert.equal(copia.posicao, o.posicao + 1, "logo abaixo do original");
  assert.deepEqual([copia.texto, copia.tipo, copia.prioridade, copia.cor, String(copia.prazo).slice(0, 10)], ["Três blocos", "demanda", "alta", "azul", "2026-12-01"]);
  assert.deepEqual([Number(copia.concluida), Number(copia.arquivado), copia.responsavel_id, copia.imagem, copia.criado_por_id], [0, 0, null, "", idDona]);
  const itens = await app.banco.consultar("SELECT texto, feito FROM core_cartaoitem WHERE cartao_id = ?", [copia.id]);
  assert.deepEqual(itens.map((i) => [i.texto, Number(i.feito)]), [["Gravar", 0]]);
  assert.equal(Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_cartaocomentario WHERE cartao_id = ?", [copia.id])).n), 0);
  // As posições da lista continuam sem repetição.
  const posicoes = (await app.banco.consultar("SELECT posicao FROM core_cartao WHERE lista_id = ?", [listaId])).map((c) => c.posicao);
  assert.equal(new Set(posicoes).size, posicoes.length);
  // O original não mudou.
  assert.deepEqual([o.titulo, Number(o.concluida)], ["Roteiro", 1]);
  // Título no limite: a cópia continua cabendo nos 200 caracteres.
  const longo = await g.criarCartao({ lista: listaId, titulo: "T".repeat(200), tipo: "demanda" }, { id: idDona });
  assert.equal((await dona.post(`/demandas/cartoes/${longo}/duplicar/`, {}, fetch)).status, 204);
  assert.ok((await app.banco.um("SELECT titulo FROM core_cartao WHERE titulo LIKE ?", ["T%(cópia)"])).titulo.length <= 200);
});

test("o menu do quadro não monta HTML com texto de ninguém e manda o token de CSRF", () => {
  const fonte = readFileSync(new URL("../frontend/static/js/menu-quadro.js", import.meta.url), "utf8");
  assert.doesNotMatch(fonte, /innerHTML\s*=/);
  assert.doesNotMatch(fonte, /eval\(/);
  const menu = readFileSync(new URL("../frontend/static/js/menu-contexto.js", import.meta.url), "utf8");
  assert.match(menu, /"X-Requested-With": "fetch", "X-CSRF-Token": /);
  assert.match(fonte, /window\.ZenMenu\.enviar/);
  assert.match(fonte, /ZenMenu\.registrar\("cartao"/);
  assert.match(fonte, /ZenMenu\.registrar\("lista"/);
});
