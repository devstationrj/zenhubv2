// Guardião de disco do ambiente PROD Linux/Render. Não cria MEDIA_ROOT.
import path from "node:path";
import {constants} from "node:fs";
import {readFile,realpath,lstat,statfs,access,mkdtemp,writeFile,rm} from "node:fs/promises";

export async function verificarMidiaProducao(pasta,{escrita=false,lerMontagens=()=>readFile("/proc/self/mountinfo","utf8")}={}){
 try{
  if(!pasta||!path.isAbsolute(pasta)||path.resolve(pasta)===path.parse(pasta).root)throw Error();
  const alvo=path.resolve(pasta);
  if(await realpath(alvo)!==alvo||!(await lstat(alvo)).isDirectory())throw Error();
  const montagens=await lerMontagens();
  const decodificar=s=>s.replace(/\\([0-7]{3})/g,(_,octal)=>String.fromCharCode(parseInt(octal,8)));
  // Exigir o ponto de montagem exato, não apenas um diretório no filesystem raiz.
  const montada=montagens.split("\n").some(l=>{
   const campos=l.split(" ");
   return campos.length>6&&campos.includes("-")&&decodificar(campos[4])===alvo&&campos[5].split(",").includes("rw");
  });
  if(!montada)throw Error();
  await access(alvo,constants.R_OK|constants.W_OK|constants.X_OK);
  const fs=await statfs(alvo,{bigint:true});
  if(fs.bsize<=0n||fs.bavail*fs.bsize<1n)throw Error();
  if(escrita){
   const probe=await mkdtemp(path.join(alvo,".zen-probe-"));
   try{await writeFile(path.join(probe,"probe"),"ok",{flag:"wx",mode:0o600,flush:true});}
   finally{await rm(probe,{recursive:true,force:true});}
  }
 }catch{throw Error("MEDIA_ROOT indisponível: confirme disco persistente montado, gravável e com espaço.");}
}
