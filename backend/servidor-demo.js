import { validarAmbiente } from "./ambiente.js";
// Servidor isolado: não lê .env, não usa credenciais de integrações, não agenda coletas.
import path from "node:path";
import { montarConfig,RAIZ } from "./config.js";
import { iniciar } from "./iniciar.js";
const banco="sqlite:///demo-corporativa.sqlite3";
validarAmbiente(process.env,null,{entrada:"demo"});
if(process.env.RENDER||process.env.NODE_ENV==="production"||
   process.env.DATABASE_URL!==banco||!["true","1"].includes(String(process.env.DEBUG).toLowerCase())||
   !["127.0.0.1","localhost"].includes(process.env.HOST??"127.0.0.1")){
  throw new Error("Use apenas o ambiente local de demonstração corporativa.");
}
const config=montarConfig({DEBUG:"True",DATABASE_URL:banco,HOST:"127.0.0.1",PORT:process.env.PORT||"8000",ALLOWED_HOSTS:"127.0.0.1,localhost",MEDIA_ROOT:path.join(RAIZ,"media-demo-corp")});
const central=await iniciar({config,env:{ZEN_MEET_SFU:process.env.ZEN_MEET_SFU==="1"?"1":"0"},agendar:false});
console.log("Zen Plus — demo corporativa em http://127.0.0.1:"+central.porta);
let encerrando=false;
for(const sinal of ["SIGINT","SIGTERM"])process.on(sinal,async()=>{
  if(encerrando)return;
  encerrando=true;
  await central.encerrar();
  process.exit(0);
});
