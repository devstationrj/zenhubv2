// Rotinas corporativas autorizadas: cursor e ocorrência persistidos atomicamente.
import {randomUUID} from "node:crypto";
import {SETORES,PRIORIDADES,setorValido} from "./corporativo.js";
import {dataValida,hojeNoFuso,somarDias,diferencaDias} from "./tempo.js";
const FREQ={diaria:"Diária",semanal:"Semanal",quinzenal:"Quinzenal (14 dias)",mensal:"Mensal"};
const intervalos={diaria:1,semanal:7,quinzenal:14};
const uuid=v=>typeof v==="string"&&/^[a-f0-9-]{36}$/.test(v);
const texto=(v,min,max)=>typeof v==="string"&&v.trim().length>=min&&v.trim().length<=max?v.trim():null;
const inteiro=(v,min,max)=>typeof v==="string"&&/^\d+$/.test(v)&&Number.isSafeInteger(Number(v))&&Number(v)>=min&&Number(v)<=max?Number(v):null;
const superAtivo=async(tx,id)=>Boolean(id&&await tx.um("SELECT u.id FROM auth_user u WHERE u.id=? AND u.is_active=1 AND u.is_superuser=1 AND u.senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id)",[id]));
const responsavelValido=async(tx,id,setor)=>Boolean(id&&await tx.um("SELECT u.id FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.id=? AND u.is_active=1 AND u.senha_provisoria=0 AND p.setor=? AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id)",[id,setor]));
function ocorrencia(inicio,freq,n){
 if(Object.hasOwn(intervalos,freq))return somarDias(inicio,n*intervalos[freq]);
 const [ano,mes,dia]=inicio.split("-").map(Number),total=ano*12+mes-1+n;
 const a=Math.floor(total/12),m=total%12+1;
 const bissexto=a%4===0&&(a%100!==0||a%400===0),limite=[31,bissexto?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
 return String(a).padStart(4,"0")+"-"+String(m).padStart(2,"0")+"-"+String(Math.min(dia,limite)).padStart(2,"0");
}
export function calendarioRecorrencia(inicio,freq,hoje){
 if(!dataValida(inicio)||!dataValida(hoje)||typeof freq!=="string"||!Object.hasOwn(FREQ,freq))return null;
 if(hoje<inicio)return {ultima:null,proxima:inicio,indice:-1};
 let n;
 if(Object.hasOwn(intervalos,freq))n=Math.floor(diferencaDias(inicio,hoje)/intervalos[freq]);
 else{const [a,m]=inicio.split("-").map(Number),[b,k]=hoje.split("-").map(Number);n=(b-a)*12+k-m;if(ocorrencia(inicio,freq,n)>hoje)n--;}
 return {ultima:ocorrencia(inicio,freq,n),proxima:ocorrencia(inicio,freq,n+1),indice:n};
}
export async function criarRecorrencia(banco,ator,dados,fuso){
 const hoje=hojeNoFuso(fuso),id=dados?.chave,titulo=texto(dados?.titulo,8,140),descricao=texto(dados?.descricao,15,5000),categoria=texto(dados?.categoria,3,60),setor=dados?.setor,prioridade=dados?.prioridade,frequencia=dados?.frequencia,inicio=dados?.inicio,dias_prazo=inteiro(dados?.dias_prazo,0,90),responsavel_id=inteiro(dados?.responsavel_id,1,2147483647);
 if(!uuid(id)||!titulo||!descricao||!categoria||!setorValido(setor)||typeof prioridade!=="string"||!Object.hasOwn(PRIORIDADES,prioridade)||typeof frequencia!=="string"||!Object.hasOwn(FREQ,frequencia)||!dataValida(inicio)||inicio>somarDias(hoje,366)||dias_prazo===null||!responsavel_id||dados.confirmar!=="1")return {invalido:true};
 const valores={titulo,descricao,categoria,setor,prioridade,frequencia,inicio,dias_prazo,responsavel_id,autor_id:ator};
 return banco.transacao(async tx=>{
  if(!await superAtivo(tx,ator))return {negado:true};
  const igual=r=>r&&Object.entries(valores).every(([k,v])=>r[k]===v);
  const existente=await tx.um("SELECT * FROM core_automacao_recorrencia WHERE id=?",[id]);
  if(existente)return igual(existente)?{ok:true,repetido:true}:{conflito:true};
  if(inicio<hoje||!await responsavelValido(tx,responsavel_id,setor))return {invalido:true};
  const r=await tx.executar("INSERT INTO core_automacao_recorrencia(id,titulo,descricao,categoria,setor,prioridade,frequencia,inicio,proxima,dias_prazo,autor_id,responsavel_id,criado) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",[id,titulo,descricao,categoria,setor,prioridade,frequencia,inicio,inicio,dias_prazo,ator,responsavel_id,Date.now()]);
  if(!r.alterados)return igual(await tx.um("SELECT * FROM core_automacao_recorrencia WHERE id=?",[id]))?{ok:true,repetido:true}:{conflito:true};
  return {ok:true,id};
 });
}
export async function pausarRecorrencia(banco,ator,id){
 if(!uuid(id))return {invalido:true};
 return banco.transacao(async tx=>{
  if(!await superAtivo(tx,ator))return {negado:true};
  const r=await tx.executar("UPDATE core_automacao_recorrencia SET ativo=0,motivo_pausa='manual',pausado=?,pausado_por=? WHERE id=? AND ativo=1",[Date.now(),ator,id]);
  return r.alterados?{ok:true}:{inexistente:true};
 });
}
export async function processarRecorrencias({banco,fuso,agora=Date.now()}){
 const hoje=hojeNoFuso(fuso,new Date(agora));
 const candidatas=await banco.consultar("SELECT id FROM core_automacao_recorrencia WHERE ativo=1 AND proxima<=? ORDER BY proxima,id LIMIT 50",[hoje]);
 const totais={criadas:0,ignoradas:0,bloqueadas:0};
 for(const c of candidatas){
  const resultado=await banco.transacao(async tx=>{
   const trava=await tx.executar("UPDATE core_automacao_recorrencia SET ativo=ativo WHERE id=? AND ativo=1 AND proxima<=?",[c.id,hoje]);
   if(!trava.alterados)return null;
   const r=await tx.um("SELECT * FROM core_automacao_recorrencia WHERE id=?",[c.id]);
   const cal=calendarioRecorrencia(r.inicio,r.frequencia,hoje),anterior=calendarioRecorrencia(r.inicio,r.frequencia,r.proxima);
   if(!cal?.ultima||!anterior||anterior.ultima!==r.proxima||cal.ultima<r.proxima)throw Error("Cursor de recorrência inválido");
   const acumuladas=Math.max(0,cal.indice-anterior.indice);
   let resultado="ignorada",demanda=null;
   if(!await superAtivo(tx,r.autor_id)||!await responsavelValido(tx,r.responsavel_id,r.setor)){
    resultado="bloqueada";
    await tx.executar("UPDATE core_automacao_recorrencia SET ativo=0,motivo_pausa='acesso_revogado',pausado=? WHERE id=?",[agora,r.id]);
   }else if(diferencaDias(cal.ultima,hoje)<=7){
    const stamp=new Date(agora).toISOString();
    demanda=await tx.inserir("core_corp_demanda",{origem:r.setor,destino:r.setor,titulo:r.titulo,descricao:r.descricao,categoria:r.categoria,prioridade:r.prioridade,prazo:somarDias(cal.ultima,r.dias_prazo),autor_id:r.autor_id,responsavel_id:r.responsavel_id,estado:"recebida",criado_em:stamp,atualizado_em:stamp});
    await tx.inserir("core_corp_evento",{demanda_id:demanda,autor_id:r.autor_id,tipo:"criacao",mensagem:"Demanda criada por rotina recorrente · ocorrência "+cal.ultima+".",criado_em:stamp});
    resultado="criada";
   }
   await tx.inserir("core_automacao_ocorrencia",{rotina_id:r.id,data:cal.ultima,demanda_id:demanda,resultado,acumuladas,criado:agora},{retorno:null});
   await tx.executar("UPDATE core_automacao_recorrencia SET proxima=? WHERE id=?",[cal.proxima,r.id]);
   return resultado;
  });
  if(resultado==="criada")totais.criadas++;else if(resultado==="ignorada")totais.ignoradas++;else if(resultado==="bloqueada")totais.bloqueadas++;
 }
 return totais;
}
export async function painelRecorrencias(banco,ator,fuso){
 if(!await superAtivo(banco,ator))return null;
 const rotinas=await banco.consultar("SELECT r.*,u.username AS responsavel_nome FROM core_automacao_recorrencia r LEFT JOIN auth_user u ON u.id=r.responsavel_id ORDER BY r.criado DESC,r.id DESC LIMIT 100");
 const membros=await banco.consultar("SELECT u.id,u.username,p.setor FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.is_active=1 AND u.senha_provisoria=0 AND p.setor IS NOT NULL AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id) ORDER BY p.setor,u.username");
 const historico=await banco.consultar("SELECT o.*,r.titulo FROM core_automacao_ocorrencia o JOIN core_automacao_recorrencia r ON r.id=o.rotina_id ORDER BY o.criado DESC,o.rotina_id DESC LIMIT 50");
 return {chave:randomUUID(),hoje:hojeNoFuso(fuso),setores:SETORES.map(s=>({...s,membros:membros.filter(m=>m.setor===s.id)})),frequencias:Object.entries(FREQ),prioridades:Object.entries(PRIORIDADES),rotinas:rotinas.map(r=>({...r,frequencia_nome:FREQ[r.frequencia],setor_nome:SETORES.find(s=>s.id===r.setor)?.nome??r.setor})),historico};
}
export function iniciarRecorrencias({banco,fuso,registrar=console,ativo=true,monitorar=fn=>fn()}){
 let pendente=null,timer=null,parado=false;
 const executar=()=>{if(parado||pendente)return;pendente=monitorar(()=>processarRecorrencias({banco,fuso})).catch(()=>registrar.warn?.("[recorrencias] falha de processamento")).finally(()=>{pendente=null;});};
 if(ativo){timer=setInterval(executar,60000);timer.unref?.();executar();}
 return {async parar(){parado=true;if(timer)clearInterval(timer);if(pendente)await pendente;}};
}
