import { validarAmbiente } from "../ambiente.js";
// Reorganiza apenas os dados marcados da demonstração, sem recriar senhas.
import { RAIZ } from "../config.js";
import { abrirBanco } from "./index.js";
import { organizarDemo } from "./hierarquia-demo.js";
const url="sqlite:///demo-corporativa.sqlite3";
validarAmbiente(process.env,null,{entrada:"demo"});
if(process.env.RENDER||process.env.NODE_ENV==="production"||process.env.DATABASE_URL!==url||
 !["true","1"].includes(String(process.env.DEBUG).toLowerCase())||
 !["127.0.0.1","localhost"].includes(process.env.HOST??"127.0.0.1")){
  throw new Error("Use apenas DEBUG=True, HOST=127.0.0.1 e DATABASE_URL="+url+".");
}
const banco=abrirBanco(url,RAIZ);
try{
  await banco.transacao(organizarDemo);
  console.log("Organograma de demonstração atualizado. Contas, senhas, chamados e demandas preservados.");
}finally{await banco.fechar();}
