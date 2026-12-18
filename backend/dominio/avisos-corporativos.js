// Avisos internos, escritos na mesma transação do evento. Sem texto sensível ou push.
import {ativo,opera,ve,podeAprovar} from "./corporativo.js";
import {agoraParaBanco} from "./tempo.js";
const sql="SELECT d.*,a.estado AS aprovacao_estado,a.etapa AS aprovacao_etapa,a.origem_decisor_id FROM core_corp_demanda d LEFT JOIN core_corp_aprovacao a ON a.demanda_id=d.id WHERE d.id=?";
const contaSql="SELECT u.id,p.setor,p.papel FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.is_active=1 AND u.senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id)";
const mesmo=(a,b)=>a!=null&&b!=null&&Number(a)===Number(b);
const liberada=d=>ativo(d)&&!["pendente","recusada"].includes(d.aprovacao_estado);
const permitida=(d,p,uid,motivo,etapa)=>{
 if(!ve(p,d))return false;
 switch(motivo){
  case "aprovar":return ativo(d)&&d.aprovacao_estado==="pendente"&&d.aprovacao_etapa===etapa&&podeAprovar(p,uid,d);
  case "receber":return liberada(d)&&p.papel==="gestor"&&p.setor===d.destino;
  case "atribuicao":return liberada(d)&&opera(p,d)&&mesmo(uid,d.responsavel_id);
  case "decisao":return mesmo(uid,d.autor_id);
  case "andamento":return mesmo(uid,d.autor_id)||(opera(p,d)&&mesmo(uid,d.responsavel_id));
  default:return false;
 }
};
const textos={aprovar:"Uma demanda interna aguarda sua decisão.",receber:"Uma demanda interna está disponível para tratativa no seu setor.",atribuicao:"Uma demanda interna foi atribuída a você.",decisao:"Uma decisão foi registrada na aprovação de sua demanda.",andamento:"O andamento de uma demanda que você acompanha foi atualizado."};
export async function criarAvisosCorporativos(tx,{eventoId,demandaId,autor,gatilho}){
 if(!gatilho)return [];
 const d=await tx.um(sql,[demandaId]);if(!d)return [];
 const motivos=gatilho==="entrada"?(d.aprovacao_estado==="pendente"?["aprovar"]:["receber"]):gatilho==="decisao"?["decisao",...(d.aprovacao_estado==="pendente"?["aprovar"]:d.aprovacao_estado==="aprovada"?["receber"]:[])]:[gatilho];
 const contas=await tx.consultar(contaSql+" AND (p.setor IN (?,?) OR p.setor='ti' OR p.papel IN ('diretoria','desenvolvimento'))",[d.origem,d.destino]);
 const ids=new Set();
 for(const p of contas){
  const uid=Number(p.id);if(mesmo(uid,autor))continue;
  for(const motivo of motivos){
   if(!textos[motivo]||!permitida(d,p,uid,motivo,d.aprovacao_etapa))continue;
   const marca=await tx.executar("INSERT INTO core_corp_aviso(evento_id,demanda_id,usuario_id,motivo,etapa) VALUES (?,?,?,?,?) ON CONFLICT(evento_id,usuario_id,motivo) DO NOTHING",[eventoId,demandaId,uid,motivo,motivo==="aprovar"?d.aprovacao_etapa:null]);
   if(!marca.alterados)continue;
   const n=await tx.inserir("core_notificacao",{usuario_id:uid,tipo:"corp_evento",texto:textos[motivo],link:"/trabalho/"+demandaId+"/",lida:0,criado_em:agoraParaBanco()});
   await tx.executar("UPDATE core_corp_aviso SET notificacao_id=? WHERE evento_id=? AND usuario_id=? AND motivo=?",[n,eventoId,uid,motivo]);ids.add(uid);
  }
 }
 return [...ids];
}
export async function avisoCorporativoVisivel(banco,uid,perfil,n){
 const a=await banco.um("SELECT demanda_id,motivo,etapa FROM core_corp_aviso WHERE notificacao_id=? AND usuario_id=?",[n.id,uid]);
 if(!a||n.link!=="/trabalho/"+a.demanda_id+"/")return false;
 const d=await banco.um(sql,[a.demanda_id]);
 return Boolean(d&&permitida(d,perfil,uid,a.motivo,a.etapa));
}
