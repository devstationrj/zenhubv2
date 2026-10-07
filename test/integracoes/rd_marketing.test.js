// RD Station Marketing: o acesso pelo refresh token, o resumo (funil mes a mes,
// conversoes por ativo, campanhas de e-mail), as regras de quando buscar e a
// secao na tela de Metricas. A API e simulada; nada sai pela rede.

import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { servidorDeUmaVolta } from "../../backend/integracoes/autorizar_google.js";
import { criarPainelDoMarketing, pedirAcesso, resumoDoMarketing } from "../../backend/integracoes/rd_marketing.js";
import { subir } from "../apoio-web.js";

const ENV = { RD_CLIENT_ID: "cliente-id", RD_CLIENT_SECRET: "segredo-do-app", RD_REFRESH_TOKEN: "refresh-secreto" };
const fetchOriginal = globalThis.fetch;

let chamadas;
// O mes do funil (plano Pro): total de 01 a 07/10 e a serie por dia, que fecha com ele.
const ponto = (dia, visitas, conversoes, oportunidades, vendas) => ({
  reference_day: dia, visitors_count: visitas, contacts_count: conversoes, qualified_contacts_count: 0,
  opportunities_count: oportunidades, sales_count: vendas,
});
const FUNIL_DO_MES = [ponto("2026-10-01", 1000, 80, 10, 3)];
const FUNIL_POR_DIA = [ponto("2026-10-01", 600, 50, 6, 1), ponto("2026-10-03", 400, 30, 4, 2)];

function simularRd({ recusar = false, semFunil = false, porDia = FUNIL_POR_DIA } = {}) {
  chamadas = [];
  const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status });
  globalThis.fetch = async (url, pedido = {}, ...resto) => {
    const u = new URL(String(url));
    if (u.host !== "api.rd.services") return fetchOriginal(url, pedido, ...resto);
    chamadas.push({ url: u, pedido });
    if (u.pathname === "/auth/token") {
      if (recusar) return json({ error: "invalid_grant", error_description: "refresh token revogado" }, 401);
      return json({ access_token: "acesso-de-24h", expires_in: 86400, refresh_token: "refresh-secreto" });
    }
    if (pedido.headers?.Authorization !== "Bearer acesso-de-24h") return json({ error: "invalid_token" }, 401);
    if (u.pathname === "/platform/analytics/funnel") {
      // Como na conta da Zen: o acesso vale, mas o plano nao inclui o funil.
      if (semFunil) return json({ errors: { error_type: "FORBIDDEN", error_message: "You do not have access to this resource." } }, 401);
      const agrupado = u.searchParams.get("grouped_by");
      return json({ grouped_by: agrupado, funnel: agrupado === "daily" ? porDia : FUNIL_DO_MES });
    }
    if (u.pathname === "/platform/analytics/workflow_emails") {
      return json({
        workflow_email_statistics: [
          { workflow_name: "Boas-vindas", email_name: "Oi!", email_delivered_count: 500, email_opened_unique_count: 250, email_clicked_unique_count: 50 },
          { workflow_name: "Parado", email_name: "Nunca", email_delivered_count: 0, email_opened_unique_count: 0, email_clicked_unique_count: 0 },
        ],
      });
    }
    if (u.pathname === "/platform/analytics/conversions") {
      return json({
        conversions: [
          { asset_identifier: "Cotação <auto>", asset_type: "LandingPage", visits_count: 400, conversions_count: 40 },
          { asset_identifier: "Pop-up saída", asset_type: "Popup", visits_count: 600, conversions_count: 12 },
          { asset_identifier: "Parada", asset_type: "Forms", visits_count: 0, conversions_count: 0 },
        ],
      });
    }
    if (u.pathname === "/platform/analytics/emails") {
      return json({
        emails: [
          { campaign_name: "Renovação", send_at: "2026-10-02T10:00:00-03:00", email_delivered_count: 1000, email_opened_count: 400, email_clicked_count: 50 },
          { campaign_name: "Vida", send_at: "2026-10-05T10:00:00-03:00", email_delivered_count: 500, email_opened_count: 100, email_clicked_count: 25 },
        ],
      });
    }
    return json({ error: "rota desconhecida" }, 404);
  };
}
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

describe("acesso ao RD Marketing", () => {
  test("troca o refresh token por um acesso de 24h, com folga", async () => {
    simularRd();
    const a = await pedirAcesso(ENV, 0);
    assert.equal(a.token, "acesso-de-24h");
    assert.equal(a.expiraEm, (86400 - 600) * 1000);
    assert.deepEqual(JSON.parse(chamadas[0].pedido.body), {
      client_id: "cliente-id", client_secret: "segredo-do-app", refresh_token: "refresh-secreto",
    });
  });

  test("refresh token recusado vira erro sem segredo na mensagem", async () => {
    simularRd({ recusar: true });
    await assert.rejects(pedirAcesso(ENV), (e) => {
      assert.match(e.message, /HTTP 401: invalid_grant/);
      for (const segredo of Object.values(ENV)) assert.ok(!e.message.includes(segredo));
      return true;
    });
  });
});

describe("resumo do RD Marketing", () => {
  test("so o mes atual: funil, conversoes por ativo, campanhas e e-mails de automacao", async () => {
    simularRd();
    const r = await resumoDoMarketing("acesso-de-24h", { hoje: "2026-10-07" });

    const { dias, ...total } = r.funil;
    assert.deepEqual(total, { visitantes: 1000, conversoes: 80, qualificados: 0, oportunidades: 10, vendas: 3, taxa: 8 });
    assert.equal(dias.length, 7, "todos os dias do mes ate hoje, mesmo os sem numero");
    assert.deepEqual(dias.map((d) => d.conversoes), [50, 0, 30, 0, 0, 0, 0]);
    assert.deepEqual(r.ativos.map((a) => [a.nome, a.tipo, a.conversoes, a.taxa]), [
      ["Cotação <auto>", "Landing page", 40, 10],
      ["Pop-up saída", "Pop-up", 12, 2],
    ]);
    assert.deepEqual([r.conversoes_no_mes, r.visitas_no_mes, r.taxa_no_mes], [52, 1000, 5.2]);
    assert.deepEqual(r.campanhas.map((c) => [c.nome, c.abertura, c.cliques]), [["Vida", 20, 5], ["Renovação", 40, 5]]);
    assert.deepEqual(r.fluxos.map((e) => [e.fluxo, e.nome, e.abertura]), [["Boas-vindas", "Oi!", 50]], "fluxo sem entrega nao ocupa linha");
    // Campanhas e fluxos juntos, media pesada pelos entregues: (400 + 100 + 250) / 2000.
    assert.deepEqual(r.email, { entregues: 2000, abertura: 37.5, cliques: 6.3 });

    // Nada pede mais de 45 dias para tras (o plano da Zen recusa): tudo comeca no dia 1º.
    for (const c of chamadas.filter((c) => c.url.pathname.startsWith("/platform/"))) {
      assert.deepEqual([c.url.searchParams.get("start_date"), c.url.searchParams.get("end_date")], ["2026-10-01", "2026-10-07"]);
    }
  });

  test("plano sem o funil: a secao segue sem ele, o resto chega", async () => {
    simularRd({ semFunil: true });
    const r = await resumoDoMarketing("acesso-de-24h", { hoje: "2026-10-07" });
    assert.equal(r.funil, null);
    assert.equal(r.conversoes_no_mes, 52);
  });

  test("serie por dia que vem acumulada vira o numero de cada dia", async () => {
    // Cada dia somado aos anteriores: o ultimo e o total do mes, e a soma passaria dele.
    simularRd({ porDia: [ponto("2026-10-01", 600, 50, 6, 1), ponto("2026-10-02", 1000, 80, 10, 3)] });
    const r = await resumoDoMarketing("acesso-de-24h", { hoje: "2026-10-02" });
    assert.deepEqual(r.funil.dias.map((d) => [d.visitantes, d.conversoes, d.vendas]), [[600, 50, 1], [400, 30, 2]]);
  });

  test("outra falha (RD fora do ar) continua derrubando a busca", async () => {
    globalThis.fetch = async () => new Response("{}", { status: 500 });
    await assert.rejects(resumoDoMarketing("acesso-de-24h", { hoje: "2026-10-07" }), /HTTP 500/);
  });
});

describe("quando o RD Marketing e chamado", () => {
  const relogio = () => {
    let ms = 1_000_000;
    return { agora: () => ms, andar: (s) => { ms += s * 1000; } };
  };
  const novo = (r, env = ENV) => criarPainelDoMarketing({ env, hoje: () => "2026-10-07", agora: r.agora, registrar: { error() {} } });
  const acessos = () => chamadas.filter((c) => c.url.pathname === "/auth/token").length;

  test("sem as tres chaves, nada sai", async () => {
    simularRd();
    const p = novo(relogio(), { RD_CLIENT_ID: "x", RD_CLIENT_SECRET: "y" });
    assert.equal(p.atual().ligado, false);
    await p.esperar();
    assert.equal(chamadas.length, 0);
  });

  test("o acesso e reaproveitado ate quase vencer; o numero vale 5 minutos", async () => {
    simularRd();
    const r = relogio();
    const p = novo(r);
    p.atual();
    await p.esperar();
    assert.equal(p.atual().resumo.conversoes_no_mes, 52);
    assert.equal(acessos(), 1);

    const antes = chamadas.length;
    r.andar(60);
    p.atual();
    assert.equal(chamadas.length, antes, "com menos de 5 minutos, nao busca de novo");

    r.andar(5 * 60);
    p.atual();
    await p.esperar();
    assert.ok(chamadas.length > antes);
    assert.equal(acessos(), 1, "o acesso de 24h ainda vale");

    r.andar(24 * 3600);
    p.atual();
    await p.esperar();
    assert.equal(acessos(), 2, "venceu: pede outro");
  });

  test("falha: guarda o erro e respeita o piso de 30 segundos", async () => {
    simularRd({ recusar: true });
    const r = relogio();
    const p = novo(r);
    p.atual();
    await p.esperar();
    assert.match(p.atual().erro, /HTTP 401/);
    const n = chamadas.length;
    r.andar(10);
    p.atual();
    assert.equal(chamadas.length, n);
  });
});

describe("autorizacao de uma volta", () => {
  test("com state, recusa a volta que nao trouxer o mesmo valor", async () => {
    const { porta, esperarCodigo, fechar } = await servidorDeUmaVolta({ plataforma: "o RD Station", estado: "abc" });
    try {
      const recusa = assert.rejects(esperarCodigo, /nao e deste pedido/);
      const r = await fetch(`http://127.0.0.1:${porta}/rd?code=roubado&state=outro`);
      assert.match(await r.text(), /Nao deu certo/);
      await recusa;
    } finally {
      fechar();
    }
  });
});

describe("secao Marketing nas Metricas", () => {
  test("plano da Zen (sem funil): conversoes, campanhas e automacao, com nome escapado", async () => {
    const app = await subir({ env: ENV });
    try {
      await app.criarConta("dir", "Diretoria");
      const quem = app.navegador();
      await quem.entrar("dir");
      simularRd({ semFunil: true });

      const antes = (await quem.get("/metricas/?fonte=rd_marketing")).texto;
      assert.match(antes, /Buscando os números do RD Marketing/);
      // Com o Marketing ligado, o "RD Station" de cima abre nele.
      assert.match(antes.split('class="seletor-fontes sub"')[0], /href="\?fonte=rd_marketing" data-fonte="rd_marketing"\s+data-grupo=/);
      await app.central.marketing.esperar();

      const t = (await quem.get("/metricas/?fonte=rd_marketing&parcial=principal")).texto;
      const secao = t.split('data-fonte="rd_marketing"')[1].split("</section>")[0];
      assert.match(secao, /precisam do plano Pro do RD Station Marketing/);
      assert.doesNotMatch(secao, /Visitas no mês/, "sem o funil, nada de numero que pareca o da Analise de Canais");
      assert.match(secao, /Cotação &lt;auto&gt;/);
      assert.match(secao, /Landing page/);
      assert.ok(!secao.includes("Parada"), "ativo sem visita nem conversao nao ocupa linha");
      assert.match(secao, /Boas-vindas/);
      assert.match(secao, /<td class="num">50%<\/td>/);
    } finally {
      globalThis.fetch = fetchOriginal;
      await app.encerrar();
    }
  });

  test("plano Pro: visitas, conversoes, oportunidades e vendas do mes, com os graficos por dia", async () => {
    const app = await subir({ env: ENV });
    try {
      await app.criarConta("dir", "Diretoria");
      const quem = app.navegador();
      await quem.entrar("dir");
      simularRd();
      await quem.get("/metricas/?fonte=rd_marketing");
      await app.central.marketing.esperar();

      const t = (await quem.get("/metricas/?fonte=rd_marketing&parcial=principal")).texto;
      const secao = t.split('data-fonte="rd_marketing"')[1].split("</section>")[0];
      assert.match(secao, /Visitas no mês<\/span>\s*<b>1\.000<\/b>/);
      assert.match(secao, /Conversões<\/span>\s*<b>80<\/b>\s*<small>8% das visitas/);
      assert.match(secao, /Vendas<\/span>\s*<b>3<\/b>/);
      for (const g of ["Visitas por dia", "Conversões por dia", "Oportunidades por dia", "Vendas por dia"]) assert.match(secao, new RegExp(g));
      assert.doesNotMatch(secao, /precisam do plano Pro/);
    } finally {
      globalThis.fetch = fetchOriginal;
      await app.encerrar();
    }
  });
});
