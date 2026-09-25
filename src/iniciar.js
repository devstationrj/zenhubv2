// Liga tudo e coloca o servidor no ar. Os testes usam esta mesma funcao (com um
// banco em memoria e porta 0), entao o que sobe la e o que sobe aqui.

import { abrirBanco } from "./banco/index.js";
import { migrar } from "./banco/migracoes.js";
import { limparSessoesExpiradas } from "./dominio/contas.js";
import { iniciarAgendador } from "./integracoes/agendador.js";
import { criarServicoDeColeta } from "./integracoes/servico.js";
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
  const coleta = criarServicoDeColeta({
    banco, env, fuso: config.fuso, registrar, publicar: (assunto, dados) => hub.publicar(assunto, dados),
  });
  const agendador = agendar ? iniciarAgendador({ servico: coleta, hub, fuso: config.fuso, registrar }) : null;

  const app = criarApp({ config, banco, hub, coleta, env, registrar, limiteDeLogin });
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

  return { app, servidor, banco, hub, coleta, encerrar, porta: servidor.address().port };
}
