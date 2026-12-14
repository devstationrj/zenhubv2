import { eventosAgendaExportacao } from "./agenda-exportacao.js";
import { agoraParaBanco,hojeNoFuso,somarDias } from "./tempo.js";
import { assuntoDe } from "./notificacoes.js";
import { enviarPush } from "./push.js";

// Consulta só contas com compromissos próximos, e aplica a mesma projeção
// individual (ACL, confirmação e preferências) usada por Google e Apple.
export async function processarLembretes({banco,hub,fuso,agora=Date.now()}){
 const hoje=hojeNoFuso(fuso,new Date(agora)),amanha=somarDias(hoje,1);
 const contas=await banco.consultar(
  "SELECT DISTINCT usuario_id FROM ("+
  "SELECT r.usuario_id FROM core_itemagenda i JOIN core_responsavel r ON r.id=i.responsavel_id WHERE i.data>=? AND i.data<=? AND r.usuario_id IS NOT NULL "+
  "UNION SELECT c.usuario_id FROM core_agenda_confirmacao c JOIN core_itemagenda i ON i.id=c.item_id WHERE c.estado='aceito' AND i.data>=? AND i.data<=? "+
  "UNION SELECT a.host_id AS usuario_id FROM core_meet_agenda a WHERE a.encerrada=0 AND a.inicio>? AND a.inicio<=? "+
  "UNION SELECT c.usuario_id FROM core_meet_confirmacao c JOIN core_meet_agenda a ON a.id=c.reuniao_id WHERE c.estado='aceito' AND a.encerrada=0 AND a.inicio>? AND a.inicio<=?"+
  ") candidatos ORDER BY usuario_id",[hoje,amanha,hoje,amanha,agora,agora+3600000,agora,agora+3600000]);
 let enviados=0;
 for(const c of contas){
  const uid=Number(c.usuario_id);
  const eventos=await eventosAgendaExportacao(banco,uid,fuso);
  for(const [origem,e] of eventos){
   if(origem.startsWith("aniversario:"))continue;
   const inteiro=Boolean(e.start.date),inicio=Date.parse(inteiro?e.start.date+"T00:00:00-03:00":e.start.dateTime);
   const min=e.reminders?.overrides?.[0]?.minutes;
   if(!Number.isFinite(inicio)||!Number.isInteger(min)||min<=0)continue;
   const devido=inicio-min*60000;
   // Eventos de dia inteiro: até uma hora após o horário planejado;
   // eventos com horário: não emitir lembretes depois de começar.
   if(agora<devido||agora>=inicio||(inteiro&&agora>=devido+3600000))continue;
   const link=origem.startsWith("reuniao:")?"/chat/reunioes/"+origem.slice(8)+"/":"/agenda/"+origem.slice(7)+"/";
   const restantes=Math.max(1,Math.ceil((inicio-agora)/60000));
   const texto=(inteiro?"Amanhã: ":"Começa em "+restantes+" min: ")+e.summary;
   const criado=await banco.transacao(async tx=>{
    const r=await tx.executar("INSERT INTO core_agenda_lembrete(usuario_id,origem,inicio,enviado) VALUES (?,?,?,?) ON CONFLICT(usuario_id,origem,inicio) DO NOTHING",[uid,origem,inicio,agora]);
    if(!r.alterados)return false;
    await tx.inserir("core_notificacao",{usuario_id:uid,tipo:"agenda",texto:texto.slice(0,240),link,lida:0,criado_em:agoraParaBanco()},{retorno:null});
    return true;
   });
   if(criado){
    enviados++;
    hub?.publicar(assuntoDe(uid),{novidade:{id:"lembrete:"+origem+":"+inicio,texto:texto.slice(0,240)}});
    // Evita avisos antigos de agenda no push: o transporte padrão conserva
    // mensagens por um dia. Por isso envia texto genérico (sem título privado).
    enviarPush([uid],{titulo:"Lembrete de agenda",texto:"Confira seu próximo compromisso no Zen Plus.",link:"/agenda/?modo=pessoal",tag:"agenda-lembrete:"+origem});
   }
  }
 }
 await banco.executar("DELETE FROM core_agenda_lembrete WHERE enviado<?",[agora-7*86400000]);
 return enviados;
}
export function iniciarLembretes({banco,hub,fuso,registrar=console,ativo=true,monitorar=fn=>fn()}){
 let timer=null,pendente=null,parado=false;
 const executar=()=>{
  if(parado||pendente)return;
  pendente=monitorar(()=>processarLembretes({banco,hub,fuso})).catch(()=>registrar.warn?.("[agenda-lembretes] falha de processamento")).finally(()=>{pendente=null;});
 };
 if(ativo){timer=setInterval(executar,30000);timer.unref?.();executar();}
 return {async parar(){parado=true;if(timer)clearInterval(timer);if(pendente)await pendente;}};
}
