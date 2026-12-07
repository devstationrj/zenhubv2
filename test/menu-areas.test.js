// O botão direito na lista de quadros, na esteira, no chat e nos arquivos (20/11/2026):
// o que o servidor marca em cada tela (só os endereços do que a pessoa pode fazer)
// e a rota nova — trocar a cor do quadro.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { liberarAba } from "../backend/dominio/configuracao.js";
import { criarGravacoesDosQuadros } from "../backend/dominio/quadros.js";
import * as repo from "../backend/dominio/repositorio.js";
import { subir } from "./apoio-web.js";

let app, g, ana, beto, caio, leitor, ids, quadro;
const fetch = { cabecalhos: { "X-Requested-With": "fetch" } };
const marca = (html, inicio) => new RegExp(`${inicio}[^>]*`).exec(html)?.[0];
const corDoQuadro = async () => (await app.banco.um("SELECT cor FROM core_quadro WHERE id = ?", [quadro])).cor;

before(async () => {
  app = await subir();
  g = criarGravacoesDosQuadros({ banco: app.banco, hub: app.hub });
  ids = {};
  const navegadores = {};
  for (const [nome, grupo] of [["ana", "Marketing"], ["beto", "Marketing"], ["caio", "Marketing"], ["leitor", "Diretoria"]]) {
    ids[nome] = await app.criarConta(nome, grupo);
    navegadores[nome] = app.navegador();
    await navegadores[nome].entrar(nome);
  }
  ({ ana, beto, caio, leitor } = navegadores);
  quadro = await g.criarQuadro({ id: ids.ana }, "Campanha de verão");
  await g.definirMembro(quadro, ids.beto, true);
});
after(() => app.encerrar());

test("lista de quadros: o dono recebe tudo; quem recebeu o quadro só abre e sai", async () => {
  const daDona = (await ana.get("/demandas/")).texto;
  assert.match(daDona, /js\/menu-quadro\.js/);
  assert.match(daDona, /data-menu-cores="\[\{&quot;valor&quot;:&quot;azul&quot;,&quot;rotulo&quot;:&quot;Azul&quot;\}/);
  const m = marca(daDona, `data-quadro-id="${quadro}"`);
  assert.match(m, new RegExp(`data-menu-contexto="quadro" data-menu-abrir="/demandas/${quadro}/"`));
  assert.match(m, new RegExp(`data-menu-editar="/demandas/${quadro}/editar/"`));
  assert.match(m, new RegExp(`data-menu-compartilhar="/demandas/${quadro}/compartilhar/"`));
  assert.match(m, new RegExp(`data-menu-mudar-cor="/demandas/${quadro}/cor/" data-menu-cor="azul"`));
  assert.match(m, new RegExp(`data-menu-excluir="/demandas/${quadro}/excluir/"`));
  assert.doesNotMatch(m, /data-menu-sair=/);

  const doBeto = marca((await beto.get("/demandas/")).texto, `data-quadro-id="${quadro}"`);
  assert.match(doBeto, new RegExp(`data-menu-contexto="quadro" data-menu-abrir="/demandas/${quadro}/"`));
  assert.match(doBeto, new RegExp(`data-menu-sair="/demandas/${quadro}/sair/" data-menu-nome="Campanha de verão"`));
  assert.doesNotMatch(doBeto, /data-menu-(editar|compartilhar|mudar-cor|excluir|enviar-chat)=/);
});

test("trocar a cor do quadro: só o dono, só cor que existe", async () => {
  await ana.get("/demandas/");
  assert.equal((await ana.post(`/demandas/${quadro}/cor/`, { cor: "verde" }, fetch)).status, 204);
  assert.equal(await corDoQuadro(), "verde");
  assert.match(marca((await ana.get("/demandas/")).texto, `data-quadro-id="${quadro}"`), /data-menu-cor="verde"/);
  for (const invalida of ["", "fucsia", "verde\" x=\""]) {
    assert.equal((await ana.post(`/demandas/${quadro}/cor/`, { cor: invalida }, fetch)).status, 422, invalida);
  }
  // Quem edita o quadro não é dono (403); quem está fora nem sabe que ele existe (404); sem CSRF, nada.
  await beto.get("/demandas/");
  assert.equal((await beto.post(`/demandas/${quadro}/cor/`, { cor: "rosa" }, fetch)).status, 403);
  await caio.get("/demandas/");
  assert.equal((await caio.post(`/demandas/${quadro}/cor/`, { cor: "rosa" }, fetch)).status, 404);
  assert.equal((await ana.post(`/demandas/${quadro}/cor/`, { cor: "rosa" }, { comCsrf: false })).status, 403);
  assert.equal(await corDoQuadro(), "verde");
  // Sem JavaScript (formulário comum), volta para a lista de quadros.
  const comum = await ana.post(`/demandas/${quadro}/cor/`, { cor: "roxo" });
  assert.equal(comum.status, 302);
  assert.equal(comum.local, "/demandas/");
  assert.equal(await corDoQuadro(), "roxo");
});

test("esteira: quem mexe no trabalho recebe editar, aprovar e excluir; quem só lê só abre", async () => {
  // O projeto é de uma equipe: só quem está nela o vê.
  const equipe = await app.equipeDeTeste("Conteúdo", ["ana", "leitor"]);
  const projeto = await repo.inserir(app.banco, "projeto", { nome: "Institucional", status: "andamento", equipe });
  const etapa = (await app.banco.um("SELECT id FROM core_etapa WHERE projeto_id = ? ORDER BY posicao", [projeto])).id;
  const t = await repo.inserir(app.banco, "trabalho", { titulo: "Vídeo institucional", tipo: "video", etapa, projeto });
  const html = (await ana.get(`/projetos/${projeto}/`)).texto;
  assert.match(html, /js\/menu-areas\.js/);
  const m = marca(html, `data-cartao="${t}"`);
  assert.match(m, new RegExp(`data-arrastar data-mover="/esteira/${t}/mover/"`));
  assert.match(m, new RegExp(`data-menu-contexto="trabalho" data-menu-abrir="/esteira/${t}/"`));
  assert.match(m, new RegExp(`data-menu-editar="/esteira/${t}/editar/" data-menu-aprovar="/esteira/${t}/aprovacao/" data-menu-aprovacao="" data-menu-excluir="/esteira/${t}/excluir/"`));
  // A aprovação pelo menu é a rota de sempre, chamada de fundo.
  assert.equal((await ana.post(`/esteira/${t}/aprovacao/`, { valor: "aprovado" }, fetch)).status, 204);
  assert.match(marca((await ana.get(`/projetos/${projeto}/`)).texto, `data-cartao="${t}"`), /data-menu-aprovacao="aprovado"/);

  const doLeitor = marca((await leitor.get(`/projetos/${projeto}/`)).texto, `data-cartao="${t}"`);
  assert.match(doLeitor, new RegExp(`data-menu-contexto="trabalho" data-menu-abrir="/esteira/${t}/"`));
  assert.doesNotMatch(doLeitor, /data-(mover|menu-editar|menu-aprovar|menu-excluir)=/);
});

test("arquivos: baixar e link conforme o que existe; editar e excluir só para quem edita", async () => {
  const equipe = await app.equipeDeTeste("Arquivo vivo", ["ana", "leitor"]);
  const id = await repo.inserir(app.banco, "arquivo", { nome: "Manual da marca", tipo: "pasta", projeto: null, equipe, url: "https://exemplo.com/manual", observacoes: "" });
  const html = (await ana.get("/arquivos/")).texto;
  assert.match(html, /js\/menu-areas\.js/);
  const m = marca(html, 'data-menu-contexto="arquivo" data-menu-nome="Manual da marca"');
  assert.match(m, /data-menu-link="https:\/\/exemplo\.com\/manual"/);
  assert.doesNotMatch(m, /data-menu-baixar=/);
  assert.match(m, new RegExp(`data-menu-editar="/cadastro/arquivo/${id}/editar/\\?next=[^"]+" data-menu-excluir="/cadastro/arquivo/${id}/excluir/"`));
  const doLeitor = marca((await leitor.get("/arquivos/")).texto, 'data-menu-contexto="arquivo" data-menu-nome="Manual da marca"');
  assert.match(doLeitor, /data-menu-link=/);
  assert.doesNotMatch(doLeitor, /data-menu-(editar|excluir)=/);
});

test("chat: a conversa e a mensagem levam a marcação do menu", async () => {
  await liberarAba(app.banco, "chat", true);
  const conversa = 1; // a Geral
  await ana.get(`/chat/${conversa}/`);
  const envio = await ana.post(`/chat/${conversa}/enviar/`, { texto: "Bom dia, pessoal" }, fetch);
  assert.ok(envio.status < 400, `enviar respondeu ${envio.status}`);
  const html = (await ana.get(`/chat/${conversa}/`)).texto;
  assert.match(html, /js\/menu-chat\.js/);
  assert.match(html, new RegExp(`data-conversa-item="${conversa}"[^>]*data-menu-contexto="conversa" data-menu-abrir="/chat/${conversa}/" data-menu-apagar="/chat/${conversa}/apagar/" data-menu-apagar-rotulo="(Apagar|Limpar) conversa"`));
  assert.match(html, /data-mensagem="(\d+)"[^>]* data-menu-contexto="mensagem" data-menu-reagir="\/chat\/mensagens\/\1\/reagir\/"/);
  // Apagar a conversa pelo menu abre a confirmação: o GET não apaga nada.
  assert.equal((await ana.get(`/chat/${conversa}/apagar/`)).status, 200);
  assert.match((await ana.get(`/chat/${conversa}/`)).texto, /Bom dia, pessoal/);
});

test("os menus novos não montam HTML com texto de ninguém e só abrem link da web", () => {
  for (const arquivo of ["menu-areas.js", "menu-chat.js", "menu-quadro.js"]) {
    const fonte = readFileSync(new URL(`../frontend/static/js/${arquivo}`, import.meta.url), "utf8");
    assert.doesNotMatch(fonte, /\binnerHTML\s*=/, arquivo);
    assert.doesNotMatch(fonte, /\beval\(/, arquivo);
    assert.match(fonte, /window\.ZenMenu\.enviar/, arquivo);
  }
  const areas = readFileSync(new URL("../frontend/static/js/menu-areas.js", import.meta.url), "utf8");
  assert.match(areas, /ZenMenu\.registrar\("trabalho"/);
  assert.match(areas, /ZenMenu\.registrar\("arquivo"/);
  assert.match(areas, /\^https\?:/, "o link do arquivo só abre se for http(s)");
  const chat = readFileSync(new URL("../frontend/static/js/menu-chat.js", import.meta.url), "utf8");
  assert.match(chat, /ZenMenu\.registrar\("conversa"/);
  assert.match(chat, /ZenMenu\.registrar\("mensagem"/);
});
