// As telas do painel, pelo servidor de verdade: o que aparece, o que grava e o
// que NAO pode mais acontecer (cada teste de "regressao" abaixo corresponde a
// um erro achado na analise do painel antigo).

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import * as repo from "../backend/dominio/repositorio.js";
import { hojeNoFuso, inicioDaSemana, somarDias } from "../backend/dominio/tempo.js";
import { SENHA, subir } from "./apoio-web.js";

let app;
let hoje;
let editor;
let leitor;
let admin;
let dono;

const html = (t) => t.replace(/\s+/g, " ");
const ids = async (tabela) => (await app.banco.consultar(`SELECT id FROM ${tabela} ORDER BY id`)).map((l) => l.id);

async function semear() {
  const thais = await repo.inserir(app.banco, "responsavel", { nome: "Thais Souza", area: "Design", ativo: true });
  const erick = await repo.inserir(app.banco, "responsavel", { nome: "Erick Lima", area: "Video", ativo: true });
  const projeto = await repo.inserir(app.banco, "projeto", { nome: "Campanha de Natal", status: "andamento", progresso: 40, responsavel: thais });
  const demanda = await repo.inserir(app.banco, "demanda", {
    titulo: "Carrossel <script>alert(1)</script> de seguro", canal: "instagram", etapa: "producao", prioridade: "alta",
    prazo: hoje, responsavel: thais, projeto, observacoes: "Linha um\nLinha <b>dois</b>\n\nOutro paragrafo",
  });
  await repo.inserir(app.banco, "itemagenda", { titulo: "Live de terca", data: hoje, hora: "21:00:00", tipo: "live", canal: "youtube", responsavel: erick });
  await repo.inserir(app.banco, "metrica", { canal: "instagram", periodo: `${hoje.slice(0, 7)}-01`, investimento: 1234.5, alcance: 5000, leads: 50, conversas: 3 });
  await repo.inserir(app.banco, "influenciador", { nome: "Lia Influencer", rede: "instagram", handle: "@lia", status: "ativo", seguidores: 12000 });
  await repo.inserir(app.banco, "perfil", { nome: "Diretor Silva", cargo: "CEO", meta_semanal: 4, posts_semana: 2 });
  await repo.inserir(app.banco, "arquivo", { nome: "Roteiros", tipo: "pasta", projeto, url: "https://drive.google.com/x" });
  return { thais, erick, projeto, demanda };
}

let base;
before(async () => {
  app = await subir();
  hoje = hojeNoFuso(app.config.fuso);
  await app.criarConta("editor", "Marketing", { pessoa: "Conta do Editor" });
  await app.criarConta("leitor", "Diretoria");
  await app.criarConta("admin", "Administracao");
  await app.criarConta("dono", null, { superusuario: true, pessoa: "Dono do Painel" });
  base = await semear();
  editor = app.navegador();
  await editor.entrar("editor");
  leitor = app.navegador();
  await leitor.entrar("leitor");
  admin = app.navegador();
  await admin.entrar("admin");
  dono = app.navegador();
  await dono.entrar("dono");
});
after(() => app.encerrar());

// ============================================================ o que aparece

describe("as telas mostram os dados", () => {
  test("todas abrem, escapam o que vem do usuario e nao vazam 'undefined'", async () => {
    const paginas = ["/", "/agenda/", "/demandas/", `/demandas/${base.demanda}/`, "/projetos/", "/metricas/",
      "/influenciadores/", "/perfis/", "/equipe/", "/conexoes/"];
    for (const caminho of paginas) {
      const { status, texto } = await editor.get(caminho);
      assert.equal(status, 200, caminho);
      assert.ok(!texto.includes("<script>alert(1)</script>"), `HTML do usuario sem escape em ${caminho}`);
      assert.ok(!/undefined|\[object Object\]|NaN/.test(texto), `valor quebrado em ${caminho}`);
    }
    assert.match((await editor.get("/demandas/")).texto, /Carrossel &lt;script&gt;alert\(1\)&lt;\/script&gt; de seguro/);
  });

  test("todo link de editar de todas as telas abre", async () => {
    let total = 0;
    for (const caminho of ["/", "/agenda/", "/demandas/", "/projetos/", "/metricas/", "/influenciadores/", "/perfis/", "/equipe/"]) {
      const { texto } = await editor.get(caminho);
      for (const [, href] of texto.matchAll(/href="([^"]*\/editar\/[^"]*)"/g)) {
        total++;
        assert.equal((await editor.get(href.replaceAll("&amp;", "&"))).status, 200, href);
      }
    }
    assert.ok(total >= 9, `achou so ${total} links de editar`);
  });

  test("visao geral: numeros, atencao e agenda de hoje", async () => {
    const t = html((await editor.get("/")).texto);
    assert.match(t, /Demandas abertas<\/div><div class="v">1</);
    assert.match(t, /Carrossel/);
    assert.match(t, /Live de terca/);
    assert.match(t, /21:00/);
    assert.match(t, /Campanha de Natal/);
    assert.match(t, /40%/);
  });

  test("datas saem no formato brasileiro e no fuso da empresa", async () => {
    const [ano, mes, dia] = hoje.split("-");
    assert.match((await editor.get(`/demandas/${base.demanda}/`)).texto, new RegExp(`${dia}/${mes}/${ano}`));
    // criado_em e UTC no banco; a tela mostra o horario de Sao Paulo (UTC-3)
    await app.banco.executar("UPDATE core_demanda SET criado_em = '2026-03-10 02:30:00.000000' WHERE id = ?", [base.demanda]);
    assert.match((await editor.get(`/demandas/${base.demanda}/`)).texto, /Criada em 09\/03\/2026/);
  });

  test("texto longo do briefing vira paragrafos, com o HTML dentro escapado", async () => {
    const { texto } = await editor.get(`/demandas/${base.demanda}/`);
    assert.match(texto, /<p>Linha um<br>Linha &lt;b&gt;dois&lt;\/b&gt;<\/p>/);
    assert.match(texto, /<p>Outro paragrafo<\/p>/);
  });

  test("canais: cartao com a origem e o custo por lead, valores em formato brasileiro", async () => {
    const t = html((await editor.get("/metricas/")).texto);
    assert.match(t, /Instagram/);
    assert.match(t, /lançado à mão/);
    assert.match(t, /R\$ 1\.235/); // investimento arredondado, com milhar
    assert.match(t, /Custo por lead<\/dt><dd>R\$ 25</); // 1234,5 / 50
  });
});

// ============================================================ filtros e blocos

describe("filtros do quadro e blocos", () => {
  test("filtra por canal, busca (sem tratar % e _ como curinga) e por pessoa", async () => {
    await repo.inserir(app.banco, "demanda", { titulo: "Promo 100% off", canal: "youtube", etapa: "backlog", observacoes: "" });
    await repo.inserir(app.banco, "demanda", { titulo: "Promo 100 por cento", canal: "youtube", etapa: "backlog", observacoes: "" });

    const cards = async (q) => (await editor.get(`/demandas/${q}`)).texto.match(/class="t( [^"]*)?"/g)?.length ?? 0;
    assert.equal(await cards("?canal=youtube"), 2);
    assert.equal(await cards("?canal=instagram"), 1);
    assert.equal(await cards("?q=promo"), 2);
    // O pg-mem nao implementa o escape padrao do LIKE do PostgreSQL (barra invertida),
    // entao so o SQLite confere isto; no PostgreSQL de verdade o escape e o mesmo.
    if (process.env.TESTE_BANCO !== "pg") {
      assert.equal(await cards("?q=100%25"), 1, "% e literal na busca, nao curinga");
      assert.equal(await cards("?q=100_"), 0, "_ tambem");
    }
    assert.equal(await cards("?q=CARROSSEL"), 1, "sem diferenciar maiuscula");
    assert.equal(await cards("?quem=ninguem"), 2);
    assert.equal(await cards(`?quem=${base.thais}`), 1);

    await app.banco.executar("DELETE FROM core_demanda WHERE titulo LIKE 'Promo%'");
  });

  test("'minhas' so aparece para quem tem conta ligada a uma pessoa, e filtra por ela", async () => {
    assert.ok(!(await leitor.get("/demandas/")).texto.includes('value="minhas"'));
    assert.match((await editor.get("/demandas/")).texto, /value="minhas"[^>]*>Minhas \(Conta do Editor\)/);
    const pessoa = (await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Conta do Editor'")).id;
    const d = await repo.inserir(app.banco, "demanda", { titulo: "Minha demanda", etapa: "backlog", responsavel: pessoa });
    const t = (await editor.get("/demandas/?quem=minhas")).texto;
    assert.match(t, /Minha demanda/);
    assert.ok(!t.includes("Carrossel"));
    await app.banco.executar("DELETE FROM core_demanda WHERE id = ?", [d]);
  });

  test("bloco parcial devolve so o pedaco, com os filtros da URL", async () => {
    const r = await editor.get("/demandas/?canal=instagram&parcial=principal", { cabecalhos: { "x-requested-with": "fetch" } });
    assert.equal(r.status, 200);
    assert.ok(!r.texto.includes("<html") && !r.texto.includes("<form class=\"filters\""), "so o bloco");
    assert.match(r.texto, /Carrossel/);
    assert.ok(!r.texto.includes("Live de terca"));
    assert.equal((await editor.get("/demandas/?parcial=inexistente")).status, 404);
  });

  // REGRESSAO: no painel antigo o link "Editar" do cartao, depois da primeira
  // atualizacao de fundo, apontava para /vivo/canais/ (o pedaco de HTML cru).
  test("REGRESSAO: o next dos links de editar nunca leva o ?parcial=", async () => {
    // (o quadro de demandas e a agenda nao tem mais link de editar no cartao: e no detalhe)
    for (const caminho of ["/projetos/", "/equipe/", "/influenciadores/"]) {
      const { texto } = await editor.get(`${caminho}${caminho.includes("?") ? "&" : "?"}parcial=principal`);
      const nexts = [...texto.matchAll(/[?&]next=([^"&]+)/g)].map((m) => decodeURIComponent(m[1]));
      assert.ok(nexts.length > 0, `sem links de editar em ${caminho}`);
      for (const n of nexts) assert.ok(!n.includes("parcial"), `${caminho}: next=${n}`);
      assert.ok(nexts.every((n) => n.startsWith(caminho.split("?")[0])), `${caminho}: ${nexts}`);
    }
  });
});

// ============================================================ agenda e visao

describe("agenda", () => {
  test("mostra a semana, navega, e o + adicionar leva o dia", async () => {
    const t = (await editor.get("/agenda/")).texto;
    assert.match(t, /Live de terca/);
    assert.match(t, new RegExp(`/agenda/nova/\\?data=${hoje}&amp;next=`));
    assert.match(t, /Hoje/);

    const proxima = (await editor.get("/agenda/?semana=1")).texto;
    assert.ok(!proxima.includes("Live de terca"));
  });

  // REGRESSAO: ?semana=99999999999 derrubava a pagina com um erro 500.
  test("REGRESSAO: ?semana estranho nao derruba a tela", async () => {
    for (const semana of ["99999999999", "-99999999999", "abc", "1e9", "", "%00", "1.5", "9999", "-521"]) {
      const r = await editor.get(`/agenda/?semana=${semana}`);
      assert.equal(r.status, 200, semana);
      assert.match(r.texto, /Live de terca/, `${semana} cai na semana atual`);
    }
    assert.equal((await editor.get("/agenda/?semana=520")).status, 200);
  });

  test("novo item ja vem com a data do dia clicado, e ignora data invalida", async () => {
    const t = (await editor.get(`/agenda/nova/?data=${somarDias(hoje, 2)}`)).texto;
    assert.match(t, new RegExp(`name="data" id="id_data" value="${somarDias(hoje, 2)}"`));
    assert.ok(!(await editor.get("/agenda/nova/?data=lixo")).texto.includes('value="lixo"'));
  });

  // REGRESSAO: "Publicacoes na semana" contava tambem as semanas seguintes.
  test("REGRESSAO: publicacoes da semana nao incluem as das semanas futuras", async () => {
    const inicio = inicioDaSemana(hoje);
    const criados = [];
    for (const dia of [inicio, somarDias(inicio, 6), somarDias(inicio, 21), somarDias(inicio, 70), somarDias(inicio, -7)]) {
      criados.push(await repo.inserir(app.banco, "itemagenda", { titulo: `Post ${dia}`, data: dia, tipo: "publicacao" }));
    }
    const t = html((await editor.get("/")).texto);
    assert.match(t, /Publicações na semana<\/div><div class="v">2</, "so o primeiro e o ultimo dia desta semana");
    for (const id of criados) await app.banco.executar("DELETE FROM core_itemagenda WHERE id = ?", [id]);
  });

  // REGRESSAO: a ordem era alfabetica ("media, baixa, alta").
  test("REGRESSAO: prioridade ordena por importancia, projeto por andamento", async () => {
    const ordem = [];
    for (const p of ["baixa", "media", "alta"]) {
      ordem.push(await repo.inserir(app.banco, "demanda", { titulo: `Prio ${p}`, prioridade: p, etapa: "aprovacao", prazo: hoje, observacoes: "" }));
    }
    const t = (await editor.get("/demandas/?q=prio")).texto;
    const vistos = [...t.matchAll(/Prio (alta|media|baixa)/g)].map((m) => m[1]);
    assert.deepEqual(vistos, ["alta", "media", "baixa"]);
    for (const id of ordem) await app.banco.executar("DELETE FROM core_demanda WHERE id = ?", [id]);

    const ps = [];
    for (const s of ["concluido", "pausado", "planejamento"]) ps.push(await repo.inserir(app.banco, "projeto", { nome: `Proj ${s}`, status: s }));
    const lista = [...(await editor.get("/projetos/")).texto.matchAll(/<h3>(Campanha de Natal|Proj \w+)<\/h3>/g)].map((m) => m[1]);
    assert.deepEqual(lista, ["Campanha de Natal", "Proj planejamento", "Proj pausado", "Proj concluido"]);
    for (const id of ps) await app.banco.executar("DELETE FROM core_projeto WHERE id = ?", [id]);
  });
});

// ============================================================ demandas

describe("demandas: criar, mover, comentar, editar, excluir", () => {
  let id;

  test("criar grava, anota 'Demanda criada.' e volta para o quadro", async () => {
    await editor.get("/demandas/nova/");
    const r = await editor.post("/demandas/nova/", {
      titulo: "  Post do dia das maes  ", canal: "instagram", etapa: "backlog", prioridade: "alta", prazo: hoje,
      responsavel: String(base.thais), projeto: "", observacoes: "Briefing",
    });
    assert.equal(r.status, 302);
    assert.equal(r.local, "/demandas/");
    const linha = await app.banco.um("SELECT * FROM core_demanda WHERE titulo = 'Post do dia das maes'");
    assert.ok(linha, "titulo sem os espacos das pontas");
    id = linha.id;
    const eu = await app.banco.um("SELECT id FROM core_responsavel WHERE nome = 'Conta do Editor'");
    assert.equal(linha.responsavel_id, eu.id, "o responsavel e quem criou — o que o formulario mandou nao vale");
    assert.equal(linha.projeto_id, null);
    assert.equal(linha.trello_card_id, "", "campo de integracao nao e tocado pelo formulario");
    const historico = await app.banco.consultar("SELECT tipo, texto FROM core_movimento WHERE demanda_id = ?", [id]);
    assert.deepEqual(historico, [{ tipo: "criacao", texto: "Demanda criada." }]);
  });

  test("erros de validacao ficam ao lado do campo e o que foi digitado permanece", async () => {
    await editor.get("/demandas/nova/");
    const r = await editor.post("/demandas/nova/", { titulo: "", canal: "xyz", prazo: "31/12/2026", etapa: "backlog", prioridade: "media" });
    assert.equal(r.status, 200);
    const t = html(r.texto);
    assert.match(t, /Este campo é obrigatório\./);
    assert.match(t, /Faça uma escolha válida\. xyz não é uma das escolhas disponíveis\./);
    assert.match(t, /Informe uma data válida\./);
    assert.match(t, /value="31\/12\/2026"/, "o valor errado continua no campo");
  });

  test("o formulario nem tem o campo responsavel: e sempre quem salva", async () => {
    const tela = (await editor.get("/demandas/nova/")).texto;
    assert.ok(!tela.includes('name="responsavel"'));
    const r = await editor.post("/demandas/nova/", { titulo: "Forjada", etapa: "backlog", prioridade: "media", responsavel: "999999" });
    assert.equal(r.status, 302);
    const d = await app.banco.um("SELECT r.nome FROM core_demanda d JOIN core_responsavel r ON r.id = d.responsavel_id WHERE d.titulo = 'Forjada'");
    assert.equal(d.nome, "Conta do Editor");
    await app.banco.executar("DELETE FROM core_movimento WHERE demanda_id IN (SELECT id FROM core_demanda WHERE titulo = 'Forjada')");
    await app.banco.executar("DELETE FROM core_demanda WHERE titulo = 'Forjada'");
  });

  test("conta sem pessoa na equipe ganha uma ao salvar, uma vez so", async () => {
    for (const titulo of ["Do admin 1", "Do admin 2"]) {
      await admin.get("/demandas/nova/");
      assert.equal((await admin.post("/demandas/nova/", { titulo, etapa: "backlog", prioridade: "media" })).status, 302);
    }
    const pessoas = await app.banco.consultar(
      "SELECT r.id, r.nome FROM core_responsavel r JOIN auth_user u ON u.id = r.usuario_id WHERE u.username = 'admin'",
    );
    assert.equal(pessoas.length, 1);
    assert.equal(pessoas[0].nome, "admin");
    const donos = await app.banco.consultar("SELECT DISTINCT responsavel_id FROM core_demanda WHERE titulo LIKE 'Do admin%'");
    assert.deepEqual(donos.map((d) => d.responsavel_id), [pessoas[0].id]);
    await app.banco.executar("DELETE FROM core_movimento WHERE demanda_id IN (SELECT id FROM core_demanda WHERE titulo LIKE 'Do admin%')");
    await app.banco.executar("DELETE FROM core_demanda WHERE titulo LIKE 'Do admin%'");
  });

  test("mover avanca, volta e vai direto; nao passa das pontas; anota no historico", async () => {
    const etapa = async () => (await app.banco.um("SELECT etapa FROM core_demanda WHERE id = ?", [id])).etapa;
    await editor.get(`/demandas/${id}/`);
    await editor.post(`/demandas/${id}/mover/`, { direcao: "frente" });
    assert.equal(await etapa(), "producao");
    await editor.post(`/demandas/${id}/mover/`, { direcao: "tras" });
    await editor.post(`/demandas/${id}/mover/`, { direcao: "tras" });
    assert.equal(await etapa(), "backlog", "nao passa da primeira");
    await editor.post(`/demandas/${id}/mover/`, { para: "publicado" });
    assert.equal(await etapa(), "publicado");
    await editor.post(`/demandas/${id}/mover/`, { direcao: "frente" });
    assert.equal(await etapa(), "publicado", "nao passa da ultima");
    await editor.post(`/demandas/${id}/mover/`, { para: "inventada" });
    assert.equal(await etapa(), "publicado");

    const historico = (await app.banco.consultar("SELECT texto FROM core_movimento WHERE tipo = 'etapa' AND demanda_id = ? ORDER BY id", [id])).map((m) => m.texto);
    assert.deepEqual(historico, ["Backlog para Produção", "Produção para Backlog", "Backlog para Publicado"]);
  });

  test("dois cliques rapidos em 'avancar' andam uma casa so", async () => {
    await app.banco.executar("UPDATE core_demanda SET etapa = 'backlog' WHERE id = ?", [id]);
    await editor.get(`/demandas/${id}/`);
    // cada clique vem de uma tela que mostrava "backlog": o segundo chega com a etapa ja andada
    const [a, b] = await Promise.all([
      editor.post(`/demandas/${id}/mover/`, { para: "producao" }),
      editor.post(`/demandas/${id}/mover/`, { para: "producao" }),
    ]);
    assert.deepEqual([a.status, b.status], [302, 302]);
    const anotacoes = await app.banco.consultar("SELECT id FROM core_movimento WHERE tipo = 'etapa' AND texto = 'Backlog para Produção'");
    assert.equal(anotacoes.length, 2, "as duas linhas do teste anterior + esta");
    assert.equal((await app.banco.um("SELECT etapa FROM core_demanda WHERE id = ?", [id])).etapa, "producao");
  });

  test("comentar guarda o recado (escapado) e ignora comentario vazio", async () => {
    await editor.get(`/demandas/${id}/`);
    await editor.post(`/demandas/${id}/comentar/`, { texto: "  Ficou otimo <i>mesmo</i>  " });
    await editor.post(`/demandas/${id}/comentar/`, { texto: "   " });
    const c = await app.banco.consultar("SELECT texto FROM core_movimento WHERE tipo = 'comentario' AND demanda_id = ?", [id]);
    assert.deepEqual(c, [{ texto: "Ficou otimo <i>mesmo</i>" }]);
    const t = (await editor.get(`/demandas/${id}/`)).texto;
    assert.match(t, /Ficou otimo &lt;i&gt;mesmo&lt;\/i&gt;/);
    assert.match(t, /Conta do Editor/, "quem fez");
  });

  test("REGRESSAO: o atalho do cartao da demanda abre o detalhe, nao a edicao — e vale para a leitura", async () => {
    for (const quem of [editor, leitor]) {
      const quadro = html((await quem.get("/demandas/")).texto);
      const cartao = /<div class="card [^"]*cartao-clicavel[^"]*"[^>]*>(.*?)class="cartao-selos"/.exec(quadro);
      assert.ok(cartao, "o cartao e clicavel");
      assert.match(cartao[1], /class="t abrir-cartao" href="\/demandas\/\d+\/"/);
    }
  });

  test("leitura le o detalhe mas nao comenta, nem move", async () => {
    assert.equal((await leitor.get(`/demandas/${id}/`)).status, 200);
    // ("m-comentario" e a classe de um comentario que ja existe; o que nao pode ter e o formulario)
    assert.ok(!(await leitor.get(`/demandas/${id}/`)).texto.includes(`action="/demandas/${id}/comentar/"`));
    assert.equal((await leitor.post(`/demandas/${id}/comentar/`, { texto: "oi" })).status, 403);
    assert.equal((await leitor.post(`/demandas/${id}/mover/`, { direcao: "frente" })).status, 403);
  });

  test("editar anota so o que mudou, com nomes legiveis — e quem editou vira o responsavel", async () => {
    await app.banco.executar("UPDATE core_demanda SET responsavel_id = ? WHERE id = ?", [base.thais, id]);
    await editor.get(`/demandas/${id}/editar/`);
    await editor.post(`/demandas/${id}/editar/`, {
      titulo: "Post do dia das maes", canal: "instagram", etapa: "producao", prioridade: "media", prazo: somarDias(hoje, 3),
      responsavel: String(base.erick), projeto: String(base.projeto), observacoes: "Briefing editado",
    });
    const a = await app.banco.um("SELECT texto FROM core_movimento WHERE tipo = 'alteracao' AND demanda_id = ?", [id]);
    assert.match(a.texto, /prioridade: Alta para Média/);
    assert.match(a.texto, /prazo: \d\d\/\d\d\/\d{4} para \d\d\/\d\d\/\d{4}/);
    assert.match(a.texto, /responsável: Thais Souza para Conta do Editor/);
    assert.match(a.texto, /projeto: — para Campanha de Natal/);
    assert.ok(!a.texto.includes("titulo:"), "titulo nao mudou");
    assert.ok(!a.texto.includes("observacoes"), "briefing nao e vigiado (mudaria demais)");
  });

  test("excluir pede confirmacao, so apaga por POST e leva o historico junto", async () => {
    assert.match((await editor.get(`/demandas/${id}/excluir/`)).texto, /Excluir mesmo assim/);
    assert.ok(await repo.existe(app.banco, "demanda", id), "GET nao apaga");
    await editor.post(`/demandas/${id}/excluir/`);
    assert.equal(await repo.existe(app.banco, "demanda", id), false);
    assert.equal((await app.banco.consultar("SELECT id FROM core_movimento WHERE demanda_id = ?", [id])).length, 0);
    assert.equal((await editor.get(`/demandas/${id}/`)).status, 404);
  });

  test("ids que nao existem ou nao sao numero dao 404 (nunca 500)", async () => {
    for (const caminho of ["/demandas/999999/", "/demandas/abc/", "/demandas/0/", "/demandas/-1/", "/demandas/99999999999999/",
      "/demandas/999999/editar/", "/agenda/999999/editar/", "/cadastro/projeto/999999/editar/", "/cadastro/inventado/novo/",
      "/cadastro/projeto/abc/excluir/"]) {
      assert.equal((await editor.get(caminho)).status, 404, caminho);
    }
  });
});

// ============================================================ trava de edicao

describe("trava de edicao: ninguem grava por cima de ninguem", () => {
  let id;
  before(async () => {
    id = await repo.inserir(app.banco, "demanda", { titulo: "Peca compartilhada", etapa: "backlog", observacoes: "original" });
  });

  const versaoDoFormulario = (t) => /name="versao" value="([^"]+)"/.exec(t)?.[1];
  const campos = (extra) => ({ titulo: "Peca compartilhada", canal: "", etapa: "backlog", prioridade: "media", prazo: "", responsavel: "", projeto: "", observacoes: "original", ...extra });

  test("se outra pessoa gravou no meio, nada e sobrescrito e a tela mostra o que foi digitado", async () => {
    const a = app.navegador();
    const b = app.navegador();
    await a.entrar("editor");
    await b.entrar("admin");

    const abertoPorA = (await a.get(`/demandas/${id}/editar/`)).texto;
    const versaoDeA = versaoDoFormulario(abertoPorA);
    const abertoPorB = (await b.get(`/demandas/${id}/editar/`)).texto;

    assert.equal((await b.post(`/demandas/${id}/editar/`, campos({ versao: versaoDoFormulario(abertoPorB), observacoes: "mudanca do B" }))).status, 302);

    const recusado = await a.post(`/demandas/${id}/editar/`, campos({ versao: versaoDeA, observacoes: "mudanca do A" }));
    assert.equal(recusado.status, 200);
    assert.match(recusado.texto, /Não salvei\./);
    assert.match(recusado.texto, />mudanca do A</, "o que A digitou continua na tela");
    assert.equal((await app.banco.um("SELECT observacoes FROM core_demanda WHERE id = ?", [id])).observacoes, "mudanca do B");

    // com a versao nova (a que a tela devolveu), salvar de novo vale
    const novaVersao = versaoDoFormulario(recusado.texto);
    assert.notEqual(novaVersao, versaoDeA);
    assert.equal((await a.post(`/demandas/${id}/editar/`, campos({ versao: novaVersao, observacoes: "mudanca do A" }))).status, 302);
    assert.equal((await app.banco.um("SELECT observacoes FROM core_demanda WHERE id = ?", [id])).observacoes, "mudanca do A");
  });

  // REGRESSAO: conferir e depois gravar (dois passos) deixava passar duas
  // gravacoes simultaneas.
  test("REGRESSAO: duas gravacoes ao mesmo tempo com a mesma versao — so uma passa", async () => {
    const a = app.navegador();
    const b = app.navegador();
    await a.entrar("editor");
    await b.entrar("admin");
    const versao = versaoDoFormulario((await a.get(`/demandas/${id}/editar/`)).texto);
    await b.get(`/demandas/${id}/editar/`);

    const [ra, rb] = await Promise.all([
      a.post(`/demandas/${id}/editar/`, campos({ versao, observacoes: "corrida A" })),
      b.post(`/demandas/${id}/editar/`, campos({ versao, observacoes: "corrida B" })),
    ]);
    assert.deepEqual([ra.status, rb.status].sort(), [200, 302], "uma grava (302), a outra e recusada (200)");
  });

  test("formulario sem versao (tela antiga, robo) passa direto", async () => {
    const n = app.navegador();
    await n.entrar("editor");
    await n.get(`/demandas/${id}/editar/`);
    assert.equal((await n.post(`/demandas/${id}/editar/`, campos({ observacoes: "sem versao" }))).status, 302);
  });

  test("o cadastro apagado enquanto se edita da 404, nao erro", async () => {
    const outro = await repo.inserir(app.banco, "demanda", { titulo: "Vai sumir", etapa: "backlog", observacoes: "" });
    const n = app.navegador();
    await n.entrar("editor");
    const versao = versaoDoFormulario((await n.get(`/demandas/${outro}/editar/`)).texto);
    await app.banco.executar("DELETE FROM core_demanda WHERE id = ?", [outro]);
    const r = await n.post(`/demandas/${outro}/editar/`, campos({ versao, titulo: "Vai sumir" }));
    assert.equal(r.status, 404);
  });
});

// ============================================================ cadastros

describe("cadastros genericos", () => {
  test("numeros: vazio, negativo, texto e passando do limite dao erro claro", async () => {
    await editor.get("/cadastro/perfil/novo/");
    const r = await editor.post("/cadastro/perfil/novo/", { nome: "Numeros", meta_semanal: "abc", posts_semana: "99999999" });
    const t = html(r.texto);
    assert.match(t, /Informe um número inteiro\./);
    assert.match(t, /menor ou igual a 32767/);
    const neg = html((await editor.post("/cadastro/perfil/novo/", { nome: "Numeros", meta_semanal: "-5", posts_semana: "0" })).texto);
    assert.match(neg, /maior ou igual a 0/);
  });

  test("projeto: progresso passa de 100? recusa. URL com javascript:? recusa", async () => {
    await editor.get("/cadastro/projeto/novo/");
    const r = await editor.post("/cadastro/projeto/novo/", { nome: "P", status: "andamento", progresso: "150", pasta: "javascript:alert(1)" });
    assert.match(html(r.texto), /menor ou igual a 100/);
    assert.match(html(r.texto), /Informe uma URL válida\./);
    assert.equal((await ids("core_projeto")).length, 1);
  });

  test("nome repetido de pessoa da equipe e recusado (unico)", async () => {
    await editor.get("/cadastro/responsavel/novo/");
    const r = await editor.post("/cadastro/responsavel/novo/", { nome: "Thais Souza", area: "", ativo: "on" });
    assert.match(r.texto, /Já existe uma pessoa na equipe com este nome\./);
  });

  test("editar mantem a pessoa desativada na lista de escolha do projeto que ja e dela", async () => {
    const velha = await repo.inserir(app.banco, "responsavel", { nome: "Saiu da Empresa", ativo: false });
    const p = await repo.inserir(app.banco, "projeto", { nome: "Herdado", status: "andamento", responsavel: velha });
    const t = (await editor.get(`/cadastro/projeto/${p}/editar/`)).texto;
    assert.match(t, new RegExp(`<option value="${velha}" selected>Saiu da Empresa</option>`), "sem isso, salvar apagaria o responsavel em silencio");
    const novo = (await editor.get("/cadastro/projeto/novo/")).texto;
    assert.ok(!novo.includes("Saiu da Empresa"), "mas nao aparece para um projeto novo");
    await app.banco.executar("DELETE FROM core_projeto WHERE id = ?", [p]);
  });

  test("apagar uma pessoa limpa as referencias a ela; apagar projeto tambem", async () => {
    const p = await repo.inserir(app.banco, "responsavel", { nome: "Temporaria", ativo: true });
    const proj = await repo.inserir(app.banco, "projeto", { nome: "Temporario", status: "andamento", responsavel: p });
    const d = await repo.inserir(app.banco, "demanda", { titulo: "Ligada", etapa: "backlog", responsavel: p, projeto: proj, observacoes: "" });
    const a = await repo.inserir(app.banco, "arquivo", { nome: "Ligado", projeto: proj });

    await editor.get(`/cadastro/responsavel/${p}/excluir/`);
    assert.equal((await editor.post(`/cadastro/responsavel/${p}/excluir/`)).status, 302);
    let linha = await app.banco.um("SELECT responsavel_id, projeto_id FROM core_demanda WHERE id = ?", [d]);
    assert.equal(linha.responsavel_id, null);
    assert.equal((await app.banco.um("SELECT responsavel_id FROM core_projeto WHERE id = ?", [proj])).responsavel_id, null);

    await editor.post(`/cadastro/projeto/${proj}/excluir/`);
    linha = await app.banco.um("SELECT projeto_id FROM core_demanda WHERE id = ?", [d]);
    assert.equal(linha.projeto_id, null);
    assert.equal((await app.banco.um("SELECT projeto_id FROM core_arquivo WHERE id = ?", [a])).projeto_id, null);
  });

  // REGRESSAO: o formulario de pessoa deixava qualquer editor ligar uma conta de acesso.
  test("REGRESSAO: editor nao ve nem consegue ligar conta de acesso a uma pessoa", async () => {
    const pessoa = await repo.inserir(app.banco, "responsavel", { nome: "Sem Conta", ativo: true });
    assert.ok(!(await editor.get(`/cadastro/responsavel/${pessoa}/editar/`)).texto.includes('name="usuario"'));

    const contaAlheia = (await app.banco.um("SELECT id FROM auth_user WHERE username = 'leitor'")).id;
    await editor.post(`/cadastro/responsavel/${pessoa}/editar/`, { nome: "Sem Conta", area: "", ativo: "on", usuario: String(contaAlheia) });
    assert.equal((await app.banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoa])).usuario_id, null);

    assert.match((await admin.get(`/cadastro/responsavel/${pessoa}/editar/`)).texto, /name="usuario"/);
  });

  test("REGRESSAO: ?next= de outro site ou javascript: nao vira link nem redirecionamento", async () => {
    for (const next of ["javascript:alert(document.cookie)", "//site-do-mal.com/x", "https://site-do-mal.com", "/\\evil.com"]) {
      const t = (await editor.get(`/demandas/nova/?next=${encodeURIComponent(next)}`)).texto;
      const cancelar = /<a class="btn" href="([^"]*)">Cancelar/.exec(t)?.[1];
      assert.equal(cancelar, "/demandas/", next);
      assert.ok(!t.includes("javascript:alert"), next);
      assert.match(t, /name="next" value=""/);
    }
  });

  test("depois de salvar volta para onde a pessoa estava, se for deste site", async () => {
    await editor.get("/demandas/nova/?next=%2Fagenda%2F");
    const r = await editor.post("/demandas/nova/", { titulo: "Volta pra agenda", etapa: "backlog", prioridade: "media", next: "/agenda/" });
    assert.equal(r.local, "/agenda/");
    const de_fora = await editor.post("/demandas/nova/", { titulo: "Nao volta", etapa: "backlog", prioridade: "media", next: "https://site-do-mal.com" });
    assert.equal(de_fora.local, "/demandas/");
    await app.banco.executar("DELETE FROM core_demanda WHERE titulo IN ('Volta pra agenda', 'Nao volta')");
  });

  // REGRESSAO: ?quem=² (e parecidos) derrubava o quadro com um erro 500.
  test("REGRESSAO: parametros estranhos nunca dao erro 500", async () => {
    for (const q of ["?quem=%C2%B2", "?quem=99999999999999999999", "?quem=-1", "?quem=%00", "?canal=%00", "?q=%25%25%25", "?q=" + "a".repeat(5000)]) {
      assert.equal((await editor.get(`/demandas/${q}`)).status, 200, q);
    }
    for (const c of ["/metricas/?fonte=%00", "/agenda/?semana=%00", "/?x=%00"]) {
      assert.equal((await editor.get(c)).status, 200, c);
    }
  });

  test("pagina inexistente: 404 amigavel para quem entrou, texto simples para visitante", async () => {
    const logado = await editor.get("/nao-existe/");
    assert.equal(logado.status, 404);
    assert.match(logado.texto, /Esta página não existe/);
    const visitante = await app.navegador().get("/nao-existe/");
    assert.equal(visitante.status, 404);
    assert.equal(visitante.texto, "Não encontrado.", "nao entrega nada sobre o painel a quem nao entrou");
  });
});
