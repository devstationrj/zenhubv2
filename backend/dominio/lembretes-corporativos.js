// Lembretes internos: somente a conta atualmente responsável e autorizada.
// Não altera status, prioridade, prazo, responsável nem aciona push externo.
import {hojeNoFuso,somarDias,dataValida,agoraParaBanco} from "./tempo.js";
import {assuntoDe} from "./notificacoes.js";
const etapa=(prazo,hoje)=>prazo<hoje?"vencido":prazo===hoje?"hoje":"proximo";
const textos={proximo:"Prazo próximo de uma demanda interna atribuída a você.",hoje:"Uma demanda interna atribuída a você vence hoje.",vencido:"Uma demanda interna atribuída a você está com prazo vencido."};
const elegivel="d.estado NOT IN ('concluida','cancelada') AND d.prazo>=? AND d.prazo<=? AND u.is_active=1 AND u.senha_provisoria=0 AND (p.setor=d.destino OR p.setor='ti' OR p.papel IN ('diretoria','desenvolvimento')) AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id) AND NOT EXISTS (SELECT 1 FROM core_corp_aprovacao ap WHERE ap.demanda_id=d.id AND ap.estado IN ('pendente','recusada'))";
const base=" FROM core_corp_demanda d JOIN auth_user u ON u.id=d.responsavel_id JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE ";
export async function processarLembretesCorporativos({banco,hub,fuso,agora=Date.now()}){
 const hoje=hojeNoFuso(fuso,new Date(agora)),janela=[somarDias(hoje,-7),somarDias(hoje,3)];
 const candidatas=await banco.consultar("SELECT d.id"+base+elegivel+
  " AND NOT EXISTS (SELECT 1 FROM core_corp_lembrete l WHERE l.demanda_id=d.id AND l.usuario_id=d.responsavel_id AND l.prazo=d.prazo AND l.etapa=CASE WHEN d.prazo<? THEN 'vencido' WHEN d.prazo=? THEN 'hoje' ELSE 'proximo' END) ORDER BY d.prazo,d.id LIMIT 100",[...janela,hoje,hoje]);
 let enviados=0;
 for(const c of candidatas){
  const uid=await banco.transacao(async tx=>{
   const lock=await tx.executar("UPDATE core_corp_demanda SET id=id WHERE id=?",[c.id]);
   if(!lock.alterados)return null;
   const d=await tx.um("SELECT d.id,d.prazo,d.responsavel_id"+base+elegivel+" AND d.id=?",[...janela,c.id]);
   if(!d||!dataValida(d.prazo))return null;
   const usuario=Number(d.responsavel_id),tipo=etapa(d.prazo,hoje);
   const marca=await tx.executar("INSERT INTO core_corp_lembrete(demanda_id,usuario_id,prazo,etapa,criado) VALUES (?,?,?,?,?) ON CONFLICT(demanda_id,usuario_id,prazo,etapa) DO NOTHING",[d.id,usuario,d.prazo,tipo,agora]);
   if(!marca.alterados)return null;
   const id=await tx.inserir("core_notificacao",{usuario_id:usuario,tipo:"corp_prazo",texto:textos[tipo],link:"/trabalho/"+d.id+"/",lida:0,criado_em:agoraParaBanco()});
   await tx.executar("UPDATE core_corp_lembrete SET notificacao_id=? WHERE demanda_id=? AND usuario_id=? AND prazo=? AND etapa=?",[id,d.id,usuario,d.prazo,tipo]);
   return usuario;
  });
  if(uid){enviados++;hub?.publicar(assuntoDe(uid));}
 }
 return enviados;
}
export function iniciarLembretesCorporativos({banco,hub,fuso,registrar=console,ativo=true,monitorar=fn=>fn()}){
 let pendente=null,timer=null,parado=false;
 const executar=()=>{if(parado||pendente)return;pendente=monitorar(()=>processarLembretesCorporativos({banco,hub,fuso})).catch(()=>registrar.warn?.("[corp-lembretes] falha de processamento")).finally(()=>{pendente=null;});};
 if(ativo){timer=setInterval(executar,60000);timer.unref?.();executar();}
 return {async parar(){parado=true;if(timer)clearInterval(timer);if(pendente)await pendente;}};
}
