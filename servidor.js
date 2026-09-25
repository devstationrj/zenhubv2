#!/usr/bin/env node
// O painel no ar:  npm start   (desenvolvimento: npm run dev, reinicia a cada mudanca)

import { carregarEnv, montarConfig } from "./src/config.js";
import { iniciar } from "./src/iniciar.js";

carregarEnv();

let config;
try {
  config = montarConfig();
} catch (erro) {
  console.error(`Configuracao invalida: ${erro.message}`);
  process.exit(1);
}

const central = await iniciar({ config });
console.log(`Central de Marketing no ar em http://${config.host}:${central.porta}/  (${config.producao ? "producao" : "desenvolvimento"})`);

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
