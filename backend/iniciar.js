// Liga tudo e coloca o servidor no ar. Os testes usam esta mesma funcao (com um
// banco em memoria e porta 0), entao o que sobe la e o que sobe aqui.

import { abrirBanco } from "./banco/index.js";
import { migrar } from "./banco/migracoes.js";
import { limparCredenciaisExpiradas } from "./dominio/retencao.js";
import { criarMonitoramentoOperacional } from "./dominio/monitoramento-operacional.js";
import { definirPush } from "./dominio/push.js";
import { iniciarLembretes } from "./dominio/agenda-lembretes.js";
import { hojeNoFuso } from "./dominio/tempo.js";
import { criarGoogleAgenda } from "./integracoes/google-agenda.js";
import { iniciarAgendador } from "./integracoes/agendador.js";
import { iniciarRecorrencias } from "./dominio/recorrencias.js";
import { iniciarLembretesCorporativos } from "./dominio/lembretes-corporativos.js";
import { iniciarEscalonamentoTI } from "./dominio/escalonamento-ti.js";
import { criarPainelDasConversas } from "./integracoes/rd_conversas.js";
import { criarPainelDoMarketing } from "./integracoes/rd_marketing.js";
import { criarFunilDoCrm } from "./integracoes/rd_crm.js";
import { criarPush } from "./integracoes/push.js";
import { criarServicoDeColeta } from "./integracoes/servico.js";
import { criarPainelDoYoutube } from "./integracoes/youtube_canal.js";
import { Hub } from "./web/hub.js";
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
  // Os avisos no celular (Web Push): o sino e o chat o usam pelo dominio/push.js.
  const push = criarPush({ env, banco, registrar });
  definirPush(push);
  if (!push.ativo) registrar.log("[push] sem VAPID_PUBLIC_KEY/VAPID_PRIVATE_KEY: avisos no celular desligados (gere com: node backend/cli.js gerar-chaves-push)");

  // As rotinas internas: na produção, na demonstração antiga e na homologação (ZEN_AMBIENTE=hml).
  const rotinas=agendar||config.homologacao===true||config.ambiente==="hml";
  const operacional=criarMonitoramentoOperacional({ativo:rotinas});
  const recorrencias=iniciarRecorrencias({banco,fuso:config.fuso,registrar,ativo:rotinas,monitorar:fn=>operacional.executar("recorrencias",fn)});
  const lembretesCorp=iniciarLembretesCorporativos({banco,hub,fuso:config.fuso,registrar,ativo:rotinas,monitorar:fn=>operacional.executar("lembretes_corp",fn)});
  const escalonamentoTI=iniciarEscalonamentoTI({banco,hub,registrar,ativo:rotinas,monitorar:fn=>operacional.executar("escalonamento_ti",fn)});
  const lembretes=iniciarLembretes({banco,hub,fuso:config.fuso,registrar,ativo:rotinas,monitorar:fn=>operacional.executar("lembretes_agenda",fn)});
  const googleAgenda = criarGoogleAgenda({banco,config:config.googleAgenda,fuso:config.fuso,agendar:config.googleAgenda?.agendar!==false,registrar});
  hub.observarPublicacoes(assunto=>{if(assunto==="agenda")googleAgenda.avisarAlteracao();});
  const app = criarApp({ config, banco, hub, googleAgenda, coleta, funil, youtube, conversas, marketing, push, env, registrar, limiteDeLogin, operacional });
  const servidor = await new Promise((ok, falhou) => {
    const s = app.listen(config.porta, config.host, () => ok(s));
    s.once("error", falhou);
  });
  // Conexoes de tempo real ficam abertas horas; o padrao do Node fecharia as ociosas.
  servidor.keepAliveTimeout = 65_000;

  // Credenciais vencidas são descartadas sem tocar em registros de negócio.
  let limpezaEmCurso=null;
  const faxina = setInterval(() => {
    if(limpezaEmCurso)return;
    limpezaEmCurso=operacional.executar("retencao",()=>limparCredenciaisExpiradas(banco)).catch(()=>registrar.error("[retencao] falha_limpeza_credenciais")).finally(()=>{limpezaEmCurso=null;});
  }, 3_600_000);
  faxina.unref();

  async function encerrar() {
    clearInterval(faxina);
    await limpezaEmCurso;
    agendador?.parar();
    hub.encerrar();
    await new Promise((ok) => {
      servidor.close(() => ok());
      servidor.closeAllConnections?.();
    });
    await recorrencias.parar();
    await lembretesCorp.parar();
    await escalonamentoTI.parar();
    await lembretes.parar();
    await googleAgenda.parar();
    await banco.fechar();
  }

  return { app, servidor, banco, hub, googleAgenda, coleta, funil, youtube, conversas, marketing, push, encerrar, porta: servidor.address().port };
}
