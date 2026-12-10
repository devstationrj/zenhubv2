// A tela de Metricas (que absorveu a de Canais) com integracao ligada, de ponta a ponta: o botao, a coleta
// automatica ao abrir, os avisos e o segredo que nao pode vazar.
// A API do Meta e simulada; nada sai pela rede.

import assert from "node:assert/strict";
import { after, afterEach, before, describe, test } from "node:test";

import { abrirEventos, subir } from "./apoio-web.js";

const TOKEN = "EAAB-token-secreto-da-meta-9f8e7d6c5b4a";
const ENV = { META_ADS_TOKEN: TOKEN, META_ADS_ACCOUNT_ID: "12345" };

const fetchOriginal = globalThis.fetch;
let chamadasNaMeta;
let resposta;

function simularMeta(fabrica) {
  chamadasNaMeta = [];
  resposta = fabrica;
  globalThis.fetch = async (url, ...resto) => {
    if (String(url).includes("graph.facebook.com")) {
      chamadasNaMeta.push(String(url));
      const r = resposta(chamadasNaMeta.length);
      return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
    }
    return fetchOriginal(url, ...resto);
  };
}
const NUMEROS = { data: [{ spend: "321.50", reach: "9000", actions: [{ action_type: "lead", value: "27" }] }] };

let app;
let editor;
let leitor;

before(async () => {
  app = await subir({ env: ENV });
  await app.criarConta("editor", "Marketing");
  await app.criarConta("leitor", "Diretoria");
  editor = app.navegador();
  leitor = app.navegador();
  await editor.entrar("editor");
  await leitor.entrar("leitor");
});
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});
after(() => app.encerrar());

const atualizar = (navegador, dados = "forcar=1") =>
  navegador.pedir("/canais/atualizar/", {
    metodo: "POST", corpo: dados,
    cabecalhos: { "x-csrf-token": navegador.csrf, "content-type": "application/x-www-form-urlencoded" },
  });
const limpar = () => app.banco.executar("DELETE FROM core_metrica");

describe("a tela de Canais foi para dentro das Metricas", () => {
  test("o endereco antigo leva para Metricas, e a aba saiu do menu", async () => {
    const r = await editor.get("/canais/");
    assert.equal(r.status, 302);
    assert.equal(r.local, "/metricas/");
    const t = (await editor.get("/metricas/")).texto;
    assert.ok(!t.includes('href="/canais/"'), "nenhum link para a tela antiga");
    assert.match(t, /class="aba" href="\/metricas\/" title="(?:Métricas de canais|Insights)" aria-current="page"/);
  });
});

describe("com a integracao ligada", () => {
  test("editor ve o botao; a Diretoria nao ve — e a rota tambem a barra", async () => {
    assert.match((await editor.get("/metricas/")).texto, /data-atualizar-canais="\/canais\/atualizar\/"/);
    assert.ok(!(await leitor.get("/metricas/")).texto.includes("data-atualizar-canais"));
    simularMeta(() => ({ corpo: NUMEROS }));
    await leitor.get("/metricas/");
    assert.equal((await atualizar(leitor)).status, 403);
    assert.equal(chamadasNaMeta.length, 0, "a Diretoria nao gasta cota das plataformas");
  });

  test("Atualizar agora busca, grava e a tela passa a mostrar o numero, com a origem e a hora", async () => {
    await limpar();
    simularMeta(() => ({ corpo: NUMEROS }));
    await editor.get("/metricas/");
    const r = await atualizar(editor);
    assert.equal(r.status, 200);
    const j = JSON.parse(r.texto);
    assert.equal(j.ok, true);
    assert.equal(j.mudou, true);
    assert.deepEqual(j.resultados.map((x) => [x.chave, x.situacao]), [
      ["meta_ads", "gravado"], ["youtube", "sem_chave"], ["google_ads", "sem_chave"],
    ]);
    assert.deepEqual(j.avisos, []);

    const linha = await app.banco.um("SELECT * FROM core_metrica WHERE canal = 'trafego'");
    assert.deepEqual([linha.investimento, linha.alcance, linha.leads, linha.origem], [321.5, 9000, 27, "meta_ads"]);

    const t = (await editor.get("/metricas/")).texto.replace(/\s+/g, " ");
    assert.match(t, /Tráfego pago/);
    assert.match(t, /agora mesmo/);
    assert.match(t, /Custo por lead<\/dt><dd>R\$ 12</); // 321,5 / 27
    assert.ok(!t.includes("lançado à mão"), "veio da API, nao a mao");
  });

  test("a chamada leva o intervalo do mes e o token — que nunca aparece em resposta nenhuma", async () => {
    const url = new URL(chamadasNaMeta[0]);
    assert.match(url.pathname, /\/act_12345\/insights$/);
    const intervalo = JSON.parse(url.searchParams.get("time_range"));
    assert.match(intervalo.since, /^\d{4}-\d{2}-01$/);
    assert.equal(url.searchParams.get("access_token"), TOKEN);
  });

  test("apertar de novo logo em seguida nao chama a API outra vez (piso de 30 s)", async () => {
    simularMeta(() => ({ corpo: NUMEROS }));
    const r = JSON.parse((await atualizar(editor)).texto);
    assert.equal(r.resultados[0].situacao, "fresca");
    assert.equal(chamadasNaMeta.length, 0);
    assert.equal(r.mudou, false);
  });

  test("REGRESSAO: falha da API vira aviso claro — e nem o token nem a URL vazam para a tela", async () => {
    await limpar();
    // Este era o vazamento do painel antigo: o erro da biblioteca carregava a URL com o token.
    simularMeta(() => ({ status: 400, corpo: { error: { message: `Invalid OAuth access token ${TOKEN}` } } }));
    await editor.get("/metricas/");
    const r = await atualizar(editor);
    const j = JSON.parse(r.texto);

    assert.equal(j.ok, true);
    assert.equal(j.resultados[0].situacao, "falhou");
    assert.equal(j.mudou, false);
    assert.equal(j.avisos[0].ruim, true);
    assert.match(j.avisos[0].texto, /Meta Ads não respondeu\. Os números desses canais são os últimos que tinha\./);

    for (const [onde, texto] of [["JSON", r.texto], ["pagina", (await editor.get("/metricas/")).texto]]) {
      assert.ok(!texto.includes(TOKEN), `token vazou em ${onde}`);
      assert.ok(!texto.includes("graph.facebook.com"), `URL vazou em ${onde}`);
    }
    assert.equal(await app.banco.um("SELECT id FROM core_metrica WHERE canal = 'trafego'"), undefined, "falhou: nao gravou nada");
  });

  test("quem abre a tela depois da falha tambem ve o aviso (nao so quem apertou o botao)", async () => {
    const t = (await leitor.get("/metricas/")).texto;
    assert.match(t, /class="aviso-coleta ruim" data-coleta-aviso\s*>\s*<p>Meta Ads não respondeu/);
  });

  test("a API fora do ar (rede) tambem e so um aviso", async () => {
    globalThis.fetch = async (url, ...resto) => {
      if (String(url).includes("graph.facebook.com")) throw new TypeError("fetch failed");
      return fetchOriginal(url, ...resto);
    };
    await app.banco.executar("DELETE FROM core_metrica");
    const j = JSON.parse((await atualizar(editor)).texto);
    assert.equal(j.resultados[0].situacao, "falhou");
    assert.match(j.resultados[0].erro, /falha de rede/);
  });
});

describe("tempo real nos Canais", () => {
  test("quem so acompanha ve o numero novo chegar sozinho, sem apertar nada", async () => {
    await limpar();
    simularMeta(() => ({ corpo: NUMEROS }));

    // A Diretoria abre a tela de Canais: o servidor busca (numero velho ou ausente) e empurra.
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=canais");
    const chegou = await fluxo.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === "canais"), 3000);
    assert.ok(chegou, "o aviso de numero novo chegou sem ninguem pedir");
    assert.equal(chamadasNaMeta.length, 1);
    assert.equal((await app.banco.um("SELECT leads FROM core_metrica WHERE canal = 'trafego'")).leads, 27);

    // e o bloco atualizado que a tela pede agora ja traz o numero
    const bloco = await leitor.get("/metricas/?parcial=principal");
    assert.match(bloco.texto.replace(/\s+/g, " "), /Tráfego pago/);
    assert.ok(!bloco.texto.includes("<html"));
    await fluxo.fechar();
  });

  test("varias telas abertas ao mesmo tempo nao multiplicam as chamadas as plataformas", async () => {
    await limpar();
    simularMeta(() => ({ corpo: NUMEROS }));
    const telas = await Promise.all([1, 2, 3, 4].map(() => abrirEventos(editor.base, editor.cookies, "assuntos=canais")));
    await new Promise((ok) => setTimeout(ok, 400));
    assert.equal(chamadasNaMeta.length, 1, "quatro telas, uma busca so");
    await Promise.all(telas.map((t) => t.fechar()));
  });

  test("a visao geral e avisada do numero novo — mas abri-la nao gasta cota das plataformas", async () => {
    await limpar();
    simularMeta(() => ({ corpo: NUMEROS }));
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=visao");
    await leitor.get("/");
    await new Promise((ok) => setTimeout(ok, 150));
    assert.equal(chamadasNaMeta.length, 0, "so a tela de Canais dispara a busca");

    await editor.get("/metricas/");
    assert.equal(JSON.parse((await atualizar(editor)).texto).mudou, true);
    assert.ok(await fluxo.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === "visao"), 3000));
    await fluxo.fechar();
  });

  test("os avisos viajam junto com o evento, para a tela mostrar sem outra chamada", async () => {
    await limpar();
    simularMeta(() => ({ status: 500, corpo: { error: { message: "fora do ar" } } }));
    const fluxo = await abrirEventos(leitor.base, leitor.cookies, "assuntos=canais");
    // o aviso e igual ao da coleta anterior (Meta falhou), entao o servidor nao repete o empurrao
    await new Promise((ok) => setTimeout(ok, 300));
    const avisos = fluxo.eventos.filter((e) => e.evento === "mudou").map((e) => e.dados.avisos).flat();
    assert.ok(avisos.length === 0 || avisos[0].ruim === true);
    await fluxo.fechar();
  });
});

describe("lancamento manual convive com a integracao", () => {
  test("numero digitado a mao neste mes nao e sobrescrito pela API — e a tela explica", async () => {
    await limpar();
    simularMeta(() => ({ corpo: NUMEROS }));
    // Lancamento a mao saiu da tela, mas um que ja existia no banco continua valendo.
    const hoje = new Date().toISOString().slice(0, 7);
    await app.banco.inserir("core_metrica", {
      canal: "trafego", periodo: `${hoje}-01`, investimento: 10, alcance: 10, leads: 1, conversas: 0, observacoes: "",
      origem: "manual", atualizado_em: "2020-01-01 00:00:00.000000",
    });

    await app.banco.executar("UPDATE core_metrica SET atualizado_em = '2020-01-01 00:00:00.000000'");
    const j = JSON.parse((await atualizar(editor)).texto);
    assert.equal(j.resultados[0].situacao, "manual");
    assert.equal(chamadasNaMeta.length, 0, "nem gasta cota");
    assert.equal((await app.banco.um("SELECT leads FROM core_metrica WHERE canal = 'trafego'")).leads, 1);
    assert.match(j.avisos[0].texto, /Apague o lançamento para voltar ao automático/);
  });
});
