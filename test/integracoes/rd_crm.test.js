// RD Station CRM: o resumo do funil (so contagens), as regras de quando buscar
// e o bloco na tela de Canais. A API e simulada; nada sai pela rede.

import assert from "node:assert/strict";
import { after, afterEach, before, describe, test } from "node:test";

import { criarFunilDoCrm, resumoDoFunil } from "../../backend/integracoes/rd_crm.js";
import { subir } from "../apoio-web.js";

const TOKEN = "abc123tokendocrm456";
const ENV = { RD_CRM_TOKEN: TOKEN };
const fetchOriginal = globalThis.fetch;

const FUNIS = [
  { id: "f1", name: "SDR", deal_stages: [{ id: "e1", name: "Lead novo" }, { id: "e2", name: "Qualificado" }] },
  { id: "f2", name: "Comercial", deal_stages: [{ id: "e3", name: "Proposta enviada" }] },
  { id: "f3", name: "Vazio", deal_stages: [{ id: "e4", name: "Nunca usado" }] },
];
const negocio = (etapa, origem, win = null, { dia = "2026-09-02", quem = "Ana Vendas", valor = 0 } = {}) => ({
  id: Math.random().toString(16).slice(2), name: "Seguro auto — Maria da Silva", win, deal_stage: { id: etapa },
  created_at: `${dia}T10:00:00.000-03:00`, amount_total: valor, user: { name: quem, email: "vendedor@zen.com" },
  ...(origem ? { deal_source: { name: origem } } : {}),
  contacts: [{ name: "Maria da Silva", emails: [{ email: "maria@exemplo.com" }], phones: [{ phone: "11999990000" }] }],
});
// Criadas no mes, em duas paginas: 3 + 2 negociacoes.
const PAGINAS = [
  [negocio("e1", "Facebook Ads"), negocio("e1", "Facebook Ads", null, { dia: "2026-09-03" }), negocio("e2", null, null, { quem: "Beto" })],
  [negocio("e3", "Indicação por Clientes", true, { quem: "Beto", valor: 900 }), negocio("e1", "Facebook Ads", false)],
];
// Vendas fechadas no mes (uma delas entrou no mes passado: conta a venda mesmo assim).
const VENDAS = [
  negocio("e3", "Indicação por Clientes", true, { dia: "2026-08-20", quem: "Beto", valor: 1500 }),
  negocio("e3", "Facebook Ads", true, { dia: "2026-09-10", quem: "Carla", valor: 700 }),
];

let chamadas;
function simularCrm({ falhar = false } = {}) {
  chamadas = [];
  globalThis.fetch = async (url, ...resto) => {
    const u = new URL(String(url));
    if (u.host !== "crm.rdstation.com") return fetchOriginal(url, ...resto);
    chamadas.push(u);
    if (falhar) return new Response(JSON.stringify({ errors: "boom" }), { status: 500 });
    if (u.pathname.endsWith("/deal_pipelines")) return new Response(JSON.stringify(FUNIS));
    if (u.searchParams.get("win") === "true") return new Response(JSON.stringify({ total: 2, has_more: false, deals: VENDAS }));
    const pagina = Number(u.searchParams.get("page"));
    return new Response(JSON.stringify({ total: 5, has_more: pagina < PAGINAS.length, deals: PAGINAS[pagina - 1] ?? [] }));
  };
}
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

describe("resumo do funil", () => {
  test("conta por origem, funil e etapa, ganhas e perdidas — e pagina ate o fim", async () => {
    simularCrm();
    const r = await resumoDoFunil(ENV, { inicio: "2026-09-01", fim: "2026-09-29" });
    assert.equal(r.total, 5);
    assert.deepEqual([r.ganhas, r.perdidas, r.abertas], [1, 1, 3]);
    assert.deepEqual(r.origens.map((o) => [o.nome, o.n, o.pct]), [
      ["Facebook Ads", 3, 100], ["Indicação por Clientes", 1, 33], ["Sem origem", 1, 33],
    ], "maior primeiro, 'Sem origem' sempre no fim");
    assert.deepEqual(r.funis.map((f) => [f.nome, f.total]), [["SDR", 4], ["Comercial", 1]], "funil sem negociacao nao aparece");
    assert.deepEqual(r.funis[0].etapas.map((e) => [e.nome, e.n]), [["Lead novo", 3], ["Qualificado", 1]], "na ordem do funil");

    const deals = chamadas.filter((u) => u.pathname.endsWith("/deals") && u.searchParams.get("created_at_period"));
    assert.equal(deals.length, 2);
    assert.equal(deals[0].searchParams.get("created_at_period"), "true");
    assert.equal(deals[0].searchParams.get("start_date"), "2026-09-01");
    assert.equal(deals[0].searchParams.get("end_date"), "2026-09-29");
  });

  test("serie por dia (com zeros e acumulado) e montanhas das origens principais", async () => {
    simularCrm();
    const r = await resumoDoFunil(ENV, { inicio: "2026-09-01", fim: "2026-09-05" });
    assert.deepEqual(r.dias.map((d) => [d.dia, d.n, d.acumulado]), [
      ["2026-09-01", 0, 0], ["2026-09-02", 4, 4], ["2026-09-03", 1, 5], ["2026-09-04", 0, 5], ["2026-09-05", 0, 5],
    ]);
    assert.deepEqual(r.origensPorDia.map((o) => [o.nome, o.dias.map((d) => d.n)]), [
      ["Facebook Ads", [0, 2, 1, 0, 0]], ["Indicação por Clientes", [0, 1, 0, 0, 0]],
    ], "'Sem origem' nao ganha grafico: sozinho, repetiria as entradas por dia");
  });

  test("atendentes: quantos atendeu, quantos avancaram, e quem mais vendeu no mes (pela data da venda)", async () => {
    simularCrm();
    const r = await resumoDoFunil(ENV, { inicio: "2026-09-01", fim: "2026-09-29" });
    assert.deepEqual(r.vendas, { n: 2, valor: 2200 });
    assert.deepEqual(r.atendentes.map((a) => [a.nome, a.atendidas, a.avancaram, a.vendas, a.valor]), [
      ["Beto", 2, 2, 1, 1500], // vendeu mais em valor; a venda de agosto conta no mes em que fechou
      ["Carla", 0, 0, 1, 700], // vendeu sem ter negociacao criada no mes
      ["Ana Vendas", 3, 1, 0, 0], // atendeu mais, nao vendeu; a perdida conta como avancada
    ]);
  });

  test("atendentes: o .env tira quem nao e do ranking e mantem quem ainda nao atendeu no mes", async () => {
    simularCrm();
    const env = { ...ENV, RD_CRM_ATENDENTES_FORA: "beto , ANA VENDAS", RD_CRM_ATENDENTES_SEMPRE: "Tiago Martins, carla" };
    const r = await resumoDoFunil(env, { inicio: "2026-09-01", fim: "2026-09-29" });
    assert.deepEqual(r.atendentes.map((a) => [a.nome, a.atendidas, a.avancaram, a.vendas, a.valor]), [
      ["Carla", 0, 0, 1, 700], // ja estava: nao duplica, e fica com o nome que veio do CRM
      ["Tiago Martins", 0, 0, 0, 0],
    ]);
    assert.equal(r.total, 5, "os totais do funil continuam contando as negociacoes de quem saiu da tabela");
    assert.deepEqual(r.vendas, { n: 2, valor: 2200 });
  });

  test("LGPD: nenhum nome, e-mail ou telefone de cliente sai do resumo", async () => {
    simularCrm();
    const texto = JSON.stringify(await resumoDoFunil(ENV, { inicio: "2026-09-01", fim: "2026-09-29" }));
    for (const pessoal of ["Maria", "maria@exemplo.com", "11999990000"]) assert.ok(!texto.includes(pessoal), pessoal);
  });

  test("falha da API vira erro sem o token na mensagem", async () => {
    simularCrm({ falhar: true });
    await assert.rejects(resumoDoFunil(ENV, { inicio: "2026-09-01", fim: "2026-09-29" }), (e) => {
      assert.ok(!e.message.includes(TOKEN));
      return true;
    });
  });
});

describe("quando buscar", () => {
  const relogio = () => {
    let t = 1_000_000;
    return { agora: () => t, andar: (ms) => { t += ms; } };
  };
  const silencioso = { error() {} };

  test("so busca quando pedem, vale 5 minutos, e avisa a tela quando chega", async () => {
    simularCrm();
    const r = relogio();
    const avisos = [];
    const funil = criarFunilDoCrm({ env: ENV, hoje: () => "2026-09-29", agora: r.agora, publicar: (a) => avisos.push(a), registrar: silencioso });
    assert.equal(chamadas.length, 0, "ninguem olhando, nada sai");

    const primeiro = funil.atual();
    assert.equal(primeiro.resumo, null, "a tela nao espera a API");
    assert.equal(primeiro.buscando, true);
    await funil.esperar();
    assert.deepEqual(avisos, ["canais"]);
    assert.equal(funil.atual().resumo.total, 5);

    const antes = chamadas.length;
    r.andar(4 * 60_000);
    funil.atual();
    await funil.esperar();
    assert.equal(chamadas.length, antes, "com menos de 5 minutos, nao busca de novo");

    r.andar(61_000);
    funil.atual();
    await funil.esperar();
    assert.ok(chamadas.length > antes, "passou de 5 minutos: busca");
  });

  test("depois de uma falha, guarda o ultimo resumo e espera 30 segundos para tentar de novo", async () => {
    simularCrm();
    const r = relogio();
    const funil = criarFunilDoCrm({ env: ENV, hoje: () => "2026-09-29", agora: r.agora, registrar: silencioso });
    funil.atual();
    await funil.esperar();

    simularCrm({ falhar: true });
    r.andar(6 * 60_000);
    funil.atual();
    await funil.esperar();
    const depois = funil.atual();
    assert.equal(depois.resumo.total, 5, "o ultimo que deu certo continua");
    assert.match(depois.erro, /HTTP 500/);
    const n = chamadas.length;
    r.andar(10_000);
    funil.atual();
    assert.equal(chamadas.length, n, "piso de 30 segundos tambem depois de falha");
  });

  test("sem token: nunca chama a API", async () => {
    simularCrm();
    const funil = criarFunilDoCrm({ env: {}, hoje: () => "2026-09-29", registrar: silencioso });
    assert.equal(funil.atual().ligado, false);
    await funil.esperar();
    assert.equal(chamadas.length, 0);
  });
});

describe("na tela de Metricas", () => {
  let app;
  let leitor;
  before(async () => {
    app = await subir({ env: ENV });
    await app.criarConta("leitor", "Diretoria");
    leitor = app.navegador();
    await leitor.entrar("leitor");
  });
  after(() => app.encerrar());

  test("o bloco aparece, busca por tras e depois mostra as contagens — tambem para a Diretoria", async () => {
    simularCrm();
    const primeira = (await leitor.get("/metricas/")).texto;
    assert.match(primeira, /Funil de vendas/);
    await app.central.funil.esperar();
    const t = (await leitor.get("/metricas/?parcial=principal")).texto.replace(/\s+/g, " ");
    assert.match(t, /<span>Entraram no mês<\/span> <b>5<\/b>/);
    assert.match(t, /Onde estão as negociações/);
    assert.match(t, /Facebook Ads/);
    assert.ok(!t.includes("Maria") && !t.includes(TOKEN), "nada pessoal nem o token na tela");
  });

  test("sem token, a secao so explica onde ligar", async () => {
    const outro = await subir({ env: {} });
    await outro.criarConta("x", "Marketing");
    const n = outro.navegador();
    await n.entrar("x");
    const t = (await n.get("/metricas/")).texto;
    assert.match(t, /RD Station CRM ainda não está ligado/);
    assert.ok(!t.includes("Entraram no mês"));
    await outro.encerrar();
  });
});
