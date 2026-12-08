import {randomUUID} from "node:crypto";
const EVENTS=new Set(["original_upload","original_download","original_version","biblioteca_conceder","biblioteca_revogar","biblioteca_setor","biblioteca_excluir","sessao_revogada","presenca_negada","original_envio_invalido","sala_entrada","sala_saida","sala_encerrada","sala_midia_revogacao_falha","sala_midia_encerramento_falha","sala_rec_inicio","sala_rec_fim","sala_externo_revogado"]);
const TYPES=new Set(["original","quadro","deck","sala"]);
export function criarAuditoriaMeet(banco){
 const last=new Map();let pending=0;
 return async function registrar({ator,evento,tipo,alvo,status}){
  if(!Number.isSafeInteger(ator)||!EVENTS.has(evento)||!TYPES.has(tipo)||!Number.isInteger(status)||status<200||status>599)return false;
  alvo=typeof alvo==="string"&&/^[0-9a-f-]{36}$/.test(alvo)?alvo:null;
  const now=Date.now(),key=ator+":"+evento;
  if(status>=400){if(now-(last.get(key)||0)<5000)return false;last.set(key,now);if(last.size>1024)last.delete(last.keys().next().value);}
  if(pending>=8)return false;pending++;
  try{
   await banco.transacao(async tx=>{
    await tx.executar("INSERT INTO core_meet_seguranca_evento(id,criado,ator,evento,tipo,alvo,status) VALUES (?,?,?,?,?,?,?)",[randomUUID(),now,ator,evento,tipo,alvo,status]);
    await tx.executar("DELETE FROM core_meet_seguranca_evento WHERE criado<?",[now-30*86400000]);
    await tx.executar("DELETE FROM core_meet_seguranca_evento WHERE id IN (SELECT id FROM core_meet_seguranca_evento ORDER BY criado DESC,id DESC LIMIT 1000 OFFSET 2000)");
   });return true;
  }catch{console.warn("[meet-audit] falha ao registrar evento de segurança");return false;}finally{pending--;}
 };
}
export async function listarAuditoriaMeet(banco){return banco.consultar("SELECT criado,ator,evento,tipo,alvo,status FROM core_meet_seguranca_evento WHERE criado>=? ORDER BY criado DESC,id DESC LIMIT 100",[Date.now()-30*86400000]);}
