// Instância pessoal de teste no Render. Sem integrações reais, sem leitura de .env.
import { montarConfig, RAIZ } from "./config.js";
import { exigirArgon2 } from "./dominio/senhas.js";
import { iniciar } from "./iniciar.js";
import { abrirBanco } from "./banco/index.js";
import { migrar } from "./banco/migracoes.js";
import { popularDemoCorporativa } from "./banco/popular-demo-corporativa.js";
if(process.env.RENDER!=="true"||process.env.ZEN_HOMOLOGACAO!=="1")throw Error("Servidor exclusivo da homologação Render.");
exigirArgon2();
const url=process.env.DATABASE_URL||"sqlite:///demo-render.sqlite3";
if(url!=="sqlite:///demo-render.sqlite3"){
  const db=new URL(url);
  if(!["postgres:","postgresql:"].includes(db.protocol)||db.pathname!=="/central_zen_demo_db"||db.username!=="central_zen_demo_db_user"||!/^dpg-dc4q81tg1s2s73fds6m0-a(?:\.|$)/.test(db.hostname))throw Error("DATABASE_URL não corresponde ao banco pessoal de demonstração autorizado.");
}
const config=montarConfig({DEBUG:"False",SECRET_KEY:process.env.SECRET_KEY,DATABASE_URL:url,HOST:"0.0.0.0",PORT:process.env.PORT||"10000",RENDER_EXTERNAL_HOSTNAME:process.env.RENDER_EXTERNAL_HOSTNAME,MEDIA_ROOT:RAIZ+"/media-demo-render"});
config.homologacao=true;
const banco=abrirBanco(url,RAIZ);
try{
  await migrar(banco);
  await popularDemoCorporativa(banco,{senha:process.env.DEMO_PASSWORD,senhaAdmin:process.env.DEMO_ADMIN_PASSWORD,umaVez:true});
  const central=await iniciar({config,banco,env:{},agendar:false});
  console.log("[homologação] Zen Plus pronto; "+(url.startsWith("sqlite:")?"SQLite temporário":"PostgreSQL pessoal")+".");
  let encerrando=false;
  for(const sinal of ["SIGINT","SIGTERM"])process.on(sinal,async()=>{if(encerrando)return;encerrando=true;await central.encerrar();process.exit(0);});
}catch(e){await banco.fechar();throw e;}
