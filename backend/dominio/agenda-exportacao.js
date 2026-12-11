import { aniversariosExportacao } from "./agenda-aniversarios.js";
import { carregarUsuario } from "./contas.js";
import { alcanceDaAgenda, filtroDaAgenda } from "./agenda.js";
import { abasDaConta, abasLiberadas, veAba } from "./configuracao.js";
import { perfilCorporativo, pleno } from "./corporativo.js";
import { hojeNoFuso, somarDias } from "./tempo.js";

export async function acessoAgendaExportacao(banco,uid){
  const u=await carregarUsuario(banco,uid);
  if(!u?.is_active||u.senha_provisoria)return null;
  const globais=await abasLiberadas(banco),abas=await abasDaConta(banco,u,globais),corp=await perfilCorporativo(banco,uid);
  if(!(corp&&(corp.setor||pleno(corp)))&&!veAba(u,"agenda",abas))return null;
  return u;
 }
export const OPCOES_LEMBRETE=[0,5,10,15,30,60];
export async function preferenciaLembrete(banco,uid){
 const row=await banco.um("SELECT minutos FROM core_agenda_preferencia WHERE usuario_id=?",[uid]);
 return row&&OPCOES_LEMBRETE.includes(Number(row.minutos))?Number(row.minutos):15;
}
function lembretes(minutos,diaInteiro=false){
 return {useDefault:false,overrides:minutos?[{method:"popup",minutes:diaInteiro?900:minutos}]:[]};
}
export async function eventosAgendaExportacao(banco,uid,fuso,mapa=new Map()){
  const u=await acessoAgendaExportacao(banco,uid);if(!u)return new Map();
  const minutos=await preferenciaLembrete(banco,uid);
  // Não exportar o acesso administrativo a calendários de setores alheios.
  const alcance={...alcanceDaAgenda(u),todasAsEquipes:false};
  const f=filtroDaAgenda(alcance),hoje=hojeNoFuso(fuso),limite=somarDias(hoje,365),agora=Date.now(),out=new Map();
  const itens=await banco.consultar("SELECT i.id,i.titulo,i.data,i.hora FROM core_itemagenda i WHERE ("+f.sql+") AND (i.responsavel_id=? OR EXISTS (SELECT 1 FROM core_agenda_confirmacao c WHERE c.item_id=i.id AND c.usuario_id=? AND c.estado='aceito'))",[...f.parametros,alcance.pessoa,uid]);
  for(const i of itens){
   const origem="agenda:"+i.id,data=String(i.data).slice(0,10);
   if(!mapa.has(origem)&&(data<hoje||data>limite))continue;
   let start,end;
   if(i.hora){const ms=Date.parse(data+"T"+String(i.hora).slice(0,5)+":00-03:00");if(!Number.isFinite(ms))continue;start={dateTime:new Date(ms).toISOString(),timeZone:fuso};end={dateTime:new Date(ms+3600000).toISOString(),timeZone:fuso};}
   else {start={date:data};end={date:somarDias(data,1)};}
   out.set(origem,{summary:i.titulo,start,end,visibility:"private",reminders:lembretes(minutos,Boolean(start.date))});
  }
  const reunioes=await banco.consultar("SELECT a.id,a.titulo,a.inicio,a.fim,a.encerrada FROM core_meet_agenda a WHERE a.oculta_agenda=0 AND (a.host_id=? OR (EXISTS (SELECT 1 FROM core_meet_convite c WHERE c.reuniao_id=a.id AND c.usuario_id=?) AND EXISTS (SELECT 1 FROM core_meet_confirmacao cf WHERE cf.reuniao_id=a.id AND cf.usuario_id=? AND cf.estado='aceito')))",[uid,uid,uid]);
  for(const r of reunioes){
   const origem="reuniao:"+r.id,inicio=Number(r.inicio),fim=Number(r.fim);
   if(!Number.isFinite(inicio)||!Number.isFinite(fim)||fim<=inicio)continue;
   if(!mapa.has(origem)&&(Number(r.encerrada)||fim<agora||inicio>agora+365*86400000))continue;
   if(Number(r.encerrada)&&fim>agora)continue;
   out.set(origem,{summary:r.titulo,start:{dateTime:new Date(inicio).toISOString(),timeZone:fuso},end:{dateTime:new Date(fim).toISOString(),timeZone:fuso},visibility:"private",reminders:lembretes(minutos)});
  }
  for(const [origem,evento] of await aniversariosExportacao(banco,uid))out.set(origem,evento);
  return out;
 }
