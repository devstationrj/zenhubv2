// A lista do chat no jeito do WhatsApp (22/10/2026): a conversa mais recente
// primeiro, as abas Tudo / Pessoas / Grupos, e apagar ou limpar a conversa SO
// PARA MIM (a outra parte continua com tudo).

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as chat from "../backend/dominio/chat.js";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import { subir } from "./apoio-web.js";

let app;
let ana;
let caio;
let contas;
let design;
let direta;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const html = (t) => t.replace(/\s+/g, " ");
// Os nomes das conversas que a lista MOSTRA (antes do diretorio escondido da busca).
const nomes = (t) => [...t.split("data-chat-diretorio")[0].matchAll(/data-conversa-item="\d+"[\s\S]*?<b>([^<]+)<\/b>/g)].map((m) => m[1]);
// Os nomes do diretorio (o que a busca acha: Equipes, Grupos e Pessoas).
const diretorio = (t) => [...(t.split("data-chat-diretorio")[1] ?? "").matchAll(/data-(?:conversa|pessoa)-item="\d+"[\s\S]*?<b>([^<]+)<\/b>/g)].map((m) => m[1]);

before(async () => {
  app = await subir({ equipeAutomatica: false });
  await liberarAba(app.banco, "chat", true);
  contas = {
    ana: await app.criarConta("ana", "Marketing", { pessoa: "Ana Lima" }),
    caio: await app.criarConta("caio", "Marketing", { pessoa: "Caio Reis" }),
  };
  const pessoa = async (nome) => (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = ?", [nome])).id;
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("Ana Lima"), membros: [await pessoa("Caio Reis")] });
  [ana, caio] = await Promise.all(["ana", "caio"].map(async (u) => {
    const n = app.navegador();
    await n.entrar(u);
    return n;
  }));
  await ana.get("/chat/1/");
  direta = Number(/\/chat\/(\d+)\//.exec((await ana.post(`/chat/com/${contas.caio}/`)).local)[1]);
});
after(() => app.encerrar());

describe("a lista", () => {
  test("a lista mostra conversas iniciadas e equipes próprias, a mais recente primeiro; o diretorio (Equipes, Grupos, Pessoas) fica escondido para a busca; /chat/ abre a mais recente", async () => {
    await ana.post("/chat/1/enviar/", { texto: "na geral" }, fundo);
    await ana.post(`/chat/${direta}/enviar/`, { texto: "a dois" }, fundo);
    const lista = (await ana.get("/chat/1/?parcial=lista")).texto;
    assert.deepEqual(nomes(lista), ["Caio Reis", "Geral", "Design"], "conversas iniciadas e equipe própria mesmo sem mensagem");
    assert.match(lista, /<div class="chat-diretorio" data-chat-diretorio hidden>[\s\S]*data-secao="equipes"[\s\S]*data-secao="grupos"[\s\S]*data-secao="pessoas"/, "o diretorio escondido, nessa ordem");
    assert.deepEqual(diretorio(lista), ["Design", "Geral", "Caio Reis"], "Design em Equipes, Geral em Grupos, Caio em Pessoas");
    assert.match(lista, /data-conversa-item="\d+"[^>]* data-nome="caio reis" data-busca="design"/, "a pessoa e achada tambem pelo nome da equipe");
    assert.equal((await ana.get("/chat/")).local, `/chat/${direta}/`);
    const doDesign = (await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id])).id;
    await caio.get(`/chat/${doDesign}/`);
    assert.equal((await caio.post(`/chat/${doDesign}/enviar/`, { texto: "no design" }, fundo)).status, 204);
    assert.equal((await ana.get("/chat/")).local, `/chat/${doDesign}/`, "a mais recente agora e a do Design");
  });

  test("Pessoas agrupa por equipe e inclui quem ainda nao tem conversa; a busca e uma so", async () => {
    await app.criarConta("dani", "Diretoria", { pessoa: "Dani Rocha" });
    const lista = (await ana.get("/chat/1/?parcial=lista")).texto.replace(/\s+/g, " ");
    assert.ok(!nomes(lista).includes("Dani Rocha"), "sem conversa, a Dani nao esta na lista — so no diretorio");
    assert.match(lista, /data-secao="pessoas"[\s\S]*chat-subgrupo-nome[^>]*><i[^>]*><\/i>Design[\s\S]*Caio Reis/, "o Caio sob a equipe Design");
    assert.match(lista, /Sem equipe[\s\S]*data-pessoa-item="\d+" data-nome="dani rocha"/, "a Dani, sem equipe e sem conversa, aparece para abrir uma");
    assert.match(lista, /placeholder="Buscar…" title="Buscar conversa, equipe ou pessoa" aria-label="Buscar conversa, equipe ou pessoa"/);
    assert.match(lista, /href="\/chat\/grupos\/novo\/"/);
    assert.match(lista, /href="\/chat\/arquivados\/"/);
    assert.ok(!lista.includes("Conversar com alguém"));
  });
});

describe("fixar, 'nova' e o perfil (26/10/2026)", () => {
  test("fixar sobe a conversa para Fixadas, so para mim; fixar de novo solta", async () => {
    const r = await ana.post("/chat/1/fixar/", {}, fundo);
    assert.equal(r.status, 200);
    assert.deepEqual(JSON.parse(r.texto), { ok: true, fixada: true });
    const lista = (await ana.get("/chat/1/?parcial=lista")).texto;
    assert.match(lista, /data-secao="fixadas"[\s\S]*data-nome="geral"[\s\S]*chat-fixada[\s\S]*data-secao="conversas"/, "a Geral em Fixadas, com o alfinete");
    assert.deepEqual(nomes(lista), ["Geral", "Design", "Caio Reis"], "a fixada primeiro; o resto pela mais recente");
    assert.match(lista, /Desafixar/);
    assert.ok(!(await caio.get("/chat/1/?parcial=lista")).texto.includes('data-secao="fixadas"'), "para o Caio nada mudou");
    assert.deepEqual(JSON.parse((await ana.post("/chat/1/fixar/", {}, fundo)).texto), { ok: true, fixada: false });
    assert.ok(!(await ana.get("/chat/1/?parcial=lista")).texto.includes('data-secao="fixadas"'), "soltou");
  });

  test("quem recebe mensagem numa conversa que nunca abriu ve a etiqueta 'nova'; abrir a tira", async () => {
    await app.criarConta("edu", "Marketing", { pessoa: "Edu Prado" });
    await app.equipeDeTeste("Equipe do Edu", ["edu"]);
    const edu = app.navegador();
    await edu.entrar("edu");
    const nova = Number(/\/chat\/(\d+)\//.exec((await ana.post(`/chat/com/${(await app.banco.um("SELECT id FROM auth_user WHERE username = 'edu'")).id}/`)).local)[1]);
    await ana.post(`/chat/${nova}/enviar/`, { texto: "oi Edu" }, fundo);
    const lista = (await edu.get("/chat/1/?parcial=lista")).texto;
    assert.match(lista, /data-conversa-item="\d+"[^>]* data-nome="ana lima"[^>]*data-novas="1"[\s\S]*?chat-item [^"]*com-novas\s+nova[\s\S]*?chat-etiqueta-nova">nova</, "nova, no topo, com 1 nao lida");
    assert.equal(nomes(lista)[0], "Ana Lima", "a conversa com mensagem nova vem primeiro, mesmo com equipe vazia criada automaticamente");
    assert.ok(nomes(lista).includes("Equipe do Edu"), "a equipe sem mensagem continua visível");
    await edu.get(`/chat/${nova}/`);
    const depois = (await edu.get(`/chat/${nova}/?parcial=lista`)).texto.split("data-chat-diretorio")[0];
    assert.ok(!depois.includes("chat-etiqueta-nova"), "abriu: deixou de ser nova");
  });

  test("o perfil da pessoa: foto, cargo, biografia, e-mail e equipes; so contas ativas; o meu vai para Meu perfil", async () => {
    await app.banco.executar("UPDATE core_responsavel SET area = 'Design · Pleno', bio = 'Faço as artes.' WHERE nome = 'Caio Reis'");
    const pagina = (await ana.get(`/chat/pessoas/${contas.caio}/`)).texto.replace(/\s+/g, " ");
    assert.match(pagina, /Caio Reis[\s\S]*Design · Pleno[\s\S]*Faço as artes\.[\s\S]*etiqueta-equipe cor-rosa">Design/);
    assert.match(pagina, new RegExp(`href="/chat/${direta}/">Abrir conversa`), "ja tem conversa: abre");
    assert.equal((await ana.get(`/chat/pessoas/${contas.ana}/`)).local, "/contas/perfil/");
    assert.equal((await ana.get("/chat/pessoas/999/")).status, 404);
    await app.banco.executar("UPDATE auth_user SET is_active = 0 WHERE id = ?", [contas.caio]);
    assert.equal((await ana.get(`/chat/pessoas/${contas.caio}/`)).status, 404, "conta bloqueada nao tem perfil");
    await app.banco.executar("UPDATE auth_user SET is_active = 1 WHERE id = ?", [contas.caio]);
  });
});

describe("apagar so para mim", () => {
  test("apagar a conversa a dois: some da minha lista e do meu historico; a outra pessoa continua com tudo; volta com mensagem nova", async () => {
    assert.match((await ana.get(`/chat/${direta}/apagar/`)).texto, /Apagar conversa[\s\S]*só para você/);
    assert.equal((await ana.post(`/chat/${direta}/apagar/`, {}, fundo)).status, 204);
    assert.ok(!nomes((await ana.get("/chat/1/?lista=pessoas&parcial=lista")).texto).includes("Caio Reis"), "sumiu da lista de conversas da Ana");
    assert.match((await ana.get("/chat/1/?lista=pessoas&parcial=lista")).texto, /data-pessoa-item="\d+"[^>]*data-nome="caio reis"/, "mas o Caio continua em Pessoas, como contato");
    assert.ok(!(await ana.get(`/chat/${direta}/`)).texto.includes("a dois"), "o historico sumiu para a Ana");
    assert.match((await caio.get(`/chat/${direta}/`)).texto, /a dois/, "o Caio continua com tudo");
    assert.ok(nomes((await caio.get("/chat/1/?lista=pessoas&parcial=lista")).texto).includes("Ana Lima"));
    assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_mensagem WHERE conversa_id = ?", [direta])).n, 1, "nada sai do banco");

    await caio.post(`/chat/${direta}/enviar/`, { texto: "oi de novo" }, fundo);
    const lista = (await ana.get("/chat/1/?lista=pessoas&parcial=lista")).texto;
    assert.ok(nomes(lista).includes("Caio Reis"), "mensagem nova traz a conversa de volta");
    const tela = (await ana.get(`/chat/${direta}/`)).texto;
    assert.match(tela, /oi de novo/);
    assert.ok(!tela.includes("a dois"), "so o que veio depois");
  });

  test("limpar a geral: as mensagens ate agora somem so para mim; nao da para apagar conversa alheia", async () => {
    const antes = await chat.conversasDaConta(app.banco, { id: contas.ana, grupos: ["Marketing"], responsavel: null });
    assert.ok(antes.find((c) => c.tipo === "geral").ultima);
    assert.match((await ana.get("/chat/1/apagar/")).texto, /Limpar conversa/);
    assert.equal((await ana.post("/chat/1/apagar/", {}, fundo)).status, 204);
    assert.ok(!(await ana.get("/chat/1/")).texto.includes("na geral"));
    assert.match((await caio.get("/chat/1/")).texto, /na geral/);
    const depois = await chat.conversasDaConta(app.banco, { id: contas.ana, grupos: ["Marketing"], responsavel: null });
    assert.ok(depois.find((c) => c.tipo === "geral"), "a geral continua na lista");
    assert.equal(depois.find((c) => c.tipo === "geral").ultima, null);

    const outra = await app.criarConta("leitor", "Diretoria");
    const leitor = app.navegador();
    await leitor.entrar("leitor");
    await leitor.get("/chat/1/");
    assert.equal((await leitor.post(`/chat/${direta}/apagar/`, {}, fundo)).status, 404, "nao entra na conversa dos outros");
    void outra;
    assert.match(html((await ana.get("/chat/1/")).texto), /data-acao="excluir" data-rotulo="Limpar conversa"/, "o menu da conversa aberta");
  });
});

describe("arquivar so para mim (06/11/2026)", () => {
  test("arquivar some da lista e vai para Arquivados, com o historico; a outra pessoa nao percebe; mensagem nova conta ao lado do link; desarquivar devolve", async () => {
    const r = await ana.post(`/chat/${direta}/arquivar/`, {}, fundo);
    assert.equal(r.status, 200);
    assert.deepEqual(JSON.parse(r.texto), { ok: true, arquivada: true });
    const lista = (await ana.get("/chat/1/?parcial=lista")).texto;
    assert.ok(!nomes(lista).includes("Caio Reis"), "sumiu da lista comum");
    assert.ok(!lista.includes("novas nas arquivadas"), "sem nao lidas, o link Arquivados fica sem numero");
    const arquivados = (await ana.get("/chat/arquivados/")).texto;
    assert.ok(nomes(arquivados).includes("Caio Reis"), "esta em Arquivados");
    assert.match(arquivados, /Desarquivar/);
    assert.ok(!arquivados.includes("Fixar no topo"), "em Arquivados nao se fixa");
    assert.match((await ana.get(`/chat/${direta}/`)).texto, /oi de novo/, "o historico continua abrindo");
    assert.ok(nomes((await caio.get("/chat/1/?parcial=lista")).texto).includes("Ana Lima"), "para o Caio nada mudou");

    await caio.post(`/chat/${direta}/enviar/`, { texto: "ainda arquivada?" }, fundo);
    const depois = (await ana.get("/chat/1/?parcial=lista")).texto;
    assert.ok(!nomes(depois).includes("Caio Reis"), "mensagem nova nao desarquiva");
    assert.match(depois, /Arquivados <span class="chat-novas" aria-label="1 novas nas arquivadas">1<\/span>/, "mas conta ao lado do link");

    assert.deepEqual(JSON.parse((await ana.post(`/chat/${direta}/arquivar/`, {}, fundo)).texto), { ok: true, arquivada: false });
    assert.ok(nomes((await ana.get("/chat/1/?parcial=lista")).texto).includes("Caio Reis"), "desarquivou: voltou");
    assert.match(html((await ana.get(`/chat/${direta}/`)).texto), /Arquivar conversa/, "o menu da conversa aberta oferece arquivar");
  });

  test("sem fetch, arquivar volta para a lista; conversa alheia e 404; precisa de CSRF", async () => {
    const r = await ana.post("/chat/1/arquivar/");
    assert.equal(r.status, 302);
    assert.equal(r.local, "/chat/");
    assert.equal((await ana.post("/chat/1/arquivar/")).local, "/chat/1/", "desarquivar volta para a conversa");
    const leitor = app.navegador();
    await leitor.entrar("leitor");
    assert.equal((await leitor.post(`/chat/${direta}/arquivar/`, {}, fundo)).status, 404);
    assert.equal((await ana.post(`/chat/${direta}/arquivar/`, {}, { ...fundo, comCsrf: false })).status, 403);
  });
});
// Dois cliques seguidos em "conversar", ou as duas pessoas abrindo ao mesmo tempo: as duas
// chamadas passavam juntas pela consulta "ja existe?" e nasciam duas conversas para o par.
describe("conversa direta e uma so por par", () => {
  test("aberturas simultaneas, dos dois lados, caem na mesma conversa", async () => {
    const dora = await app.criarConta("dora", "Marketing", { pessoa: "Dora Paz" });
    const enzo = await app.criarConta("enzo", "Marketing", { pessoa: "Enzo Sa" });
    const gravar = chat.criarGravacoesDoChat({ banco: app.banco, hub: app.hub });
    const ids = await Promise.all([
      gravar.abrirDireta({ id: dora }, enzo), gravar.abrirDireta({ id: enzo }, dora),
      gravar.abrirDireta({ id: dora }, enzo), gravar.abrirDireta({ id: enzo }, dora),
    ]);
    assert.ok(ids[0]);
    assert.deepEqual(ids, [ids[0], ids[0], ids[0], ids[0]]);
    const diretas = await app.banco.consultar(
      `SELECT a.conversa_id AS id FROM core_conversamembro a
         JOIN core_conversamembro b ON b.conversa_id = a.conversa_id AND b.usuario_id = ?
         JOIN core_conversa c ON c.id = a.conversa_id AND c.tipo = 'direta'
        WHERE a.usuario_id = ?`, [enzo, dora]);
    assert.equal(diretas.length, 1);
    assert.equal(await gravar.abrirDireta({ id: enzo }, dora), ids[0], "e continua a mesma depois");
  });
});
