// Os numeros integrados, prontos para desenhar: o funil do RD Station CRM (por
// dia, no mes) e o que a coleta trouxe das plataformas (por mes, somado e por
// plataforma). Quem usa: a tela de Metricas (tudo) e a Visao geral (o resumo).
//
// Pedir o funil aqui e o "alguem esta olhando": se o resumo do CRM estiver
// velho, a busca dispara por tras e a tela e avisada quando chegar. As
// plataformas de anuncio NAO sao chamadas daqui — so se le o que ja foi gravado.

import * as consultas from "../../dominio/consultas.js";
import { CANAIS } from "../../dominio/modelos.js";
import { estado, INTEGRACOES } from "../../integracoes/registro.js";
import { CANAL_DA_INTEGRACAO } from "../../integracoes/servico.js";
import { maiorDe, montanha, pizza } from "../graficos.js";
import { formatarData } from "../templates.js";
import { hojeDaEmpresa } from "./comum.js";

const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const inteiro = new Intl.NumberFormat("pt-BR");
const porcento = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });
const decimal = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const formatarInteiro = (n) => inteiro.format(n);
const formatarReais = (n) => reais.format(n);

// Os pontos de uma montanha (web/graficos.js). Toda serie por dia tem `dia` e
// toda serie por mes tem `periodo`, ambos AAAA-MM-DD.
const pontosPorDia = (lista, campo, fuso) => lista.map((d) => ({
  rotulo: formatarData(d.dia, "D, d/m", fuso), curto: formatarData(d.dia, "d/m", fuso), valor: d[campo],
}));
const pontosPorMes = (lista, campo, fuso) => lista.map((m) => ({
  rotulo: formatarData(m.periodo, "F/Y", fuso), curto: formatarData(m.periodo, "M/y", fuso), valor: m[campo],
}));
/** Montanha de contagem (leads, negociacoes, visitas...), por dia. */
const contagemPorDia = (lista, campo, fuso) => montanha(pontosPorDia(lista, campo, fuso), { formatar: formatarInteiro });

/**
 * @returns {Promise<{funil: object, crm: object|null, canais: object, plataformas: object[]}>}
 */
/**
 * `fontes` (04/11/2026, um Set de chaves de FONTES_DAS_METRICAS) e o que a conta ve:
 * sem rd_crm o funil vem desligado; a soma dos canais e as plataformas so entram
 * com as fontes visiveis. Sem `fontes`, tudo (uso interno).
 */
export async function montarNumeros({ banco, config, env, funil, fontes = null }) {
  const ve = (chave) => !fontes || fontes.has(chave);
  const f = ve("rd_crm") ? (funil?.atual() ?? { ligado: false }) : { ligado: false, escondido: true };
  const r = f.resumo;

  let crm = null;
  if (r) {
    const origens = r.origensPorDia.map((o) => ({ nome: o.nome, total: o.total, pontos: pontosPorDia(o.dias, "n", config.fuso) }));
    const escala = maiorDe(...origens.map((o) => o.pontos));
    const maiorAtendimento = Math.max(1, ...r.atendentes.map((a) => a.atendidas));
    crm = {
      ...r,
      entradas: contagemPorDia(r.dias, "n", config.fuso),
      acumulado: contagemPorDia(r.dias, "acumulado", config.fuso),
      // Mesma escala nas origens: a montanha maior e mesmo a origem que trouxe mais.
      origens_graficos: origens.map((o) => ({ ...o, grafico: montanha(o.pontos, { maximo: escala, formatar: formatarInteiro }) })),
      atendentes: r.atendentes.map((a) => ({
        ...a, valor_texto: formatarReais(a.valor), pct: Math.round((a.atendidas / maiorAtendimento) * 100),
      })),
      vendas_valor: formatarReais(r.vendas.valor),
    };
    // Quem mais vendeu: a lista ja vem ordenada por vendas.
    crm.lider = crm.atendentes.find((a) => a.vendas > 0) ?? null;
    // As roscas: de onde vieram as negociacoes do mes, e como o valor vendido se divide.
    crm.pizza_origens = pizza(origens.map((o) => ({ nome: o.nome, valor: o.total })), { formatar: formatarInteiro, unidade: "negociações" });
    crm.pizza_vendas = pizza(r.atendentes.map((a) => ({ nome: a.nome, valor: a.valor })), { formatar: formatarReais, unidade: "vendidos", formato: "reais" });
  }

  const hoje = hojeDaEmpresa(config);
  const porMes = (meses, campo, formatar) => montanha(pontosPorMes(meses, campo, config.fuso), { formatar });
  const graficosDe = (meses) => ({
    tem: meses.some((m) => m.leads || m.investimento || m.alcance),
    leads: porMes(meses, "leads", formatarInteiro),
    investimento: porMes(meses, "investimento", formatarReais),
    custo: porMes(meses, "custo_por_lead", formatarReais),
    alcance: porMes(meses, "alcance", formatarInteiro),
  });
  const canaisVisiveis = fontes ? CANAIS.map(([c]) => c).filter(ve) : null;
  const canais = canaisVisiveis && !canaisVisiveis.length
    ? graficosDe([])
    : graficosDe(await consultas.metricasPorMes(banco, hoje, 12, null, canaisVisiveis));

  // Uma secao por plataforma que traz numero sozinha (so as fontes que a conta ve).
  const plataformas = [];
  for (const [chave, canal] of Object.entries(CANAL_DA_INTEGRACAO)) {
    if (!ve(canal)) continue;
    const integracao = INTEGRACOES.find((i) => i.chave === chave);
    plataformas.push({
      chave,
      canal,
      nome: integracao.nome,
      situacao: estado(integracao, env)[0],
      ...graficosDe(await consultas.metricasPorMes(banco, hoje, 12, canal)),
    });
  }

  return { funil: f, crm, canais, plataformas };
}

/**
 * A aba YouTube das Metricas, pronta para desenhar. `estado` vem de
 * youtube.atual() (integracoes/youtube_canal.js) — so a tela de Metricas o
 * pede, porque pedir e o que faz o servidor ir ao YouTube.
 */
export function montarYoutube(estado, config) {
  const r = estado?.resumo;
  if (!r) return { ...estado, painel: null };
  const maisVisto = Math.max(1, ...r.destaques.map((v) => v.visualizacoes));
  return {
    ...estado,
    painel: {
      ...r,
      inscritos_texto: r.inscritos === null ? "oculto" : formatarInteiro(r.inscritos),
      visualizacoes_texto: formatarInteiro(r.visualizacoes),
      interacoes_texto: formatarInteiro(r.interacoes),
      curtidas_texto: formatarInteiro(r.curtidas),
      comentarios_texto: formatarInteiro(r.comentarios),
      engajamento: r.visualizacoes_lidas ? porcento.format(r.interacoes / r.visualizacoes_lidas) : "—",
      grafico_visualizacoes: montanha(pontosPorMes(r.meses, "visualizacoes", config.fuso), { formatar: formatarInteiro }),
      grafico_interacoes: montanha(pontosPorMes(r.meses, "interacoes", config.fuso), { formatar: formatarInteiro }),
      no_periodo: {
        visualizacoes: formatarInteiro(r.meses.reduce((t, m) => t + m.visualizacoes, 0)),
        interacoes: formatarInteiro(r.meses.reduce((t, m) => t + m.interacoes, 0)),
        videos: r.meses.reduce((t, m) => t + m.videos, 0),
      },
      destaques: r.destaques.map((v) => ({
        ...v,
        visualizacoes_texto: formatarInteiro(v.visualizacoes),
        curtidas_texto: formatarInteiro(v.curtidas),
        comentarios_texto: formatarInteiro(v.comentarios),
        pct: Math.round((v.visualizacoes / maisVisto) * 100),
      })),
    },
  };
}

/** Minutos -> "menos de 1 min", "12 min" ou "1h05". Sem numero, "—". */
export function formatarDuracao(minutos) {
  if (minutos === null || minutos === undefined) return "—";
  const total = Math.round(minutos);
  if (total < 1) return "menos de 1 min";
  if (total < 60) return `${total} min`;
  return `${Math.floor(total / 60)}h${String(total % 60).padStart(2, "0")}`;
}

/**
 * A secao RD Station > Conversas das Metricas, pronta para desenhar. `estado`
 * vem de conversas.atual() (integracoes/rd_conversas.js) — so a tela de
 * Metricas o pede, porque pedir e o que faz o servidor ir ao RD Conversas.
 */
export function montarConversas(estado, config) {
  const r = estado?.resumo;
  if (!r) return { ...estado, painel: null };
  const comTempos = (linha) => ({
    ...linha,
    atendimentos_texto: formatarInteiro(linha.atendimentos),
    tma_texto: formatarDuracao(linha.tma),
    tme_texto: formatarDuracao(linha.tme),
    avaliacao_texto: linha.avaliacao ? decimal.format(linha.avaliacao) : "—",
  });
  return {
    ...estado,
    painel: {
      ...comTempos(r),
      chatbot: r.chatbot && {
        atendimentos_texto: formatarInteiro(r.chatbot.atendimentos),
        retencao_texto: porcento.format(r.chatbot.retencao / 100),
      },
      contatos: r.contatos && {
        ...r.contatos,
        total_texto: formatarInteiro(r.contatos.total),
        entradas: contagemPorDia(r.contatos.dias, "n", config.fuso),
        acumulado: contagemPorDia(r.contatos.dias, "acumulado", config.fuso),
        pizza_origens: pizza((r.contatos.origens ?? []).map((o) => ({ nome: o.nome, valor: o.n })), { formatar: formatarInteiro, unidade: "contatos" }),
      },
      relatorio: r.relatorio && {
        ...r.relatorio,
        total_texto: formatarInteiro(r.relatorio.total),
        encerrados_texto: formatarInteiro(r.relatorio.encerrados),
        abertos_texto: formatarInteiro(r.relatorio.abertos),
        transferidos_texto: formatarInteiro(r.relatorio.transferidos),
        transferidos_pct: r.relatorio.total ? porcento.format(r.relatorio.transferidos / r.relatorio.total) : "—",
        chatbot_texto: formatarInteiro(r.relatorio.chatbot),
        rejeitados_texto: formatarInteiro(r.relatorio.rejeitados),
        sem_tabulacao_texto: formatarInteiro(r.relatorio.sem_tabulacao),
        mensagens: {
          enviadas_texto: formatarInteiro(r.relatorio.mensagens.enviadas),
          recebidas_texto: formatarInteiro(r.relatorio.mensagens.recebidas),
          por_atendimento: r.relatorio.total ? decimal.format((r.relatorio.mensagens.enviadas + r.relatorio.mensagens.recebidas) / r.relatorio.total) : "—",
        },
        canais: r.relatorio.canais.map((c) => ({ ...c, n_texto: formatarInteiro(c.n), chatbot_texto: formatarInteiro(c.chatbot), total_texto: formatarInteiro(c.total) })),
        pizza_canais: pizza(r.relatorio.canais.map((c) => ({ nome: c.nome, valor: c.total })), { formatar: formatarInteiro, unidade: "conversas" }),
        tabulacoes: r.relatorio.tabulacoes.map((t) => ({ ...t, n_texto: formatarInteiro(t.n) })),
      },
      setores: r.setores.map(comTempos),
      atendentes: r.atendentes.map(comTempos),
    },
  };
}

/**
 * A secao RD Station > Marketing das Metricas, pronta para desenhar. `estado`
 * vem de marketing.atual() (integracoes/rd_marketing.js) — so a tela de
 * Metricas o pede, porque pedir e o que faz o servidor ir ao RD Marketing.
 */
export function montarMarketing(estado, config) {
  const r = estado?.resumo;
  if (!r) return { ...estado, painel: null };
  const pct = (n) => (n === null || n === undefined ? "—" : porcento.format(n / 100));
  const maisConversoes = Math.max(1, ...r.ativos.map((a) => a.conversoes));
  const comEmail = (e) => ({
    ...e,
    entregues_texto: formatarInteiro(e.entregues),
    abertura_texto: pct(e.abertura),
    cliques_texto: pct(e.cliques),
  });
  // O funil por dia (so no plano Pro/Advanced do RD), como a "Analise de Canais".
  const porDia = (campo) => contagemPorDia(r.funil.dias, campo, config.fuso);
  return {
    ...estado,
    painel: {
      ...r,
      funil: r.funil && {
        ...r.funil,
        visitantes_texto: formatarInteiro(r.funil.visitantes),
        conversoes_texto: formatarInteiro(r.funil.conversoes),
        qualificados_texto: formatarInteiro(r.funil.qualificados),
        oportunidades_texto: formatarInteiro(r.funil.oportunidades),
        vendas_texto: formatarInteiro(r.funil.vendas),
        taxa_texto: pct(r.funil.taxa),
        grafico_visitas: porDia("visitantes"),
        grafico_conversoes: porDia("conversoes"),
        grafico_oportunidades: porDia("oportunidades"),
        grafico_vendas: porDia("vendas"),
      },
      conversoes_texto: formatarInteiro(r.conversoes_no_mes),
      visitas_texto: formatarInteiro(r.visitas_no_mes),
      taxa_texto: pct(r.taxa_no_mes),
      ativos: r.ativos.map((a) => ({
        ...a,
        visitas_texto: formatarInteiro(a.visitas),
        conversoes_texto: formatarInteiro(a.conversoes),
        taxa_texto: pct(a.taxa),
        pct: Math.round((a.conversoes / maisConversoes) * 100),
      })),
      campanhas: r.campanhas.map((c) => ({
        ...comEmail(c),
        enviado_texto: c.enviado_em ? formatarData(c.enviado_em, "d/m", config.fuso) : "—",
      })),
      fluxos: r.fluxos.map(comEmail),
      email: comEmail(r.email),
    },
  };
}

/**
 * As roscas do mes nas plataformas de anuncio: onde foi o investimento e de onde
 * vieram os leads. So entram os canais com numero do mes mais recente (um cartao
 * velho por falha de API nao se mistura com os do mes).
 */
export function pizzasDosCanais(cartoes, config) {
  const periodos = cartoes.map((c) => String(c.atual?.periodo ?? "")).filter(Boolean).sort();
  const mes = periodos.at(-1);
  const doMes = cartoes.filter((c) => mes && String(c.atual?.periodo) === mes);
  return {
    tem: doMes.length > 1,
    mes: mes ? formatarData(mes, "F/Y", config.fuso) : "",
    investimento: pizza(doMes.map((c) => ({ nome: c.canal, valor: Number(c.atual.investimento) || 0 })), { formatar: formatarReais, unidade: "investidos", formato: "reais" }),
    leads: pizza(doMes.map((c) => ({ nome: c.canal, valor: Number(c.atual.leads) || 0 })), { formatar: formatarInteiro, unidade: "leads" }),
  };
}
