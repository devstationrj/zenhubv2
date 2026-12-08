// Presence is scoped to the authenticated session, not the public peer identifier.
export function mesmaSessao(p,req){
 return !!p&&typeof p.sessaoHash==="string"&&p.sessaoHash===req.sessao?.idHash;
}
export async function revalidarPresencas(banco,salas,agora,retirar){
 const snapshot=[];
 for(const r of salas.values())for(const [uid,p] of r.presentes)snapshot.push({r,uid,p});
 const ids=[...new Set(snapshot.map(x=>x.p.sessaoHash).filter(Boolean))],valid=new Map();
 for(let i=0;i<ids.length;i+=100){
  const chunk=ids.slice(i,i+100);
  const rows=await banco.consultar("SELECT s.id_hash,s.usuario_id,u.is_active,u.senha_provisoria FROM sessoes s LEFT JOIN auth_user u ON u.id=s.usuario_id WHERE s.expira_em>? AND s.id_hash IN ("+chunk.map(()=>"?").join(",")+")",[agora,...chunk]);
  for(const row of rows)valid.set(row.id_hash,row);
 }
 for(const {r,uid,p} of snapshot){
  const s=valid.get(p.sessaoHash),active=s&&(s.usuario_id==null||!!s.is_active&&!s.senha_provisoria),matches=active&&(p.externo?s.usuario_id==null:Number(s.usuario_id)===uid);
  if(!matches&&r.presentes.get(uid)===p)retirar(r,uid);
 }
}
export function validarSinal(s){
 if(!s||typeof s!=="object"||Array.isArray(s))return null;
 if(s.tipo==="restart")return {tipo:"restart"};
 if(s.tipo==="offer"||s.tipo==="answer"){
  if(typeof s.sdp!=="string"||!s.sdp.startsWith("v=0")||s.sdp.length>48000)return null;
  return {tipo:s.tipo,sdp:s.sdp};
 }
 if(s.tipo!=="ice")return null;
 const c=s.candidate;
 if(!c||typeof c!=="object"||Array.isArray(c)||typeof c.candidate!=="string"||c.candidate.length>2048)return null;
 if(c.sdpMid!=null&&(typeof c.sdpMid!=="string"||c.sdpMid.length>64))return null;
 if(c.sdpMLineIndex!=null&&(!Number.isInteger(c.sdpMLineIndex)||c.sdpMLineIndex<0||c.sdpMLineIndex>255))return null;
 if(c.usernameFragment!=null&&(typeof c.usernameFragment!=="string"||c.usernameFragment.length>256))return null;
 return {tipo:"ice",candidate:{candidate:c.candidate,sdpMid:c.sdpMid??null,sdpMLineIndex:c.sdpMLineIndex??null,usernameFragment:c.usernameFragment??null}};
}
export function enfileirarSinal(p,alvo,sinal,now=Date.now()){
 if(!p.signalBudget||now-p.signalBudget.start>=10000)p.signalBudget={start:now,count:0};
 if(p.signalBudget.count>=300)return false;
 const entry={de:p.id,instancia:p.instancia,sinal};
 const size=JSON.stringify(entry).length*2;
 const used=alvo.fila.length===0?0:(alvo.filaBytes??alvo.fila.reduce((sum,x)=>sum+JSON.stringify(x).length*2,0));
 if(alvo.fila.length>=128||used+size>524288)return false;
 p.signalBudget.count++;alvo.fila.push(entry);alvo.filaBytes=used+size;return true;
}
export function drenarSinais(p){const out=p.fila.splice(0);p.filaBytes=0;return out;}
export function removerSinaisDe(p,uid){p.fila=p.fila.filter(s=>s.de!==uid);p.filaBytes=p.fila.reduce((n,x)=>n+JSON.stringify(x).length*2,0);}

