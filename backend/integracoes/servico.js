// A coleta de metricas: buscar nas APIs, decidir o que ainda vale, gravar.
//
// Tres regras moram aqui e valem para a tela, para o botao e para o agendador:
//
//   1. Numero buscado ha menos de 5 minutos nao e buscado de novo. As
//      plataformas consolidam em horas e cobram cota por chamada.
//   2. Nem o botao "Atualizar agora" fura o piso de 30 segundos.
//   3. Lancamento feito a mao nunca e sobrescrito pela coleta. Quem digitou
//      um numero sabia o que fazia; se ele quiser a busca automatica de volta,
//      apaga o lancamento.
//
// Uma coleta de cada vez: se uma ja esta rodando para o mesmo dia, quem pedir
// outra recebe o resultado da que esta em andamento (nao dispara a segunda
// chamada as APIs). Um pedido para outro dia (o fechamento) espera a vez e roda.

import { instanteParaBanco, agoraParaBanco, corteEmMinutos, dataValida, hojeNoFuso, primeiroDoMes } from "../dominio/tempo.js";
import { coletar as buscarNasApis } from "./coleta.js";
import { FONTES } from "./fontes/index.js";
import { INTEGRACOES } from "./registro.js";

export const VALIDADE_MINUTOS = 5;
export const PISO_SEGUNDOS = 30;

/** Qual integracao alimenta qual canal de Metrica. */
export const CANAL_DA_INTEGRACAO = {
  meta_ads: "trafego",
  youtube: "youtube",
  google_ads: "google_ads",
};

const NOMES = Object.fromEntries(INTEGRACOES.map((i) => [i.chave, i.nome]));

/** Frases curtas para a tela, a partir do resultado de uma coleta. */
export function avisosDaColeta(resultados) {
  const avisos = [];
  const falhas = resultados.filter((r) => r.situacao === "falhou");
  if (falhas.length) {
    avisos.push({
      ruim: true,
      texto: `${falhas.map((r) => `${r.nome} não respondeu`).join("; ")}. Os números desses canais são os últimos que tinha.`,
    });
  }
  for (const r of resultados.filter((x) => x.situacao === "manual")) {
    avisos.push({
      ruim: false,
      texto: `${r.nome}: há um lançamento feito à mão neste mês, então a busca automática não o sobrescreve. Apague o lançamento para voltar ao automático.`,
    });
  }
  return avisos;
}

export function criarServicoDeColeta({
  banco, env = process.env, fuso, fontes = FONTES, publicar = () => {}, registrar = console,
}) {
  let emAndamento = null;
  const ultimo = { em: null, resultados: [], avisos: [] };

  async function estaFresca(canal, periodo, minutos) {
    return Boolean(
      await banco.um(
        `SELECT 1 AS ok FROM core_metrica
          WHERE canal = ? AND periodo = ? AND atualizado_em >= ? AND origem <> 'manual'`,
        [canal, periodo, corteEmMinutos(minutos)],
      ),
    );
  }

  async function existeManual(canal, periodo) {
    return Boolean(
      await banco.um("SELECT 1 AS ok FROM core_metrica WHERE canal = ? AND periodo = ? AND origem = 'manual'", [canal, periodo]),
    );
  }

  /** Grava (ou atualiza) o mes corrente do canal. false = havia lancamento manual no meio do caminho. */
  async function gravar(chave, periodo, dados) {
    // O que a API mandou nunca chega cru no banco: numero invalido vira zero em
    // vez de estourar a restricao NOT NULL (e derrubar a coleta das outras).
    const inteiro = (n) => Math.max(0, Math.trunc(Number(n) || 0));
    const dinheiro = (n) => {
      const x = Number(n);
      return Number.isFinite(x) && x > 0 ? Number(x.toFixed(2)) : 0;
    };
    const r = await banco.executar(
      `INSERT INTO core_metrica
         (canal, periodo, investimento, alcance, leads, conversas, origem, observacoes, atualizado_em)
       VALUES (?, ?, ?, ?, ?, 0, ?, '', ?)
       ON CONFLICT (canal, periodo) DO UPDATE SET
         investimento = excluded.investimento, alcance = excluded.alcance, leads = excluded.leads,
         origem = excluded.origem, atualizado_em = excluded.atualizado_em
       WHERE core_metrica.origem <> 'manual'`,
      [
        CANAL_DA_INTEGRACAO[chave], periodo,
        dinheiro(dados.investimento),
        inteiro(dados.alcance), inteiro(dados.leads),
        chave, agoraParaBanco(),
      ],
    );
    return r.alterados > 0;
  }

  /**
   * `dia` (AAAA-MM-DD) e o dia de referencia: busca do dia 1 daquele mes ate ele.
   * Sem ele, e hoje. O fechamento das 3h passa ontem — no dia 1, e isso que
   * fecha o mes anterior com o ultimo dia dentro.
   */
  async function executar({ chaves, forcar = false, dia } = {}) {
    const hoje = dataValida(dia) ? dia : hojeNoFuso(fuso);
    const periodo = primeiroDoMes(hoje);
    const escolhidas = [...new Set((chaves ?? Object.keys(CANAL_DA_INTEGRACAO)).filter((c) => c in CANAL_DA_INTEGRACAO))];
    const minutos = forcar ? PISO_SEGUNDOS / 60 : VALIDADE_MINUTOS;

    const resultados = new Map();
    const aBuscar = [];
    for (const chave of escolhidas) {
      const canal = CANAL_DA_INTEGRACAO[chave];
      const base = { chave, nome: NOMES[chave] };
      if (await existeManual(canal, periodo)) resultados.set(chave, { ...base, situacao: "manual" });
      else if (await estaFresca(canal, periodo, minutos)) resultados.set(chave, { ...base, situacao: "fresca" });
      else aBuscar.push(chave);
    }

    if (aBuscar.length) {
      const trazidos = await buscarNasApis({ hoje, chaves: aBuscar, fontes, env });
      for (const r of trazidos) {
        const base = { chave: r.chave, nome: NOMES[r.chave] };
        if (r.situacao === "ok") {
          const gravou = await gravar(r.chave, periodo, r.dados);
          resultados.set(r.chave, { ...base, situacao: gravou ? "gravado" : "manual" });
        } else {
          resultados.set(r.chave, { ...base, situacao: r.situacao, ...(r.erro ? { erro: r.erro } : {}) });
        }
      }
    }

    const lista = escolhidas.map((c) => resultados.get(c)).filter(Boolean);
    for (const r of lista.filter((x) => x.situacao === "falhou")) {
      registrar.warn(`[coleta] ${r.nome} falhou: ${r.erro}`);
    }

    const avisos = avisosDaColeta(lista);
    // Avisa quem esta olhando so quando ha novidade: numero novo, ou um aviso
    // que mudou. Sem isso, um aviso que se repete a cada 5 minutos viraria um
    // empurrao de tela a cada 5 minutos.
    const mudouAviso = JSON.stringify(avisos) !== JSON.stringify(ultimo.avisos);
    const gravou = lista.some((r) => r.situacao === "gravado");

    ultimo.em = instanteParaBanco(new Date());
    ultimo.resultados = lista;
    ultimo.avisos = avisos;
    if (gravou || mudouAviso) publicar("canais", { avisos });
    return lista;
  }

  let diaEmAndamento = null;

  /** Busca e grava. Se ja ha uma coleta em andamento para o mesmo dia, junta-se a ela. */
  function coletar(opcoes = {}) {
    const dia = dataValida(opcoes.dia) ? opcoes.dia : null;
    if (emAndamento && diaEmAndamento === dia) return emAndamento;
    if (emAndamento) {
      // Outro dia: nao pode receber o resultado da coleta de hoje. Espera e roda.
      return emAndamento.catch(() => {}).then(() => coletar(opcoes));
    }
    diaEmAndamento = dia;
    emAndamento = executar(opcoes).finally(() => {
      emAndamento = null;
      diaEmAndamento = null;
    });
    return emAndamento;
  }

  return {
    coletar,
    /** O que aconteceu na ultima coleta (para a tela mostrar avisos a quem abre depois). */
    ultimo: () => ultimo,
  };
}
