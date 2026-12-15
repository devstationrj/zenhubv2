// Quem chama a coleta sozinho, sem ninguem pedir.
//
// Antes, a busca so acontecia quando alguem abria a tela de Canais (ou pelo
// cron das 3h). Agora o servidor cuida disso enquanto ha gente olhando: a cada
// minuto ele confere, e se alguem esta com os Canais abertos, pede a coleta —
// que so vai as APIs se o numero ja estiver velho (5 minutos). O numero novo
// chega na tela sozinho, empurrado pelo canal de tempo real.
//
// Ninguem olhando = nenhuma chamada as plataformas (nao queima cota a toa).
// A coleta das 3h da manha continua, para o fechamento do dia existir mesmo
// que ninguem abra o painel.

import { hojeNoFuso, somarDias } from "../dominio/tempo.js";

const HORA_DO_FECHAMENTO = 3;
// O fechamento que falha tenta de novo, sem virar uma rajada: no maximo estas
// vezes por dia, com este intervalo entre uma e outra.
const TENTATIVAS_DO_FECHAMENTO = 4;
const ESPERA_ENTRE_TENTATIVAS_MS = 15 * 60_000;

export function iniciarAgendador({
  servico, hub, fuso, intervaloMs = 60_000, agora = () => new Date(), registrar = console,
}) {
  function horaLocal(data) {
    return Number(new Intl.DateTimeFormat("en-GB", { timeZone: fuso, hour: "2-digit", hour12: false }).format(data)) % 24;
  }

  // "AAAA-MM-DD" do ultimo fechamento feito. Ligar o servidor depois das 3h nao
  // dispara fechamento: reiniciar (ou `npm run dev`) nao pode virar uma rodada
  // de chamadas as plataformas a cada salvamento de arquivo.
  const inicio = agora();
  let fechamentoDe = horaLocal(inicio) >= HORA_DO_FECHAMENTO ? hojeNoFuso(fuso, inicio) : null;

  // Antes o dia era dado por fechado ANTES da coleta: uma plataforma fora do ar
  // as 3h (ou o banco) deixava aquele dia sem numero para sempre. Agora so fecha
  // quando deu certo; o que falhou e tentado de novo, e so ele.
  let tentativa = { dia: null, feitas: 0, proxima: 0, chaves: null };

  /** Devolve true se usou este passo para o fechamento (com ou sem sucesso). */
  async function fechar(hoje, instante) {
    if (tentativa.dia !== hoje) tentativa = { dia: hoje, feitas: 0, proxima: 0, chaves: null };
    if (instante.getTime() < tentativa.proxima) return false;
    tentativa.feitas += 1;
    // Marcado antes de esperar: um passo que chegue durante uma coleta lenta nao abre outra.
    tentativa.proxima = instante.getTime() + ESPERA_ENTRE_TENTATIVAS_MS;
    // O fechamento e do dia que terminou. No dia 1, ontem e o ultimo dia do
    // mes anterior: sem isso, o mes fechava sem o seu ultimo dia.
    const dia = somarDias(hoje, -1);
    let falha = null;
    try {
      const lista = await servico.coletar({ forcar: true, dia, ...(tentativa.chaves ? { chaves: tentativa.chaves } : {}) });
      const falhos = (Array.isArray(lista) ? lista : []).filter((r) => r?.situacao === "falhou");
      if (falhos.length) {
        tentativa.chaves = falhos.map((r) => r.chave);
        falha = `sem ${falhos.map((r) => r.nome ?? r.chave).join(", ")}`;
      }
    } catch (erro) {
      falha = erro.message;
    }
    if (!falha) {
      fechamentoDe = hoje;
    } else if (tentativa.feitas >= TENTATIVAS_DO_FECHAMENTO) {
      fechamentoDe = hoje;
      registrar.error(`[agendador] o fechamento de ${dia} ficou incompleto depois de ${tentativa.feitas} tentativas: ${falha}`);
    } else {
      registrar.warn(`[agendador] o fechamento de ${dia} falhou (tentativa ${tentativa.feitas} de ${TENTATIVAS_DO_FECHAMENTO}): ${falha}`);
    }
    return true;
  }

  async function passo() {
    const agoraAgora = agora();
    try {
      const hoje = hojeNoFuso(fuso, agoraAgora);
      if (horaLocal(agoraAgora) >= HORA_DO_FECHAMENTO && fechamentoDe !== hoje && await fechar(hoje, agoraAgora)) return;
      if (hub.temInteressados("canais")) await servico.coletar();
    } catch (erro) {
      registrar.error(`[agendador] a coleta falhou: ${erro.message}`);
    }
  }

  const timer = setInterval(passo, intervaloMs);
  timer.unref();

  return { passo, parar: () => clearInterval(timer) };
}
