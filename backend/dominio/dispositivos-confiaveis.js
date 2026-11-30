// A confiança só identifica um navegador após autenticação plena. NÃO autoriza login.
import { randomBytes,createHash,createHmac } from "node:crypto";
import { provaSenha } from "./mfa.js";
const DIAS=30*86400000, MAX=10;
const hash=t=>typeof t==="string"&&/^[A-Za-z0-9_-]{43}$/.test(t)?createHash("sha256").update(t).digest("hex"):null;
const ref=(config,id)=>createHmac("sha256",config.segredo).update("dispositivo:v1:"+id).digest("base64url");
export async function reconhecerDispositivo(tx,config,conta,token,optar,descricao,agora){
  if(!config.mfaKey||!conta?.mfa_secret)return {reconhecido:false};
  const prova=provaSenha(conta,config.mfaKey),id=hash(token);
  if(id){
    const row=await tx.um("SELECT id_hash FROM core_dispositivo_confiavel WHERE id_hash=? AND usuario_id=? AND prova=? AND expira>?",[id,conta.id,prova,agora]);
    if(row){await tx.executar("UPDATE core_dispositivo_confiavel SET ultimo=? WHERE id_hash=? AND usuario_id=?",[agora,id,conta.id]);return {reconhecido:true};}
  }
  if(!optar)return {reconhecido:false};
  await tx.executar("DELETE FROM core_dispositivo_confiavel WHERE usuario_id=? AND (expira<=? OR prova<>?)",[conta.id,agora,prova]);
  const rows=await tx.consultar("SELECT id_hash FROM core_dispositivo_confiavel WHERE usuario_id=? ORDER BY ultimo DESC,id_hash",[conta.id]);
  for(const r of rows.slice(MAX-1))await tx.executar("DELETE FROM core_dispositivo_confiavel WHERE usuario_id=? AND id_hash=?",[conta.id,r.id_hash]);
  const novo=randomBytes(32).toString("base64url");
  await tx.inserir("core_dispositivo_confiavel",{id_hash:hash(novo),usuario_id:conta.id,dispositivo:String(descricao||"Não identificado").slice(0,100),criado:agora,ultimo:agora,expira:agora+DIAS,prova},{retorno:null});
  return {reconhecido:true,novo};
}
export async function listarDispositivos(banco,config,id,token,agora=Date.now()){
  if(!config.mfaKey)return [];
  const c=await banco.um("SELECT * FROM auth_user WHERE id=?",[id]);
  if(!c?.mfa_secret)return [];
  const rows=await banco.consultar("SELECT id_hash,dispositivo,criado,ultimo,expira FROM core_dispositivo_confiavel WHERE usuario_id=? AND prova=? AND expira>? ORDER BY ultimo DESC",[id,provaSenha(c,config.mfaKey),agora]);
  const data=v=>new Intl.DateTimeFormat("pt-BR",{dateStyle:"short",timeStyle:"short",timeZone:"America/Sao_Paulo"}).format(new Date(Number(v)));
  return rows.map(r=>({ref:ref(config,r.id_hash),atual:r.id_hash===hash(token),dispositivo:r.dispositivo,criado:data(r.criado),ultimo:data(r.ultimo),expira:data(r.expira)}));
}
export async function revogarDispositivo(banco,config,id,alvo){
  if(alvo==="todos"){await banco.executar("DELETE FROM core_dispositivo_confiavel WHERE usuario_id=?",[id]);return true;}
  if(typeof alvo!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(alvo))return false;
  const rows=await banco.consultar("SELECT id_hash FROM core_dispositivo_confiavel WHERE usuario_id=?",[id]);
  const row=rows.find(r=>ref(config,r.id_hash)===alvo);
  if(!row)return false;
  return Number((await banco.executar("DELETE FROM core_dispositivo_confiavel WHERE usuario_id=? AND id_hash=?",[id,row.id_hash])).alterados)>0;
}
