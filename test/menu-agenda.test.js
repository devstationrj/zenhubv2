// O botão direito na Agenda (static/js/menu-agenda.js, 18/11/2026): o que o servidor
// marca nos itens das três visões, e as duas rotas novas — duplicar e trocar o tipo.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { salvarEquipe } from "../backend/dominio/equipes.js";
import * as repo from "../backend/dominio/repositorio.js";
import { hojeNoFuso } from "../backend/dominio/tempo.js";
import { subir } from "./apoio-web.js";

let app, hoje, contas, pessoas, equipes;
const fetch = { cabecalhos: { "X-Requested-With": "fetch" } };
const item = (id) => app.banco.um("SELECT * FROM core_itemagenda WHERE id = ?", [id]);
const porTitulo = (titulo) => app.banco.um("SELECT * FROM core_itemagenda WHERE titulo = ?", [titulo]);
const equipesDe = async (id) => (await app.banco.consultar("SELECT equipe_id FROM core_agendaequipe WHERE item_id = ? ORDER BY equipe_id", [id])).map((l) => l.equipe_id);

before(async () => {
  app = await subir({ equipeAutomatica: false });
  hoje = hojeNoFuso(app.config.fuso); pessoas = {}; contas = {};
  for (const [nome, grupo] of [["ana", "Marketing"], ["bia", "Marketing"], ["caio", "Marketing"], ["leitor", "Diretoria"]]) {
    await app.criarConta(nome, grupo, { pessoa: nome });
    pessoas[nome] = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
    contas[nome] = app.navegador(); await contas[nome].entrar(nome);
  }
  equipes = [];
  for (const [nome, membros] of [["Marketing", [pessoas.ana, pessoas.leitor]], ["Corporativo", [pessoas.bia]], ["Financeiro", [pessoas.caio]]]) {
    equipes.push((await salvarEquipe(app.banco, { nome, cor: "azul", membros, lider: null })).id);
  }
});
after(() => app.encerrar());

test("as três visões marcam o item com os endereços do menu; quem só lê só abre", async () => {
  const id = await repo.inserir(app.banco, "itemagenda", { titulo: "Gravação do episódio", data: hoje, tipo: "gravacao", visibilidade: "equipe", equipe: equipes[0], responsavel: pessoas.ana });
  for (const ver of ["mes", "semana", "lista"]) {
    const html = (await contas.ana.get(`/agenda/?ver=${ver}`)).texto;
    assert.match(html, /js\/menu-agenda\.js/, ver);
    assert.match(html, /data-menu-tipos="\[\{&quot;valor&quot;:&quot;gravacao&quot;,&quot;rotulo&quot;:&quot;Gravação&quot;\}/, ver);
    const marca = new RegExp(`data-menu-contexto="agenda" data-menu-abrir="/agenda/${id}/[^"]*"[^>]*`).exec(html)?.[0];
    assert.ok(marca, `sem marcação na visão ${ver}`);
    assert.match(marca, new RegExp(`data-menu-editar="/agenda/${id}/editar/`), ver);
    assert.match(marca, new RegExp(`data-menu-duplicar="/agenda/${id}/duplicar/"`), ver);
    assert.match(marca, new RegExp(`data-menu-mudar-tipo="/agenda/${id}/tipo/" data-menu-tipo="gravacao"`), ver);
    assert.match(marca, new RegExp(`data-menu-excluir="/agenda/${id}/excluir/"`), ver);

    const doLeitor = (await contas.leitor.get(`/agenda/?ver=${ver}`)).texto;
    const soAbre = new RegExp(`data-menu-contexto="agenda" data-menu-abrir="/agenda/${id}/[^"]*"[^>]*`).exec(doLeitor)?.[0];
    assert.ok(soAbre, `o leitor também abre (${ver})`);
    assert.doesNotMatch(soAbre, /data-menu-(editar|duplicar|mudar-tipo|excluir)=/, ver);
    assert.doesNotMatch(doLeitor, /data-menu-tipos=/, ver);
  }
});

test("trocar o tipo: só tipo que existe, só quem edita e só quem vê o item", async () => {
  const id = await repo.inserir(app.banco, "itemagenda", { titulo: "Reunião de pauta", data: hoje, tipo: "reuniao", visibilidade: "equipe", equipe: equipes[0], responsavel: pessoas.ana });
  await contas.ana.get("/agenda/");
  assert.equal((await contas.ana.post(`/agenda/${id}/tipo/`, { tipo: "live" }, fetch)).status, 204);
  assert.equal((await item(id)).tipo, "live");
  for (const invalido of ["", "festa", "live\" x=\""]) {
    assert.equal((await contas.ana.post(`/agenda/${id}/tipo/`, { tipo: invalido }, fetch)).status, 422, invalido);
  }
  assert.equal((await item(id)).tipo, "live");

  // Diretoria só lê (403); quem não é da equipe nem sabe que o item existe (404); sem CSRF, nada.
  await contas.leitor.get("/agenda/");
  assert.equal((await contas.leitor.post(`/agenda/${id}/tipo/`, { tipo: "evento" }, fetch)).status, 403);
  assert.equal((await contas.leitor.post(`/agenda/${id}/duplicar/`, {}, fetch)).status, 403);
  await contas.bia.get("/agenda/");
  assert.equal((await contas.bia.post(`/agenda/${id}/tipo/`, { tipo: "evento" }, fetch)).status, 404);
  assert.equal((await contas.bia.post(`/agenda/${id}/duplicar/`, {}, fetch)).status, 404);
  assert.equal((await contas.ana.post(`/agenda/${id}/tipo/`, { tipo: "evento" }, { comCsrf: false })).status, 403);
  assert.equal((await item(id)).tipo, "live");
  assert.equal(Number((await app.banco.um("SELECT COUNT(*) AS n FROM core_itemagenda WHERE titulo LIKE ?", ["Reunião de pauta%"])).n), 1);
});

test("duplicar: mesmo dia, hora, tipo e alcance; o responsável é quem duplicou e a imagem não vai", async () => {
  const id = await repo.inserir(app.banco, "itemagenda", {
    titulo: "Live de lançamento", data: hoje, hora: "19:30", tipo: "live", canal: "youtube", observacoes: "Checar o áudio",
    visibilidade: "equipe", equipe: equipes[0], responsavel: pessoas.ana, imagem: "agenda/2026/11/capa.png",
  });
  await contas.ana.get("/agenda/");
  assert.equal((await contas.ana.post(`/agenda/${id}/duplicar/`, {}, fetch)).status, 204);
  const copia = await porTitulo("Live de lançamento (cópia)");
  const original = await item(id);
  assert.ok(copia && copia.id !== id);
  for (const campo of ["data", "hora", "tipo", "canal", "observacoes", "visibilidade", "equipe_id"]) {
    assert.equal(String(copia[campo]), String(original[campo]), campo);
  }
  assert.equal(copia.imagem, "");
  assert.equal(copia.responsavel_id, pessoas.ana);
  assert.equal(original.titulo, "Live de lançamento", "o original não muda");

  // Sem JavaScript (formulário comum), volta para a agenda.
  const comum = await contas.ana.post(`/agenda/${id}/duplicar/`, {});
  assert.equal(comum.status, 302);
  assert.match(comum.local, /^\/agenda\//);
});

test("duplicar um compromisso conjunto leva as equipes; o pessoal continua só de quem duplicou", async () => {
  const conjunto = await repo.inserir(app.banco, "itemagenda", { titulo: "Encontro geral", data: hoje, tipo: "reuniao", visibilidade: "conjunta", equipes: [equipes[0], equipes[1]], responsavel: pessoas.bia });
  await contas.ana.get("/agenda/");
  assert.equal((await contas.ana.post(`/agenda/${conjunto}/duplicar/`, {}, fetch)).status, 204);
  const copia = await porTitulo("Encontro geral (cópia)");
  assert.equal(copia.visibilidade, "conjunta");
  assert.deepEqual(await equipesDe(copia.id), await equipesDe(conjunto));
  assert.equal(copia.responsavel_id, pessoas.ana, "quem duplicou passa a ser o responsável da cópia");
  // A outra equipe do compartilhamento vê a cópia; quem está fora, não.
  assert.equal((await contas.bia.get(`/agenda/${copia.id}/`)).status, 200);
  assert.equal((await contas.caio.get(`/agenda/${copia.id}/`)).status, 404);

  const pessoal = await repo.inserir(app.banco, "itemagenda", { titulo: "Dentista", data: hoje, tipo: "evento", visibilidade: "pessoal", responsavel: pessoas.ana });
  assert.equal((await contas.ana.post(`/agenda/${pessoal}/duplicar/`, {}, fetch)).status, 204);
  const copiaPessoal = await porTitulo("Dentista (cópia)");
  assert.equal(copiaPessoal.visibilidade, "pessoal");
  assert.equal((await contas.bia.get(`/agenda/${copiaPessoal.id}/`)).status, 404);
  // Título no limite: a cópia continua cabendo.
  const longo = await repo.inserir(app.banco, "itemagenda", { titulo: "T".repeat(200), data: hoje, tipo: "evento", visibilidade: "pessoal", responsavel: pessoas.ana });
  assert.equal((await contas.ana.post(`/agenda/${longo}/duplicar/`, {}, fetch)).status, 204);
  assert.ok((await app.banco.um("SELECT titulo FROM core_itemagenda WHERE titulo LIKE ?", ["T%(cópia)"])).titulo.length <= 200);
});

test("a demanda com prazo na agenda é só leitura no menu: abre o cartão e mais nada", async () => {
  const { criarGravacoesDosQuadros } = await import("../backend/dominio/quadros.js");
  const g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  const idAna = (await app.banco.um("SELECT id FROM auth_user WHERE username = 'ana'")).id;
  const quadro = await g.criarQuadro({ id: idAna }, "Quadro da Ana");
  const lista = (await app.banco.um("SELECT id FROM core_lista WHERE quadro_id = ? ORDER BY posicao", [quadro])).id;
  const cartao = await g.criarCartao({ lista, titulo: "Entregar o roteiro", tipo: "demanda", prazo: hoje }, { id: idAna });
  const html = (await contas.ana.get("/agenda/?ver=semana")).texto;
  const marca = new RegExp(`data-menu-contexto="agenda" data-menu-abrir="/demandas/cartoes/${cartao}/"[^>]*`).exec(html)?.[0];
  assert.ok(marca, "a demanda aparece com Abrir");
  assert.doesNotMatch(marca, /data-menu-(editar|duplicar|mudar-tipo|excluir)=/);
});

test("o menu da agenda não monta HTML com texto de ninguém e usa o envio do menu", () => {
  const fonte = readFileSync(new URL("../frontend/static/js/menu-agenda.js", import.meta.url), "utf8");
  assert.doesNotMatch(fonte, /\binnerHTML\s*=/);
  assert.doesNotMatch(fonte, /\beval\(/);
  assert.match(fonte, /ZenMenu\.registrar\("agenda"/);
  assert.match(fonte, /window\.ZenMenu\.enviar/);
});
