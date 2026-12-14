import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as quadros from "../backend/dominio/quadros.js";
import { garantirCor } from "../backend/dominio/paleta.js";
import { analisarExportacao, confirmarImportacao, prepararImportacao } from "../backend/dominio/importacao-trello.js";
import { subir } from "./apoio-web.js";

let app, ana, bia, caio, contas, gravar, pasta;
let sequencia = 0;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
before(async () => {
  pasta = mkdtempSync(path.join(os.tmpdir(), "central-demandas-"));
  app = await subir({ config: { pastaMidia: pasta } });
  await liberarAba(app.banco, "chat", true);
  contas = {};
  for (const n of ["ana", "bia", "caio"]) contas[n] = await app.criarConta(n, "Marketing");
  [ana, bia, caio] = await Promise.all(Object.keys(contas).map(async (n) => { const b = app.navegador(); await b.entrar(n); return b; }));
  gravar = quadros.criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
});
after(async () => { await app.encerrar(); assert.ok(pasta.startsWith(path.join(os.tmpdir(), "central-demandas-"))); rmSync(pasta, { recursive: true, force: true }); });

async function cenario() {
  const quadro = await gravar.criarQuadro({ id: contas.ana }, `Editorial ${++sequencia}`, { descricao: "Planejamento das publicações", cor: "roxo" });
  const listas = await app.banco.consultar("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [quadro]);
  const cartao = await gravar.criarCartao({ titulo: `Publicação ${sequencia}`, texto: "Descrição visível no kanban <script>não executar</script>", tipo: "demanda", lista: listas[0].id, prioridade: "alta", etiquetas: '[{"nome":"Instagram","cor":"rosa"}]' }, { id: contas.ana });
  return { quadro, cartao, lista: listas[0].id, outraLista: listas[1].id };
}
async function compartilhar(cartao, quem = contas.bia, papel = "editor") {
  await ana.get(`/demandas/cartoes/${cartao}/`);
  const r = await ana.post(`/demandas/cartoes/${cartao}/enviar-chat/`, { conta: quem, papel, texto: "Vamos trabalhar nesta demanda" });
  assert.equal(r.status, 302, r.texto);
  return r.local;
}

test("quadros exibem identidade, descricoes e separadores reais; busca e etiquetas filtram no servidor", async () => {
  const c = await cenario();
  await gravar.criarCartao({ titulo: "JUNHO", tipo: "separador", cor: "azul", lista: c.lista }, { id: contas.ana });
  const t = (await ana.get(`/demandas/${c.quadro}/`)).texto;
  assert.match(t, /pagina-quadro/);
  assert.match(t, /quadro-cor-roxo/);
  assert.match(t, /cartao-separador cor-azul/);
  assert.match(t, /Descrição visível no kanban &lt;script&gt;/);
  assert.match(t, /etiqueta-equipe cor-rosa">Instagram/);
  assert.match((await ana.get(`/demandas/${c.quadro}/?q=publica&etiqueta=Instagram`)).texto, new RegExp(`data-cartao="${c.cartao}"`));
  assert.doesNotMatch((await ana.get(`/demandas/${c.quadro}/?q=inexistente`)).texto, new RegExp(`data-cartao="${c.cartao}"`));
  const home = (await ana.get("/demandas/")).texto;
  assert.match(home, /quadro-resumo/);
  assert.match(home, /Planejamento das publicações/);
  assert.match(home, /Trazer do Trello/);
});

test("personalizacao valida a capa, atualiza o quadro e remove a imagem antiga ao limpar", async () => {
  await ana.get("/demandas/novo/");
  const form = new FormData();
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4//8/AwAI/AL+GHpcqwAAAABJRU5ErkJggg==", "base64");
  form.set("_csrf", ana.csrf); form.set("nome", "Quadro com capa"); form.set("cor", "verde"); form.set("descricao", "Um quadro personalizado"); form.append("capa", new Blob([png], { type: "image/png" }), "fundo.png");
  const r = await ana.pedir("/demandas/novo/", { metodo: "POST", corpo: form });
  assert.equal(r.status, 302);
  const q = await app.banco.um("SELECT * FROM core_quadro WHERE nome = 'Quadro com capa'");
  assert.match(q.capa, /^fundos\//);
  assert.ok(existsSync(path.join(pasta, q.capa)));
  assert.ok((await ana.get(`/demandas/${q.id}/`)).texto.includes(`--quadro-capa:url('/media/${q.capa}')`));
  await ana.post(`/demandas/${q.id}/editar/`, { nome: q.nome, cor: "roxo", descricao: q.descricao, versao: q.atualizado_em, "capa-limpar": "1" });
  const atualizado = await app.banco.um("SELECT capa, cor FROM core_quadro WHERE id = ?", [q.id]);
  assert.equal(atualizado.capa, "");
  assert.equal(atualizado.cor, "roxo");
  assert.ok(!existsSync(path.join(pasta, q.capa)));
});

test("cor da demanda usa a paleta no cadastro, no quadro e na ficha; edicao antiga preserva a escolha", async () => {
  const c = await cenario();
  const cor = await garantirCor(app.banco, "#136B80");
  const formulario = await ana.get(`/demandas/cartoes/${c.cartao}/editar/`);
  assert.match(formulario.texto, new RegExp(`name="cor" value="${cor}"`));
  const dados = { titulo: "Demanda com cor própria", lista: c.lista, prioridade: "alta", texto: "Descrição", etiquetas: "", cor };
  assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/editar/`, dados)).status, 302);
  assert.equal((await app.banco.um("SELECT cor FROM core_cartao WHERE id = ?", [c.cartao])).cor, cor);
  assert.match((await ana.get(`/demandas/${c.quadro}/`)).texto, new RegExp(`cartao-demanda cor-${cor}`));
  const ficha = (await ana.get(`/demandas/cartoes/${c.cartao}/?parcial=ficha`)).texto;
  assert.match(ficha, new RegExp(`cartao-painel-cor cor-${cor}`));
  assert.match(ficha, /#136B80/);
  assert.match((await ana.get(`/demandas/cartoes/${c.cartao}/?parcial=corpo`)).texto, new RegExp(`cartao-painel-cor cor-${cor}`));
  const semCor = { ...dados };
  delete semCor.cor;
  assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/editar/`, semCor)).status, 302);
  assert.equal((await app.banco.um("SELECT cor FROM core_cartao WHERE id = ?", [c.cartao])).cor, cor);
  await gravar.definirMembro(c.quadro, contas.bia, false);
  await bia.get(`/demandas/cartoes/${c.cartao}/`);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/editar/`, { ...dados, cor: "verde" })).status, 403);
  assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/editar/`, { ...dados, cor: "inexistente" })).status, 200);
  assert.equal((await app.banco.um("SELECT cor FROM core_cartao WHERE id = ?", [c.cartao])).cor, cor);
  assert.equal((await ana.post("/demandas/cartoes/novo/", { ...dados, titulo: "Demanda criada com cor", cor: "verde" })).status, 302);
  assert.equal((await app.banco.um("SELECT cor FROM core_cartao WHERE titulo = 'Demanda criada com cor'")).cor, "verde");
});

test("edicao recebida no chat permite trabalhar no cartao sem listar, mover ou excluir o quadro", async () => {
  const c = await cenario();
  await compartilhar(c.cartao);
  const a = await quadros.acessoPeloCartao(app.banco, { id: contas.bia }, c.cartao);
  assert.equal(a.pode_editar, true);
  assert.equal(a.recebido_no_chat, true);
  assert.equal((await bia.get(`/demandas/${c.quadro}/`)).status, 404);
  const edicao = await bia.get(`/demandas/cartoes/${c.cartao}/editar/`);
  assert.equal(edicao.status, 200);
  assert.doesNotMatch(edicao.texto, /Fazendo|Feito/);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/editar/`, { titulo: "Texto atualizado pela Bia", lista: c.lista, prioridade: "alta", texto: "Combinado no chat", etiquetas: "Instagram, Revisão" })).status, 302);
  assert.equal((await app.banco.um("SELECT titulo FROM core_cartao WHERE id = ?", [c.cartao])).titulo, "Texto atualizado pela Bia");
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/mover/`, { lista: c.outraLista }, fundo)).status, 404);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/excluir/`, {}, fundo)).status, 403);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/arquivar/`, { arquivado: "1" }, fundo)).status, 403);
  assert.equal((await caio.get(`/demandas/cartoes/${c.cartao}/`)).status, 404);
});

test("receber edicao por cartao prevalece sobre leitura do quadro; leitor nao repassa edicao", async () => {
  const c = await cenario();
  await gravar.definirMembro(c.quadro, contas.bia, false);
  await compartilhar(c.cartao);
  assert.equal((await quadros.acessoPeloCartao(app.banco, { id: contas.bia }, c.cartao)).pode_editar, true);
  assert.equal((await quadros.acessoAoQuadro(app.banco, { id: contas.bia }, c.quadro)).pode_editar, false);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/mover/`, { lista: c.outraLista }, fundo)).status, 404, "edição individual não permite mover para outra lista de um quadro só de leitura");
  await compartilhar(c.cartao, contas.caio, "leitor");
  await caio.get(`/demandas/cartoes/${c.cartao}/`);
  assert.equal((await caio.post(`/demandas/cartoes/${c.cartao}/enviar-chat/`, { conta: contas.bia, papel: "editor" })).status, 403);
});

test("checklist e comentarios validam acesso, ids de outro cartao e autoria; historico e contadores acompanham", async () => {
  const c = await cenario(), outro = await cenario();
  await compartilhar(c.cartao);
  await bia.get(`/demandas/cartoes/${c.cartao}/`);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/checklist/`, { grupo: "Publicação", texto: "Revisar roteiro" }, fundo)).status, 204);
  const i = await app.banco.um("SELECT id FROM core_cartaoitem WHERE cartao_id = ?", [c.cartao]);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/checklist/${i.id}/`, { feito: "1" }, fundo)).status, 204);
  assert.equal((await ana.post(`/demandas/cartoes/${outro.cartao}/checklist/${i.id}/`, { feito: "0" }, fundo)).status, 404);
  assert.equal((await caio.post(`/demandas/cartoes/${c.cartao}/checklist/`, { texto: "Ataque" }, fundo)).status, 404);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/comentarios/`, { texto: "<script>texto tratado como conteúdo</script>" }, fundo)).status, 204);
  const detalhe = await quadros.detalheDoCartao(app.banco, c.cartao, "2026-10-22");
  assert.equal(detalhe.checklist_feitos, 1);
  assert.equal(detalhe.checklist_total, 1);
  assert.equal(detalhe.comentarios_total, 1);
  const t = (await bia.get(`/demandas/cartoes/${c.cartao}/`)).texto;
  assert.match(t, /Conversa da demanda/);
  assert.match(t, /&lt;script&gt;texto tratado/);
  assert.match(t, /Histórico de atividades/);
  assert.equal(await app.banco.um("SELECT id FROM core_notificacao WHERE usuario_id = ? AND tipo = 'comentario'", [contas.ana]), undefined, "comentarios ficam na demanda; o sino acompanha a agenda");
  const comentario = await app.banco.um("SELECT id FROM core_cartaocomentario WHERE cartao_id = ?", [c.cartao]);
  await compartilhar(c.cartao, contas.caio);
  await caio.get(`/demandas/cartoes/${c.cartao}/`);
  assert.equal((await caio.post(`/demandas/cartoes/${c.cartao}/comentarios/${comentario.id}/excluir/`, {}, fundo)).status, 403);
  assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/comentarios/${comentario.id}/excluir/`, {}, fundo)).status, 204);
});

test("arquivar preserva dados, sai das contagens e tem filtro e restauracao; atribuicao exige acesso previo", async () => {
  const c = await cenario();
  await ana.get(`/demandas/cartoes/${c.cartao}/`);
  assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/responsavel/`, { conta: contas.caio }, fundo)).status, 422);
  await compartilhar(c.cartao);
  assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/responsavel/`, { conta: contas.bia }, fundo)).status, 204);
  assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/arquivar/`, { arquivado: "1" }, fundo)).status, 204);
  assert.doesNotMatch((await ana.get(`/demandas/${c.quadro}/`)).texto, new RegExp(`data-cartao="${c.cartao}"`));
  assert.match((await ana.get(`/demandas/${c.quadro}/?estado=arquivados`)).texto, new RegExp(`data-cartao="${c.cartao}"`));
  assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/arquivar/`, { arquivado: "0" }, fundo)).status, 204);
  assert.match((await ana.get(`/demandas/${c.quadro}/?pessoa=${contas.bia}`)).texto, new RegExp(`data-cartao="${c.cartao}"`));
});

test("listas sao arquivadas e restauradas sem perder cartoes e somente por quem edita o quadro", async () => {
  const c = await cenario();
  await ana.get(`/demandas/${c.quadro}/`);
  assert.equal((await caio.post(`/demandas/listas/${c.lista}/arquivar/`, { arquivada: "1" })).status, 404);
  assert.equal((await ana.post(`/demandas/listas/${c.lista}/arquivar/`, { arquivada: "1" })).status, 302);
  assert.doesNotMatch((await ana.get(`/demandas/${c.quadro}/`)).texto, new RegExp(`data-cartao="${c.cartao}"`));
  assert.match((await ana.get(`/demandas/${c.quadro}/?estado=arquivados`)).texto, /Restaurar lista/);
  assert.equal((await ana.post(`/demandas/listas/${c.lista}/arquivar/`, { arquivada: "0" })).status, 302);
  assert.match((await ana.get(`/demandas/${c.quadro}/`)).texto, new RegExp(`data-cartao="${c.cartao}"`));
});

function exportacao(id = "trello-board") {
  return {
    id, name: "Influenciadores importados", desc: "Quadro do time", lists: [{ id: "l2", name: "Arquivo", pos: 2, closed: true }, { id: "l1", name: "IGOR DI MENOR", pos: 1 }],
    members: [{ id: "m1", fullName: "Pessoa no Trello" }], customFields: [{ id: "f1", name: "Canal" }],
    cards: [{ id: "c1", idList: "l1", name: "13.05 - VÍDEO", desc: "Briefing completo", due: "2026-12-01T15:00:00.000Z", dueComplete: true, pos: 2, labels: [{ name: "Vídeo", color: "green" }], idMembers: ["m1"], idChecklists: ["cl1"], customFieldItems: [{ idCustomField: "f1", value: { text: "Instagram" } }], attachments: [{ name: "Arquivo.pdf", url: "https://trello.com/1/cards/c1/attachments/a/download/arquivo.pdf" }, { name: "Ruim", url: "javascript:alert(1)" }], url: "https://trello.com/c/abc" }, { id: "c2", idList: "l2", name: "Antigo", closed: true, pos: 1 }],
    checklists: [{ id: "cl1", idCard: "c1", name: "Produção", checkItems: [{ name: "Aprovar", state: "complete", pos: 1 }] }],
    actions: [{ id: "a1", type: "commentCard", data: { card: { id: "c1" }, text: "Comentário do Trello" }, memberCreator: { fullName: "Autor original" }, date: "2026-10-01T12:00:00Z" }],
  };
}

test("Trello: previa nao cria quadro; confirmacao preserva estrutura, arquivos de origem, comentarios e dados extras", async () => {
  const origem = JSON.stringify(exportacao());
  const previa = await prepararImportacao(app.banco, contas.ana, origem);
  assert.equal(previa.cartoes, 2);
  assert.equal(previa.comentarios, 1);
  assert.equal(await app.banco.um("SELECT id FROM core_quadro WHERE nome = 'Influenciadores importados'"), undefined);
  const r = await confirmarImportacao(app.banco, app.hub, contas.ana, previa.token);
  const listas = await app.banco.consultar("SELECT nome, arquivada FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [r.quadroId]);
  assert.deepEqual(listas.map((l) => l.nome), ["IGOR DI MENOR", "Arquivo"]);
  const c = await app.banco.um("SELECT c.* FROM core_cartao c JOIN core_lista l ON l.id = c.lista_id WHERE l.quadro_id = ? AND c.titulo = '13.05 - VÍDEO'", [r.quadroId]);
  assert.equal(c.texto, "Briefing completo");
  assert.equal(Number(c.concluida), 1);
  assert.equal(c.prazo, "2026-12-01");
  assert.equal((await app.banco.consultar("SELECT * FROM core_cartaolink WHERE cartao_id = ?", [c.id])).length, 1, "somente links HTTPS seguros");
  const detalhe = await ana.get(`/demandas/cartoes/${c.id}/`);
  assert.match(detalhe.texto, /Autor original/);
  assert.match(detalhe.texto, /Comentário do Trello/);
  assert.match(detalhe.texto, /Pessoa no Trello/);
  assert.match(detalhe.texto, /Instagram/);
  assert.equal((await ana.get(`/demandas/${r.quadroId}/trello-original/`)).texto, origem);
  assert.equal((await bia.get(`/demandas/${r.quadroId}/trello-original/`)).status, 404);
  assert.match((await ana.get(`/demandas/${r.quadroId}/?estado=arquivados`)).texto, /Antigo/);
  const repetida = await prepararImportacao(app.banco, contas.ana, origem);
  assert.equal(repetida.existente, r.quadroId);
  const r2 = await confirmarImportacao(app.banco, app.hub, contas.ana, repetida.token);
  assert.equal(r2.quadroId, r.quadroId);
  assert.equal(r2.jaImportado, true);
});

test("Trello: tokens sao da conta e expiram; JSON incompleto ou invalido nao grava dados", async () => {
  assert.throws(() => analisarExportacao("{}"), /completa/);
  assert.throws(() => analisarExportacao("{x"), /JSON válido/);
  assert.throws(() => analisarExportacao(JSON.stringify({ ...exportacao("null"), checklists: [null] })), /JSON/);
  const ruim = exportacao("ruim"); ruim.cards[0].idList = "nao-existe";
  assert.throws(() => analisarExportacao(JSON.stringify(ruim)), /incompleto/);
  const p = await prepararImportacao(app.banco, contas.ana, JSON.stringify(exportacao("isolado")));
  await assert.rejects(confirmarImportacao(app.banco, app.hub, contas.bia, p.token), /outra conta/);
  await app.banco.executar("UPDATE core_previatrello SET expira_em = ? WHERE id = ?", ["2000-01-01 00:00:00.000000", p.token]);
  await assert.rejects(confirmarImportacao(app.banco, app.hub, contas.ana, p.token), /expirou/);
});

test("Trello: formulario faz upload, previa e confirmacao com CSRF e retorno ao quadro", async () => {
  await ana.get("/demandas/importar/trello/");
  const form = new FormData(); form.set("_csrf", ana.csrf); form.append("trello", new Blob([JSON.stringify(exportacao("via-tela"))], { type: "application/json" }), "quadro.json");
  const r = await ana.pedir("/demandas/importar/trello/", { metodo: "POST", corpo: form });
  assert.equal(r.status, 200, r.texto.slice(-300));
  assert.match(r.texto, /Confira antes de importar/);
  const token = /name="token" value="([^"]+)"/.exec(r.texto)[1];
  const confirma = await ana.post("/demandas/importar/trello/", { confirmar: "1", token });
  assert.equal(confirma.status, 302);
  assert.match(confirma.local, /\/demandas\/\d+\/\?importado=novo/);
  assert.equal((await ana.post("/demandas/importar/trello/", { confirmar: "1", token }, { comCsrf: false })).status, 403);
});

test("09.13: lista e calendário usam os mesmos cartões e filtros; quadro alheio continua privado",async()=>{
 const c=await cenario();
 const id=await gravar.criarCartao({titulo:"Prazo específico 09.13",tipo:"demanda",lista:c.lista,prazo:"2026-12-18",prioridade:"baixa"},{id:contas.ana});
 const list=await ana.get(`/demandas/${c.quadro}/?ver=lista&prioridade=baixa`);
 assert.equal(list.status,200);assert.match(list.texto,/aria-label="Lista de cartões com rolagem horizontal" tabindex="0"/);assert.match(list.texto,/<th scope="col">Cartão<\/th>/);assert.match(list.texto,new RegExp(`data-cartao-lista="${id}"`));assert.doesNotMatch(list.texto,new RegExp(`data-cartao-lista="${c.cartao}"`));
 const cal=await ana.get(`/demandas/${c.quadro}/?ver=calendario&mes=2026-12`);assert.equal(cal.status,200);assert.match(cal.texto,/aria-label="Calendário de prazos com rolagem horizontal" tabindex="0"/);assert.match(cal.texto,new RegExp(`data-cartao-calendario="${id}"`));
 const parcial=await ana.get(`/demandas/${c.quadro}/?ver=lista&parcial=principal`);assert.match(parcial.texto,/data-visualizacao-quadro="lista"/);
 for(const ver of ["lista","calendario"])assert.equal((await caio.get(`/demandas/${c.quadro}/?ver=${ver}`)).status,404);
 await ana.get("/demandas/novo/");const novo=await ana.post("/demandas/novo/",{nome:"Modelo editorial 09.13",modelo:"editorial"});assert.equal(novo.status,302);
 const q=Number(novo.local.split("/").filter(Boolean).at(-1));assert.deepEqual((await app.banco.consultar("SELECT nome FROM core_lista WHERE quadro_id=? ORDER BY posicao",[q])).map(l=>l.nome),["Ideias","Produção","Revisão","Publicação","Feito"]);
});
test("09.13: dependência informativa não cruza quadros, não admite ciclos ou edição de leitor",async()=>{
 const c=await cenario(),outro=await cenario();
 const segundo=await gravar.criarCartao({titulo:"Requisito interno 09.13",tipo:"demanda",lista:c.lista,prioridade:"media"},{id:contas.ana});
 await ana.get(`/demandas/cartoes/${c.cartao}/`);
 assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/dependencias/`,{requisito:outro.cartao},fundo)).status,404);
 assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/dependencias/`,{requisito:segundo},fundo)).status,204);
 assert.match((await ana.get(`/demandas/cartoes/${c.cartao}/`)).texto,/Requisito interno 09.13/);
 assert.equal((await ana.post(`/demandas/cartoes/${segundo}/dependencias/`,{requisito:c.cartao},fundo)).status,409);
 await gravar.definirMembro(c.quadro,contas.bia,false);await bia.get(`/demandas/cartoes/${c.cartao}/`);
 assert.equal((await bia.post(`/demandas/cartoes/${c.cartao}/dependencias/`,{requisito:segundo,acao:"remover"},fundo)).status,403);
 await compartilhar(c.cartao,contas.caio,"editor");const restrito=await caio.get(`/demandas/cartoes/${c.cartao}/`);assert.doesNotMatch(restrito.texto,/Requisito interno 09.13/);
 assert.equal((await caio.post(`/demandas/cartoes/${c.cartao}/dependencias/`,{requisito:segundo,acao:"remover"},fundo)).status,403);
 assert.equal((await ana.post(`/demandas/cartoes/${c.cartao}/dependencias/`,{requisito:segundo,acao:"remover"},fundo)).status,204);
});
