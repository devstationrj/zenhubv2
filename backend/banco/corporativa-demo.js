import { validarAmbiente } from "../ambiente.js";
// Exclusivo para a demonstração local. Nenhuma credencial de teste no Git.
import { abrirBanco } from "./index.js";
import { migrar } from "./migracoes.js";
import { RAIZ } from "../config.js";

import { popularDemoCorporativa } from "./popular-demo-corporativa.js";
const BANCO="sqlite:///demo-corporativa.sqlite3";
validarAmbiente(process.env,null,{entrada:"demo"});
// Não carregar .env: exige a indicação explícita do ambiente local e do banco
// de demonstração. Nunca abre DATABASE_URL de produção, nem outro SQLite.
if(process.env.NODE_ENV==="production"||process.env.RENDER||!["true","1"].includes(String(process.env.DEBUG).toLowerCase())||
    process.env.DATABASE_URL!==BANCO||!["127.0.0.1","localhost"].includes(process.env.HOST??"127.0.0.1")){
  throw new Error("Comando bloqueado: use DEBUG=True, HOST=127.0.0.1 e DATABASE_URL="+BANCO+" em ambiente local.");
}
const banco=abrirBanco(BANCO,RAIZ);
try{await migrar(banco);await popularDemoCorporativa(banco,{senha:process.env.DEMO_PASSWORD,senhaAdmin:process.env.DEMO_ADMIN_PASSWORD||process.env.DEMO_PASSWORD});}finally{await banco.fechar();}
