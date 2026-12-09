import { alcanceDaAgenda,filtroDaAgenda } from "./agenda.js";
import { hojeNoFuso,somarDias } from "./tempo.js";
import { TIPOS_AGENDA,rotuloDe } from "./modelos.js";

// Visibilidade coletiva não equivale a autorização para adicionar ao calendário particular.
function alcance(usuario){return {...alcanceDaAgenda(usuario),todasAsEquipes:false};}
export async function convitesDaAgenda(banco,usuario,fuso){
 const uid=usuario.id,ac=alcance(usuario),f=filtroDaAgenda(ac),hoje=hojeNoFuso(fuso),fim=somarDias(hoje,365);
 const itens=await banco.consultar("SELECT i.id,i.titulo,i.data,i.hora,i.tipo,r.nome AS organizador,COALESCE(cf.estado,'pendente') AS estado FROM core_itemagenda i LEFT JOIN core_responsavel r ON r.id=i.responsavel_id LEFT JOIN core_agenda_confirmacao cf ON cf.item_id=i.id AND cf.usuario_id=? WHERE ("+f.sql+") AND (i.responsavel_id IS NULL OR i.responsavel_id<>?) AND i.visibilidade<>'pessoal' AND i.data>=? AND i.data<=? ORDER BY CASE WHEN cf.estado IS NULL THEN 0 ELSE 1 END,i.data,i.hora,i.id LIMIT 100",[uid,...f.parametros,ac.pessoa,hoje,fim]);
 const reunioes=await banco.consultar("SELECT a.id,a.titulo,a.inicio,a.fim,r.nome AS organizador,COALESCE(cf.estado,'pendente') AS estado FROM core_meet_agenda a JOIN core_meet_convite c ON c.reuniao_id=a.id AND c.usuario_id=? LEFT JOIN core_responsavel r ON r.usuario_id=a.host_id LEFT JOIN core_meet_confirmacao cf ON cf.reuniao_id=a.id AND cf.usuario_id=? WHERE a.host_id<>? AND a.encerrada=0 AND a.fim>? AND a.inicio<=? ORDER BY CASE WHEN cf.estado IS NULL THEN 0 ELSE 1 END,a.inicio LIMIT 100",[uid,uid,uid,Date.now(),Date.now()+365*86400000]);
 const dataLocal=ms=>new Date(Number(ms)-10800000).toISOString();
 return [...itens.map(i=>({...i,origem:"item",data:String(i.data).slice(0,10),hora:String(i.hora||"").slice(0,5),tipo_rotulo:rotuloDe(TIPOS_AGENDA,i.tipo)})),...reunioes.map(i=>({...i,origem:"reuniao",data:dataLocal(i.inicio).slice(0,10),hora:dataLocal(i.inicio).slice(11,16),tipo_rotulo:"Reunião"}))].sort((a,b)=>Number(a.estado!=="pendente")-Number(b.estado!=="pendente")||a.data.localeCompare(b.data)||a.hora.localeCompare(b.hora));
}
export async function responderConvite(banco,usuario,fuso,origem,id,estado){
 if(!["aceito","recusado"].includes(estado))return false;
 const uid=usuario.id,ac=alcance(usuario),f=filtroDaAgenda(ac);
 return banco.transacao(async tx=>{
  if(origem==="item"){
   if(!/^\d{1,10}$/.test(String(id)))return false;
   const item=await tx.um("SELECT i.id FROM core_itemagenda i WHERE i.id=? AND ("+f.sql+") AND (i.responsavel_id IS NULL OR i.responsavel_id<>?) AND i.visibilidade<>'pessoal' AND i.data>=?",[Number(id),...f.parametros,ac.pessoa,hojeNoFuso(fuso)]);
   if(!item)return false;
   await tx.executar("INSERT INTO core_agenda_confirmacao(item_id,usuario_id,estado,respondido) VALUES (?,?,?,?) ON CONFLICT(item_id,usuario_id) DO UPDATE SET estado=excluded.estado,respondido=excluded.respondido",[Number(id),uid,estado,Date.now()]);
   return true;
  }
  if(origem==="reuniao"){
   if(!/^[0-9a-f-]{36}$/.test(String(id)))return false;
   const item=await tx.um("SELECT a.id FROM core_meet_agenda a JOIN core_meet_convite c ON c.reuniao_id=a.id AND c.usuario_id=? WHERE a.id=? AND a.host_id<>? AND a.encerrada=0 AND a.fim>?",[uid,id,uid,Date.now()]);
   if(!item)return false;
   await tx.executar("INSERT INTO core_meet_confirmacao(reuniao_id,usuario_id,estado,respondido) VALUES (?,?,?,?) ON CONFLICT(reuniao_id,usuario_id) DO UPDATE SET estado=excluded.estado,respondido=excluded.respondido",[id,uid,estado,Date.now()]);
   return true;
  }
  return false;
 });
}
