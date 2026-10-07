// RD Station Conversas: o resumo do atendimento (geral, por setor e por
// atendente), as regras de quando buscar e a secao na tela de Metricas.
// A API e simulada; nada sai pela rede.

import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { criarPainelDasConversas, emMinutos, resumoDasConversas } from "../../backend/integracoes/rd_conversas.js";
import { formatarDuracao } from "../../backend/web/visoes/numeros.js";
import { subir } from "../apoio-web.js";

const TOKEN = "jwt.do.rd.conversas.secreto";
const ENV = { RD_CONVERSAS_TOKEN: TOKEN };
const fetchOriginal = globalThis.fetch;

// Ana e do Comercial, Beto do Sinistro e do Comercial, Caio (gestor) nao atendeu.
const EQUIPE = [
  { id: "e1", name: "Ana Atendente", email: "ana@zen.com" },
  { id: "e2", name: "Beto <b>", email: "beto@zen.com" },
  { id: "e3", name: "Caio Gestor", email: "caio@zen.com" },
];
const FICHAS = {
  e1: { email: "ana@zen.com", role: "operator", departments: [{ key: "d-com", name: "Comercial" }] },
  e2: { email: "beto@zen.com", role: "operator", departments: [{ key: "d-sin", name: "Sinistro" }, { key: "d-com", name: "Comercial" }] },
  e3: { email: "caio@zen.com", role: "manager", departments: [] },
};
const RESUMOS = {
  geral: { attendancesTotal: 120, tma: { val: 14, unit: "min" }, tme: { val: 1.5, unit: "h" }, tmeOut: { val: 0, unit: "min" } },
  "d-com": { attendancesTotal: 90, tma: { val: 10, unit: "min" }, tme: { val: 3, unit: "min" } },
  "d-sin": { attendancesTotal: 40, tma: { val: 25, unit: "min" }, tme: { val: 2, unit: "h" } },
  e1: { attendancesTotal: 70, tma: { val: 9, unit: "min" }, tme: { val: 3, unit: "min" } },
  e2: { attendancesTotal: 50, tma: { val: 20, unit: "min" }, tme: { val: 5, unit: "min" } },
  e3: { attendancesTotal: 0, tma: { val: 0, unit: "min" }, tme: { val: 0, unit: "min" } },
};

let chamadas;
function simularConversas({ falhar = false, semAvaliacao = false } = {}) {
  chamadas = [];
  const json = (corpo, status = 200) => new Response(JSON.stringify(corpo), { status });
  globalThis.fetch = async (url, pedido = {}, ...resto) => {
    const u = new URL(String(url));
    if (u.host !== "api.tallos.com.br") return fetchOriginal(url, pedido, ...resto);
    chamadas.push({ url: u, pedido });
    if (falhar) return json({ error: { code: "unauthorized", message: "Token inválido" } }, 401);
    const p = u.pathname;
    if (p === "/v2/employees") return json({ employees: EQUIPE });
    if (p.startsWith("/v1/employees/")) return json(FICHAS[p.split("/").pop()]);
    if (p === "/v1/analytics/attendances/summary") {
      return json(RESUMOS[u.searchParams.get("department_ids") ?? u.searchParams.get("employee_ids") ?? "geral"]);
    }
    if (p === "/v1/analytics/attendances/reviews/average") {
      if (semAvaliacao) return json({ error: { code: "forbidden", message: "Plano sem avaliação" } }, 403);
      return json({ reviews_average: u.searchParams.get("department_ids") === "d-sin" ? 3.84 : 4.6 });
    }
    if (p === "/v1/analytics/attendances/retention") return json({ retention: 37.5, chatBotAttendances: 80 });
    if (p === "/v1/analytics/contacts/origin") {
      return json({
        granularity: "day",
        totals_by_origin: { whatsapp: 9, instagram: 3, site: 0 },
        data: [
          { reference_day: "2026-10-01", total: 5, totals: { whatsapp: 4, instagram: 1 } },
          { reference_day: "2026-10-03", total: 7, totals: { whatsapp: 5, instagram: 2 } },
          // o dia seguinte (o fim pedido a API) fica de fora
          { reference_day: "2026-10-08", total: 99, totals: {} },
        ],
      });
    }
    return json({ error: { message: "rota desconhecida" } }, 404);
  };
}
afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

describe("resumo do RD Conversas", () => {
  test("le a equipe, junta os setores e resume o geral, cada setor e cada atendente", async () => {
    simularConversas();
    const r = await resumoDasConversas(ENV, { inicio: "2026-10-01", fim: "2026-10-07", fuso: "America/Sao_Paulo" });

    assert.equal(r.atendimentos, 120);
    assert.equal(r.tma, 14);
    assert.equal(r.tme, 90, "1,5 h vira 90 min");
    assert.equal(r.avaliacao, 4.6);
    assert.deepEqual(r.chatbot, { atendimentos: 80, retencao: 37.5 });

    assert.deepEqual(r.setores.map((s) => [s.nome, s.pessoas, s.atendimentos, s.tme, s.avaliacao, s.pct]), [
      ["Comercial", 2, 90, 3, 4.6, 100],
      ["Sinistro", 1, 40, 120, 3.8, 44],
    ]);
    // Quem nao atendeu no mes (o gestor) nao ocupa linha; o e-mail nunca sai daqui.
    assert.deepEqual(r.atendentes.map((a) => [a.nome, a.setores, a.atendimentos]), [
      ["Ana Atendente", "Comercial", 70],
      ["Beto <b>", "Sinistro, Comercial", 50],
    ]);
    assert.ok(!JSON.stringify(r).includes("@zen.com"));

    assert.equal(r.contatos.total, 12, "so os dias do mes pedido");
    assert.equal(r.contatos.dias.length, 7);
    assert.deepEqual(r.contatos.dias.at(-1), { dia: "2026-10-07", n: 0, acumulado: 12 });
    assert.deepEqual(r.contatos.origens.map((o) => [o.nome, o.n]), [["whatsapp", 9], ["instagram", 3]]);
    assert.equal(r.incompleto, false);
  });

  test("o token vai no cabecalho, nunca na URL, e o periodo termina no dia seguinte", async () => {
    simularConversas();
    await resumoDasConversas(ENV, { inicio: "2026-10-01", fim: "2026-10-01", fuso: "America/Sao_Paulo" });
    for (const c of chamadas) {
      assert.equal(c.pedido.headers.Authorization, `Bearer ${TOKEN}`);
      assert.ok(!String(c.url).includes(TOKEN));
    }
    const resumo = chamadas.find((c) => c.url.pathname === "/v1/analytics/attendances/summary").url.searchParams;
    assert.deepEqual([resumo.get("start_date"), resumo.get("end_date"), resumo.get("timezone")], ["2026-10-01", "2026-10-02", "America/Sao_Paulo"]);
  });

  test("plano sem avaliacao: fica sem a nota, o resto chega", async () => {
    simularConversas({ semAvaliacao: true });
    const r = await resumoDasConversas(ENV, { inicio: "2026-10-01", fim: "2026-10-07", fuso: "America/Sao_Paulo" });
    assert.equal(r.avaliacao, null);
    assert.equal(r.setores[0].avaliacao, null);
    assert.equal(r.atendimentos, 120);
  });

  test("token recusado vira erro sem o token na mensagem", async () => {
    simularConversas({ falhar: true });
    await assert.rejects(resumoDasConversas(ENV, { inicio: "2026-10-01", fim: "2026-10-07", fuso: "America/Sao_Paulo" }), (e) => {
      assert.match(e.message, /HTTP 401: Token inválido/);
      assert.ok(!e.message.includes(TOKEN));
      return true;
    });
  });

  test("tempos: horas viram minutos e a tela escreve curto", () => {
    assert.equal(emMinutos({ val: 2, unit: "h" }), 120);
    assert.equal(emMinutos({ val: 7.5, unit: "min" }), 7.5);
    assert.equal(emMinutos(undefined), null);
    assert.equal(formatarDuracao(null), "—");
    assert.equal(formatarDuracao(0.4), "menos de 1 min");
    assert.equal(formatarDuracao(14), "14 min");
    assert.equal(formatarDuracao(65), "1h05");
  });
});

describe("quando o RD Conversas e chamado", () => {
  const relogio = () => {
    let ms = 1_000_000;
    return { agora: () => ms, andar: (s) => { ms += s * 1000; } };
  };
  const novo = (r, env = ENV) => criarPainelDasConversas({
    env, hoje: () => "2026-10-07", agora: r.agora, registrar: { error() {} },
  });

  test("sem token, nada sai; ninguem olhando, nada sai", async () => {
    simularConversas();
    const p = novo(relogio(), {});
    assert.equal(p.atual().ligado, false);
    await p.esperar();
    novo(relogio());
    assert.equal(chamadas.length, 0);
  });

  test("vale 5 minutos; a equipe so e relida de hora em hora", async () => {
    simularConversas();
    const r = relogio();
    const p = novo(r);
    p.atual();
    await p.esperar();
    assert.equal(p.atual().resumo.atendimentos, 120);
    const equipeLida = () => chamadas.filter((c) => c.url.pathname === "/v2/employees").length;
    assert.equal(equipeLida(), 1);

    const antes = chamadas.length;
    r.andar(60);
    p.atual();
    assert.equal(chamadas.length, antes, "com menos de 5 minutos, nao busca de novo");

    r.andar(5 * 60);
    p.atual();
    await p.esperar();
    assert.ok(chamadas.length > antes, "passou de 5 minutos: busca");
    assert.equal(equipeLida(), 1, "a equipe da busca anterior ainda vale");

    r.andar(60 * 60);
    p.atual();
    await p.esperar();
    assert.equal(equipeLida(), 2);
  });

  test("falha: guarda o erro, nao tenta antes de 30 segundos", async () => {
    simularConversas({ falhar: true });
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

describe("secao Conversas nas Metricas", () => {
  test("mostra o geral, a tabela de setores e a de atendentes, com nome escapado", async () => {
    const app = await subir({ env: ENV });
    try {
      await app.criarConta("dir", "Diretoria");
      const quem = app.navegador();
      await quem.entrar("dir");
      simularConversas();

      const antes = (await quem.get("/metricas/?fonte=rd_conversas")).texto;
      assert.match(antes, /Buscando os números do RD Conversas/);
      // Com o Conversas ligado, o "RD Station" de cima abre nele.
      assert.match(antes.split('class="seletor-fontes sub"')[0], /href="\?fonte=rd_conversas" data-fonte="rd_conversas"\s+data-grupo=/);
      await app.central.conversas.esperar();

      const t = (await quem.get("/metricas/?fonte=rd_conversas&parcial=principal")).texto;
      const secao = t.split('data-fonte="todas rd_conversas"')[1].split('data-fonte="todas"')[0];
      assert.match(secao, /Atendimentos no mês<\/span>\s*<b>120<\/b>/);
      assert.match(secao, /<b>1h30<\/b>/, "espera media");
      assert.match(secao, /<b>4,6<\/b>/);
      assert.match(secao, /37,5%/);
      assert.match(secao, /Comercial <small class="atendentes-extra">2 pessoas<\/small>/);
      assert.match(secao, /Sinistro <small class="atendentes-extra">1 pessoa<\/small>/);
      assert.match(secao, /Beto &lt;b&gt;/);
      assert.ok(!secao.includes("Caio Gestor"));
      assert.match(secao, /whatsapp/);
    } finally {
      globalThis.fetch = fetchOriginal;
      await app.encerrar();
    }
  });
});
