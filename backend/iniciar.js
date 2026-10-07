// Liga tudo e coloca o servidor no ar. Os testes usam esta mesma funcao (com um
// banco em memoria e porta 0), entao o que sobe la e o que sobe aqui.

import { abrirBanco } from "./banco/index.js";
import { migrar } from "./banco/migracoes.js";
import { limparSessoesExpiradas } from "./dominio/contas.js";
import { hojeNoFuso } from "./dominio/tempo.js";
import { iniciarAgendador } from "./integracoes/agendador.js";
import { criarPainelDasConversas } from "./integracoes/rd_conversas.js";
import { criarPainelDoMarketing } from "./integracoes/rd_marketing.js";
import { criarFunilDoCrm } from "./integracoes/rd_crm.js";
import { criarServicoDeColeta } from "./integracoes/servico.js";
import { criarPainelDoYoutube } from "./integracoes/youtube_canal.js";
import { Hub } from "./tempo-real/hub.js";
import { criarApp } from "./web/app.js";

/**
 * @param {object} p
 * @param {object} p.config
 * @param {object} [p.banco]    ja aberto (testes); senao abre pela DATABASE_URL
 * @param {object} [p.env]
 * @param {object} [p.registrar]  console-like
 * @param {boolean} [p.agendar]   liga o agendador de coleta (padrao: sim)
 */
export async function iniciar({
  config, banco = null, env = process.env, registrar = console, agendar = true, limiteDeLogin,
}) {
  banco ??= abrirBanco(config.bancoUrl, config.raiz);
  const aplicadas = await migrar(banco);
  if (aplicadas.length) registrar.log(`[banco] migracoes aplicadas: ${aplicadas.join(", ")}`);

  const hub = new Hub();
  // Numero novo das integracoes: quem acompanha os Canais e as Metricas e avisado
  // pelo assunto "canais"; a Visao geral mostra o resumo deles e tambem se atualiza.
  const avisar = (assunto, dados) => {
    hub.publicar(assunto, dados);
    if (assunto === "canais") hub.publicar("visao");
  };
  const coleta = criarServicoDeColeta({
    banco, env, fuso: config.fuso, registrar, publicar: avisar,
  });
  // O funil do RD Station CRM: so contagens, buscadas enquanto alguem olha os Canais.
  const funil = criarFunilDoCrm({
    env, hoje: () => hojeNoFuso(config.fuso), registrar, publicar: (assunto) => avisar(assunto),
  });
  // O retrato do canal do YouTube (aba YouTube das Metricas): mesmas regras do funil.
  const youtube = criarPainelDoYoutube({
    env, hoje: () => hojeNoFuso(config.fuso), registrar, publicar: (assunto) => avisar(assunto),
  });
  // O atendimento do RD Station Conversas, no geral e por setor: mesmas regras.
  const conversas = criarPainelDasConversas({
    env, hoje: () => hojeNoFuso(config.fuso), fuso: config.fuso, registrar, publicar: (assunto) => avisar(assunto),
  });
  // O funil do RD Station Marketing (visitantes, leads, conversoes, e-mails): mesmas regras.
  const marketing = criarPainelDoMarketing({
    env, hoje: () => hojeNoFuso(config.fuso), registrar, publicar: (assunto) => avisar(assunto),
  });
  const agendador = agendar ? iniciarAgendador({ servico: coleta, hub, fuso: config.fuso, registrar }) : null;

  const app = criarApp({ config, banco, hub, coleta, funil, youtube, conversas, marketing, env, registrar, limiteDeLogin });
  const servidor = await new Promise((ok, falhou) => {
    const s = app.listen(config.porta, config.host, () => ok(s));
    s.once("error", falhou);
  });
  // Conexoes de tempo real ficam abertas horas; o padrao do Node fecharia as ociosas.
  servidor.keepAliveTimeout = 65_000;

  // Sessao vencida so ocupa espaco: limpa de hora em hora.
  const faxina = setInterval(() => {
    limparSessoesExpiradas(banco).catch((erro) => registrar.error(`[sessoes] limpeza falhou: ${erro.message}`));
  }, 3_600_000);
  faxina.unref();

  async function encerrar() {
    clearInterval(faxina);
    agendador?.parar();
    hub.encerrar();
    await new Promise((ok) => {
      servidor.close(() => ok());
      servidor.closeAllConnections?.();
    });
    await banco.fechar();
  }

  return { app, servidor, banco, hub, coleta, funil, youtube, conversas, marketing, encerrar, porta: servidor.address().port };
}
