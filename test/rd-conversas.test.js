// RD Station Conversas: o relatorio do mes somado (06/11/2026) — so contagens,
// nada da linha (nome, telefone) sobrevive a soma — e a tela que o desenha.

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import path from "node:path";

import { montarConfig } from "../backend/config.js";
import { agregarRelatorio, nomeDaTabulacao } from "../backend/integracoes/rd_conversas.js";
import { criarMotorDeTemplates } from "../backend/web/templates.js";
import { montarConversas } from "../backend/web/visoes/numeros.js";

const config = montarConfig({ SECRET_KEY: "teste-".repeat(10), DEBUG: "True" });

const linha = (extra = {}) => ({
  id: "x", channel: "whatsapp", closed: false, transferred: false, to_tabulation: "",
  total_send_messages: 2, total_receive_messages: 1,
  customer: { full_name: "Fulano Cliente", cel_phone: "5585999990000" }, ...extra,
});

describe("agregarRelatorio", () => {
  test("soma canal, assunto, abertas/encerradas, transferidas e mensagens; descarta o resto", () => {
    const r = agregarRelatorio({
      operadores: [
        linha(), linha({ closed: true, to_tabulation: "comercial__leed_parou_de_responder" }),
        linha({ closed: true, transferred: true, to_tabulation: "atendimento__duvida_solucionada", channel: "instagram" }),
        linha({ to_tabulation: "comercial__leed_parou_de_responder", total_send_messages: "7" }), null,
      ],
      chatbots: [linha(), linha({ channel: "instagram" })],
      rejeitados: 3,
    });
    assert.equal(r.total, 4);
    assert.equal(r.encerrados, 2);
    assert.equal(r.abertos, 2);
    assert.equal(r.transferidos, 1);
    assert.equal(r.sem_tabulacao, 1);
    assert.deepEqual(r.mensagens, { enviadas: 13, recebidas: 4 });
    assert.equal(r.chatbot, 2);
    assert.equal(r.rejeitados, 3);
    assert.deepEqual(r.canais.map((c) => [c.nome, c.n, c.chatbot, c.total, c.pct]), [["WhatsApp", 3, 1, 4, 100], ["Instagram", 1, 1, 2, 50]]);
    assert.deepEqual(r.tabulacoes.map((t) => [t.nome, t.n, t.pct]), [["Comercial: leed parou de responder", 2, 100], ["Atendimento: duvida solucionada", 1, 50]]);
    assert.equal(r.incompleto, false);
    assert.ok(!JSON.stringify(r).includes("Fulano") && !JSON.stringify(r).includes("5585"), "nada de cliente sai da soma");
  });

  test("vazio e incompleto", () => {
    const r = agregarRelatorio({ incompleto: true });
    assert.equal(r.total, 0);
    assert.deepEqual(r.canais, []);
    assert.equal(r.incompleto, true);
    assert.equal(nomeDaTabulacao("cancelamento__cancelou_o_contrato"), "Cancelamento: cancelou o contrato");
    assert.equal(nomeDaTabulacao("ouvidoria"), "Ouvidoria");
    assert.equal(nomeDaTabulacao(""), "Sem tabulação");
  });
});

describe("a tela", () => {
  test("montarConversas formata o relatorio e o parcial desenha o bloco; sem relatorio o bloco some", () => {
    const base = {
      ligado: true, minutos: 1, erro: null, inicio: "2026-11-01", fim: "2026-11-06",
      atendimentos: 50, tma: 1140, tme: 0, avaliacao: 4.6, chatbot: { atendimentos: 45, retencao: 15.5 }, contatos: null,
      setores: [], atendentes: [{ nome: "Leonardo", setores: "Atendimento", atendimentos: 17, tma: 2100, tme: 3, pct: 100 }], incompleto: false,
    };
    const relatorio = agregarRelatorio({ operadores: [linha({ closed: true, transferred: true, to_tabulation: "ouvidoria__duvida_resolvida" }), linha()], chatbots: [linha()], rejeitados: 1 });
    const estado = { ligado: true, minutos: 1, erro: null, resumo: { ...base, relatorio } };
    const rdc = montarConversas(estado, config);
    assert.equal(rdc.painel.relatorio.total_texto, "2");
    assert.equal(rdc.painel.relatorio.transferidos_pct, "50%");
    assert.equal(rdc.painel.relatorio.mensagens.por_atendimento, "3,0");
    assert.equal(rdc.painel.atendentes[0].tme_texto, "3 min");

    const motor = criarMotorDeTemplates({ ...config, pastaTemplates: path.join(process.cwd(), "frontend", "templates") });
    const html = motor.renderizar("parciais/_conversas.html", { rdc }).replace(/\s+/g, " ");
    assert.match(html, /O mês em detalhes/);
    assert.match(html, /Conversas abertas no mês<\/span> <b>2<\/b> <small>1 encerradas · 1 ainda abertas/);
    assert.match(html, /Transferidas<\/span> <b>1<\/b> <small>50% passaram/);
    // 10/11/2026: o canal virou pizza (rosca); o "só chatbot" vai na nota embaixo dela.
    assert.match(html, /<figure class="pizza"[^>]*data-chave="Por canal[\s\S]*<span class="pizza-nome"[^>]*>WhatsApp<\/span> <b>3<\/b> <small>100%<\/small>[\s\S]*Só chatbot: WhatsApp 1\./);
    assert.match(html, /Por assunto[\s\S]*Ouvidoria: duvida resolvida[\s\S]*<b>1<\/b>/);
    assert.match(html, /1 sem tabulação/);
    assert.match(html, /Recusadas<\/span> <b>1<\/b>/);
    assert.match(html, /<th scope="col" class="num">Espera média<\/th> <th scope="col" class="num">Duração média<\/th>/);
    assert.ok(!html.includes("Fulano"));

    const sem = montarConversas({ ...estado, resumo: { ...base, relatorio: null } }, config);
    const html2 = motor.renderizar("parciais/_conversas.html", { rdc: sem });
    assert.ok(!html2.includes("O mês em detalhes"), "sem o v4 no plano, o bloco nem aparece");
  });
});
