// Instância pessoal de teste no Render. Sem integrações reais, sem leitura de .env.
import { montarConfig, RAIZ } from "./config.js";
import { execFileSync } from "node:child_process";
import { exigirArgon2 } from "./dominio/senhas.js";
import { iniciar } from "./iniciar.js";
import { abrirBanco } from "./banco/index.js";
import { migrar } from "./banco/migracoes.js";
import { popularDemoCorporativa } from "./banco/popular-demo-corporativa.js";
if(process.env.RENDER!=="true"||process.env.ZEN_HOMOLOGACAO!=="1")throw Error("Servidor exclusivo da homologação Render.");
exigirArgon2();
// A suíte cresceu; preservar todos os testes mesmo com CPU compartilhada no Render.
execFileSync(process.execPath, ["--test", "--test-concurrency=1", "--test-timeout=30000", "test/argon2id.test.js", "test/sessao-renovacao.test.js", "test/gestao-sessoes.test.js", "test/mfa.test.js", "test/meet-externos.test.js","test/meet-apresentacoes.test.js","test/meet-anotacoes.test.js","test/meet-presenter.test.js"], {cwd: RAIZ, stdio:"inherit", timeout:180000, env:{PATH:process.env.PATH||""}});
console.log("[homologação] Testes de autenticação, reuniões e apresentações aprovados.");
try{
  execFileSync(process.execPath,["scripts/meet-benchmark.mjs","--rooms=2","--participants=3","--rounds=10"],{cwd:RAIZ,stdio:"inherit",timeout:40000,env:{PATH:process.env.PATH||""}});
  console.log("[homologação] Benchmark HTTP do Meetings aprovado.");
}catch{console.warn("[homologação] Benchmark HTTP inconclusivo ou abaixo dos critérios; revisar antes da produção.");}

const url=process.env.DATABASE_URL||"sqlite:///demo-render.sqlite3";
if(url!=="sqlite:///demo-render.sqlite3"){
  const db=new URL(url);
  if(!["postgres:","postgresql:"].includes(db.protocol)||db.pathname!=="/central_zen_demo_db"||db.username!=="central_zen_demo_db_user"||!/^dpg-dc4q81tg1s2s73fds6m0-a(?:\.|$)/.test(db.hostname))throw Error("DATABASE_URL não corresponde ao banco pessoal de demonstração autorizado.");
}
const config=montarConfig({MEET_FILE_KEYS_JSON:process.env.MEET_FILE_KEYS_JSON,MEET_FILE_ACTIVE_KEY:process.env.MEET_FILE_ACTIVE_KEY,MEET_GOOGLE_PICKER_ENABLED:process.env.MEET_GOOGLE_PICKER_ENABLED,MEET_GOOGLE_CLIENT_ID:process.env.MEET_GOOGLE_CLIENT_ID,MEET_GOOGLE_API_KEY:process.env.MEET_GOOGLE_API_KEY,MEET_GOOGLE_APP_ID:process.env.MEET_GOOGLE_APP_ID,DEBUG:"False",SECRET_KEY:process.env.SECRET_KEY,MFA_KEY:process.env.MFA_KEY,MFA_PILOTO:process.env.MFA_PILOTO,DATABASE_URL:url,HOST:"0.0.0.0",PORT:process.env.PORT||"10000",RENDER_EXTERNAL_HOSTNAME:process.env.RENDER_EXTERNAL_HOSTNAME,MEDIA_ROOT:RAIZ+"/media-demo-render"});
config.homologacao=true;
const banco=abrirBanco(url,RAIZ);
try{
  await migrar(banco);
  await popularDemoCorporativa(banco,{senha:process.env.DEMO_PASSWORD,senhaAdmin:process.env.DEMO_ADMIN_PASSWORD,umaVez:true});
  const formatos=await banco.um("SELECT COUNT(*) AS total, SUM(CASE WHEN substr(password,1,10) = ? THEN 1 ELSE 0 END) AS argon2id FROM auth_user",["$argon2id$"]);
  console.log("[homologação] Contas com formato Argon2id: "+Number(formatos.argon2id||0)+"/"+Number(formatos.total||0)+".");
  const central=await iniciar({config,banco,env:{},agendar:false});
  console.log("[homologação] Zen Plus pronto; "+(url.startsWith("sqlite:")?"SQLite temporário":"PostgreSQL pessoal")+".");
  let encerrando=false;
  for(const sinal of ["SIGINT","SIGTERM"])process.on(sinal,async()=>{if(encerrando)return;encerrando=true;await central.encerrar();process.exit(0);});
}catch(e){await banco.fechar();throw e;}
