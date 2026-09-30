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

  async function passo() {
    const agoraAgora = agora();
    try {
      const hoje = hojeNoFuso(fuso, agoraAgora);
      if (horaLocal(agoraAgora) >= HORA_DO_FECHAMENTO && fechamentoDe !== hoje) {
        fechamentoDe = hoje;
        // O fechamento e do dia que terminou. No dia 1, ontem e o ultimo dia do
        // mes anterior: sem isso, o mes fechava sem o seu ultimo dia.
        await servico.coletar({ forcar: true, dia: somarDias(hoje, -1) });
        return;
      }
      if (hub.temInteressados("canais")) await servico.coletar();
    } catch (erro) {
      registrar.error(`[agendador] a coleta falhou: ${erro.message}`);
    }
  }

  const timer = setInterval(passo, intervaloMs);
  timer.unref();

  return { passo, parar: () => clearInterval(timer) };
}
