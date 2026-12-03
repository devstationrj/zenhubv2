import {carregarEnv,montarConfig,RAIZ} from "../backend/config.js";
import {abrirBanco} from "../backend/banco/index.js";
import {revisarCifrasMeet} from "../backend/web/meet-crypto.js";
carregarEnv();
const apply=process.argv.includes("--aplicar");
if(apply&&!process.argv.includes("--confirmar=BACKUP-VERIFICADO"))throw Error("Pare o serviço e verifique backup antes de confirmar.");
if(!process.env.DATABASE_URL)throw Error("Defina DATABASE_URL explicitamente para o banco autorizado.");
const config=montarConfig(),banco=abrirBanco(config.bancoUrl,RAIZ);
try{console.log(JSON.stringify(await revisarCifrasMeet(banco,config.meetFileKeys,{aplicar:apply})));}finally{await banco.fechar();}
