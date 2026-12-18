import {motivosEscalonamento} from "./chamados.js";
import {assuntoDe} from "./notificacoes.js";
import {agoraParaBanco} from "./tempo.js";
import {carregarUsuario} from "./contas.js";
import {abasDaConta,abasLiberadas,veAba} from "./configuracao.js";

const gestoresSql="SELECT u.id FROM auth_user u WHERE u.is_active=1 AND u.senha_provisoria=0 AND (u.is_superuser=1 OR EXISTS (SELECT 1 FROM core_ti_acesso a WHERE a.usuario_id=u.id AND a.setor='gestao_ti') OR EXISTS (SELECT 1 FROM core_corp_perfil p WHERE p.usuario_id=u.id AND p.setor='ti')) AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id)";
const ativa="tipo<>'problema' AND status IN ('triagem','em_atendimento','aguardando_usuario')";
export async function processarEscalonamentoTI({banco,hub,agora=Date.now()}){
 const gestores=await banco.consultar(gestoresSql+" ORDER BY u.id"),globais=await abasLiberadas(banco),destinos=[];
 for(const g of gestores){const u=await carregarUsuario(banco,Number(g.id));if(u&&veAba(u,"chamados",await abasDaConta(banco,u,globais)))destinos.push(Number(g.id));}
 if(!destinos.length)return 0;
 const stamp=new Date(agora).toISOString();
 const candidatos=await banco.consultar("SELECT id FROM core_ti_chamado WHERE "+ativa+" AND (prioridade='P1' OR (primeira_resposta_em IS NULL AND prazo_resposta<?) OR prazo_solucao<?) ORDER BY prioridade,criado_em,id",[stamp,stamp]);
 let enviados=0;
 for(const c of candidatos){
  if(enviados>=100)break;
  const avisados=await banco.transacao(async tx=>{
   const lock=await tx.executar("UPDATE core_ti_chamado SET id=id WHERE id=?",[c.id]);if(!lock.alterados)return [];
   const atual=await tx.um("SELECT * FROM core_ti_chamado WHERE id=?",[c.id]),motivos=motivosEscalonamento(atual,agora);
   const ids=[];
   for(const uid of destinos){
    if(!await tx.um(gestoresSql+" AND u.id=?",[uid]))continue;
    for(const m of motivos){
     const marca=await tx.executar("INSERT INTO core_ti_escalonamento(chamado_id,usuario_id,etapa,marco,criado) VALUES (?,?,?,?,?) ON CONFLICT(chamado_id,usuario_id,etapa,marco) DO NOTHING",[c.id,uid,m.etapa,m.marco,agora]);
     if(!marca.alterados)continue;
     const id=await tx.inserir("core_notificacao",{usuario_id:uid,tipo:"ti_escalonamento",texto:"Chamado escalonado: "+m.nome+". Consulte a fila de TI.",link:"/chamados/"+c.id+"/",lida:0,criado_em:agoraParaBanco()});
     await tx.executar("UPDATE core_ti_escalonamento SET notificacao_id=? WHERE chamado_id=? AND usuario_id=? AND etapa=? AND marco=?",[id,c.id,uid,m.etapa,m.marco]);
     ids.push(uid);
     if(enviados+ids.length>=100)return ids;
    }
   }
   return ids;
  });
  enviados+=avisados.length;for(const uid of new Set(avisados))hub?.publicar(assuntoDe(uid));
 }
 return enviados;
}
export function iniciarEscalonamentoTI({banco,hub,registrar=console,ativo=true,monitorar=fn=>fn()}){
 let pendente=null,timer=null,parado=false;
 const executar=()=>{if(parado||pendente)return;pendente=monitorar(()=>processarEscalonamentoTI({banco,hub})).catch(()=>registrar.warn?.("[ti-escalonamento] falha de processamento")).finally(()=>{pendente=null;});};
 if(ativo){timer=setInterval(executar,60000);timer.unref?.();executar();}
 return {async parar(){parado=true;if(timer)clearInterval(timer);if(pendente)await pendente;}};
}
