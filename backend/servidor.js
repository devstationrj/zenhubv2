#!/usr/bin/env node
// O painel no ar:  npm start   (desenvolvimento: npm run dev, reinicia a cada mudanca)

import { carregarEnv, montarConfig } from "./config.js";
import { iniciar } from "./iniciar.js";
import { abrirBanco } from "./banco/index.js";
import { validarAmbiente, verificarBancoProducao, verificarBancoSemDemo } from "./ambiente.js";
import { verificarMidiaProducao } from "./midia-producao.js";

carregarEnv();

let config;
try {
  config = montarConfig();
  config.ambiente=validarAmbiente(process.env,config);
} catch (erro) {
  console.error(`Configuracao invalida: ${erro.message}`);
  process.exit(1);
}

// Falhar antes da conexão/migração se o disco de produção não está montado.
if(config.ambiente==="prod")await verificarMidiaProducao(config.pastaMidia,{escrita:true});
const banco=abrirBanco(config.bancoUrl,config.raiz);
let central;
try{
  if(config.ambiente==="prod")await verificarBancoProducao(banco);
    else await verificarBancoSemDemo(banco);
  // HML: as rotinas internas rodam (iniciar.js); a coleta das integrações externas só se pedida.
  central=await iniciar({config,banco,agendar:config.ambiente!=="hml"||process.env.ZEN_HML_COLETA==="1"});
}catch(erro){await banco.fechar();throw erro;}
console.log(`Zen Plus no ar em http://${config.host}:${central.porta}/  (${config.ambiente.toUpperCase()})`);

let encerrando = false;
async function desligar(sinal) {
  if (encerrando) return;
  encerrando = true;
  console.log(`\n${sinal}: encerrando...`);
  await central.encerrar();
  process.exit(0);
}
process.on("SIGINT", () => desligar("SIGINT"));
process.on("SIGTERM", () => desligar("SIGTERM"));
