// Os numeros integrados, prontos para desenhar: o funil do RD Station CRM (por
// dia, no mes) e o que a coleta trouxe das plataformas (por mes, somado e por
// plataforma). Quem usa: a tela de Metricas (tudo) e a Visao geral (o resumo).
//
// Pedir o funil aqui e o "alguem esta olhando": se o resumo do CRM estiver
// velho, a busca dispara por tras e a tela e avisada quando chegar. As
// plataformas de anuncio NAO sao chamadas daqui — so se le o que ja foi gravado.

import * as consultas from "../../dominio/consultas.js";
import { estado, INTEGRACOES } from "../../integracoes/registro.js";
import { CANAL_DA_INTEGRACAO } from "../../integracoes/servico.js";
import { maiorDe, montanha } from "../graficos.js";
import { formatarData } from "../templates.js";
import { hojeDaEmpresa } from "./comum.js";

const reais = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const inteiro = new Intl.NumberFormat("pt-BR");
export const formatarInteiro = (n) => inteiro.format(n);

/**
 * @returns {Promise<{funil: object, crm: object|null, canais: object, plataformas: object[]}>}
 */
export async function montarNumeros({ banco, config, env, funil }) {
  const f = funil?.atual() ?? { ligado: false };
  const r = f.resumo;
  const porDia = (lista, campo) => lista.map((d) => ({
    rotulo: formatarData(d.dia, "D, d/m", config.fuso), curto: formatarData(d.dia, "d/m", config.fuso), valor: d[campo],
  }));

  let crm = null;
  if (r) {
    const origens = r.origensPorDia.map((o) => ({ nome: o.nome, total: o.total, pontos: porDia(o.dias, "n") }));
    const escala = maiorDe(...origens.map((o) => o.pontos));
    const maiorAtendimento = Math.max(1, ...r.atendentes.map((a) => a.atendidas));
    crm = {
      ...r,
      entradas: montanha(porDia(r.dias, "n"), { formatar: formatarInteiro }),
      acumulado: montanha(porDia(r.dias, "acumulado"), { formatar: formatarInteiro }),
      // Mesma escala nas origens: a montanha maior e mesmo a origem que trouxe mais.
      origens_graficos: origens.map((o) => ({ ...o, grafico: montanha(o.pontos, { maximo: escala, formatar: formatarInteiro }) })),
      atendentes: r.atendentes.map((a) => ({
        ...a, valor_texto: reais.format(a.valor), pct: Math.round((a.atendidas / maiorAtendimento) * 100),
      })),
      lider: r.atendentes.find((a) => a.vendas > 0) ?? null,
      vendas_valor: reais.format(r.vendas.valor),
    };
    if (crm.lider) crm.lider = { ...crm.lider, valor_texto: reais.format(crm.lider.valor) };
  }

  const hoje = hojeDaEmpresa(config);
  const serie = (meses, campo) => meses.map((m) => ({
    rotulo: formatarData(m.periodo, "F/Y", config.fuso), curto: formatarData(m.periodo, "M/y", config.fuso), valor: m[campo],
  }));
  const graficosDe = (meses) => ({
    tem: meses.some((m) => m.leads || m.investimento || m.alcance),
    leads: montanha(serie(meses, "leads"), { formatar: formatarInteiro }),
    investimento: montanha(serie(meses, "investimento"), { formatar: (n) => reais.format(n) }),
    custo: montanha(serie(meses, "custo_por_lead"), { formatar: (n) => reais.format(n) }),
    alcance: montanha(serie(meses, "alcance"), { formatar: formatarInteiro }),
  });
  const canais = graficosDe(await consultas.metricasPorMes(banco, hoje));

  // Uma secao por plataforma que traz numero sozinha.
  const plataformas = [];
  for (const [chave, canal] of Object.entries(CANAL_DA_INTEGRACAO)) {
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

const porcento = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 1 });

/**
 * A aba YouTube das Metricas, pronta para desenhar. `estado` vem de
 * youtube.atual() (integracoes/youtube_canal.js) — so a tela de Metricas o
 * pede, porque pedir e o que faz o servidor ir ao YouTube.
 */
export function montarYoutube(estado, config) {
  const r = estado?.resumo;
  if (!r) return { ...estado, painel: null };
  const serie = (campo) => r.meses.map((m) => ({
    rotulo: formatarData(m.periodo, "F/Y", config.fuso), curto: formatarData(m.periodo, "M/y", config.fuso), valor: m[campo],
  }));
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
      grafico_visualizacoes: montanha(serie("visualizacoes"), { formatar: formatarInteiro }),
      grafico_interacoes: montanha(serie("interacoes"), { formatar: formatarInteiro }),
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
