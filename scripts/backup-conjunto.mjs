// Manifesto autenticado de dois envelopes já cifrados. Não captura/restaura banco.
import {createHash,createHmac,timingSafeEqual,randomUUID} from "node:crypto";
import {constants} from "node:fs";
import {open,lstat,realpath,link,unlink,readFile} from "node:fs/promises";
import path from "node:path";
import {fileURLToPath} from "node:url";
const nomes=["db","media"];
function chave(env){
 const raw=env.ZEN_BACKUP_KEY||"",key=Buffer.from(raw,"base64url");
 if(!/^[A-Za-z0-9_-]{43}$/.test(raw)||key.length!==32||key.toString("base64url")!==raw||new Set(key).size<8||[env.SECRET_KEY,env.MFA_KEY].includes(raw))throw Error("Configure chave independente de backup.");
 return key;
}
function assinatura(key,payload){
 return createHmac("sha256",key).update("ZENHUB-CONJUNTO-V1\0").update(JSON.stringify(payload)).digest("hex");
}
async function raizReal(pasta){
 const raiz=path.resolve(pasta);
 if(await realpath(raiz)!==raiz||!(await lstat(raiz)).isDirectory())throw Error("Diretório de conjunto inválido.");
 return raiz;
}
async function resumo(raiz,nome){
 const dir=path.join(raiz,nome),arquivo=path.join(dir,"arquivo.zenbackup");
 if(await realpath(dir)!==dir||!(await lstat(dir)).isDirectory()||!(await lstat(arquivo)).isFile())throw Error("Envelope ausente ou inválido.");
 const f=await open(arquivo,constants.O_RDONLY|(constants.O_NOFOLLOW||0));
 try{
  const antes=await f.stat();
  if(!antes.isFile()||antes.size<=36||!Number.isSafeInteger(antes.size))throw Error("Envelope inválido.");
  const magic=Buffer.alloc(8);
  if((await f.read(magic,0,8,0)).bytesRead!==8||magic.toString()!=="ZENFILE1")throw Error("Formato de envelope inválido.");
  const hash=createHash("sha256");
  for await(const chunk of f.createReadStream({start:0,autoClose:false}))hash.update(chunk);
  const depois=await f.stat(),atual=await lstat(arquivo);
  if(!atual.isFile()||[depois,atual].some(s=>s.dev!==antes.dev||s.ino!==antes.ino||s.size!==antes.size||s.mtimeMs!==antes.mtimeMs||s.ctimeMs!==antes.ctimeMs))throw Error("Envelope mudou durante leitura.");
  return {tipo:nome,bytes:antes.size,sha256:hash.digest("hex")};
 }finally{await f.close();}
}
function validarPayload(p){
 if(!p||p.formato!=="ZENHUB-CONJUNTO-1"||!["hml","prod"].includes(p.ambiente)||!/^([a-f0-9]{40})$/.test(p.commit||"")||! /^[a-f0-9-]{36}$/.test(p.id||"")||! /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(p.criado_em||"")||!Number.isFinite(Date.parse(p.criado_em))||p.captura!=="coordenada-confirmada-pelo-operador"||!Array.isArray(p.arquivos)||p.arquivos.length!==2||!p.arquivos.every((f,i)=>f?.tipo===nomes[i]&&Number.isSafeInteger(f.bytes)&&f.bytes>36&&/^[a-f0-9]{64}$/.test(f.sha256)))throw Error("Metadados de conjunto inválidos.");
}
export async function criarManifesto({pasta,ambiente,commit,confirmacao,env=process.env}){
 if(confirmacao!=="--captura-coordenada")throw Error("Confirme que banco e mídia foram capturados na mesma janela sem escritas.");
 const key=chave(env);
 try{
  const raiz=await raizReal(pasta),dest=path.join(raiz,"manifesto.json");
  const payload={formato:"ZENHUB-CONJUNTO-1",id:randomUUID(),ambiente,commit,criado_em:new Date().toISOString(),captura:"coordenada-confirmada-pelo-operador",arquivos:await Promise.all(nomes.map(n=>resumo(raiz,n)))};
  validarPayload(payload);
  const temp=path.join(raiz,".manifesto-"+randomUUID()),f=await open(temp,"wx",0o600);
  try{
   try{await f.writeFile(JSON.stringify({payload,hmac:assinatura(key,payload)})+"\n");await f.sync();}finally{await f.close();}
   await link(temp,dest); // publicação exclusiva, sem sobrescrever manifesto anterior
  }finally{await unlink(temp);}
  return payload;
 }finally{key.fill(0);}
}
export async function verificarManifesto({pasta,ambiente,commit,env=process.env}){
 const key=chave(env);
 try{
  const raiz=await raizReal(pasta),arquivo=path.join(raiz,"manifesto.json"),st=await lstat(arquivo);
  if(!st.isFile()||st.size>16384||st.size<1)throw Error("Manifesto inválido.");
  const doc=JSON.parse(await readFile(arquivo,"utf8"));
  validarPayload(doc.payload);
  if(!/^[a-f0-9]{64}$/.test(doc.hmac||"")||!timingSafeEqual(Buffer.from(doc.hmac,"hex"),Buffer.from(assinatura(key,doc.payload),"hex")))throw Error("Autenticação do manifesto falhou.");
  if(doc.payload.ambiente!==ambiente||doc.payload.commit!==commit)throw Error("Ambiente ou commit do conjunto não corresponde ao esperado.");
  const atuais=await Promise.all(nomes.map(n=>resumo(raiz,n)));
  for(const [i,f] of atuais.entries())if(f.bytes!==doc.payload.arquivos[i].bytes||f.sha256!==doc.payload.arquivos[i].sha256)throw Error("Integridade dos envelopes falhou.");
  return doc.payload;
 }finally{key.fill(0);}
}
async function principal(){
 const [modo,pasta,ambiente,commit,confirmacao,...extras]=process.argv.slice(2);
 if(!pasta||!["hml","prod"].includes(ambiente)||! /^[a-f0-9]{40}$/.test(commit||"")||extras.length||!["criar","verificar"].includes(modo)||(modo==="verificar"&&confirmacao))throw Error("Uso: criar|verificar pasta hml|prod SHA-completo [--captura-coordenada]");
 const op={pasta,ambiente,commit,confirmacao};
 const result=modo==="criar"?await criarManifesto(op):await verificarManifesto(op);
 console.log(JSON.stringify({ok:true,modo,ambiente:result.ambiente,commit:result.commit,id:result.id}));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 principal().catch(()=>{console.error("Conjunto de backup recusado. Confira chave, manifesto, arquivos, ambiente e commit.");process.exitCode=1;});
}
