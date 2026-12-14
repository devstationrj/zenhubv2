// Read-only, per-process monitoring. Never return identities, credentials or provider URLs.
import {performance} from "node:perf_hooks";
const MiB=1024*1024;
const mib=n=>Math.round(n/MiB*10)/10;
const pct=(n,d)=>d>0?Math.round(100*n/d):0;
export function criarMonitoramento({banco,capacidade,configurado,pendencias=()=>0,operacional=()=>null,clock=Date.now,monotonic=()=>performance.now(),cpu=()=>process.cpuUsage(),memory=()=>process.memoryUsage(),uptime=()=>process.uptime()}){
 let last=null,previous=null,pending=null;
 async function collect(){
  const stamp=clock(),tick=monotonic(),usage=cpu(),mem=memory(),state=capacidade(),provider=configurado();
  const cpuPercent=previous&&tick>previous.tick?Math.max(0,Math.round(((usage.user+usage.system)-(previous.usage.user+previous.usage.system))/(tick-previous.tick)/10)/1):null;
  previous={tick,usage};
  const metrics={salas:state.ativas,salasResidentes:state.residentes,salasReservadas:state.reservadas,limiteSalas:state.limites.salas,presencas:state.presentes,limitePresencas:state.limites.presentes,p2p:state.presentesP2P,limiteP2p:state.limites.presentesP2P,sfu:state.presentesSFU,limiteSalaSfu:provider.limiteSalaSfu,ocupacao:pct(state.presentes,state.limites.presentes),cacheMiB:mib(state.cacheBytes),rascunhosMiB:mib(state.draftBytes),sinais:state.sinais,sinaisMiB:mib(state.signalBytes),objetosQuadro:state.objetosQuadro,revogacoesPendentes:pendencias()};
  let db={estado:"indisponivel",latenciaMs:null},audit={estado:"indisponivel",total:null,rejeitados:null,falhasMidia:null};
  const start=monotonic();
  try{
   await banco.um("SELECT 1 AS ok");db={estado:"respondendo",latenciaMs:Math.max(0,Math.round(monotonic()-start))};
   try{
    const rows=await banco.consultar("SELECT evento,status,COUNT(*) AS quantidade FROM core_meet_seguranca_evento WHERE criado>=? GROUP BY evento,status",[stamp-86400000]);
    audit={estado:"parcial",total:0,rejeitados:0,falhasMidia:0};
    for(const row of rows){const n=Number(row.quantidade);if(!Number.isSafeInteger(n)||n<0)continue;audit.total+=n;if(Number(row.status)>=400)audit.rejeitados+=n;if(["sala_midia_revogacao_falha","sala_midia_encerramento_falha"].includes(row.evento))audit.falhasMidia+=n;}
   }catch{/* Database responded, but audit could not be read. */}
  }catch{/* Do not disclose exception, host or connection string. */}
  const alertas=[];
  if(db.estado!=="respondendo")alertas.push("Banco de dados sem resposta.");
  if(audit.estado==="indisponivel")alertas.push("Contagem de auditoria indisponível.");
  if(metrics.ocupacao>=80)alertas.push("Ocupação de presenças acima ou igual a 80% do limite lógico.");
  if(pct(metrics.p2p,metrics.limiteP2p)>=80)alertas.push("Ocupação P2P acima ou igual a 80% do limite lógico.");
  if(metrics.revogacoesPendentes>0)alertas.push("Há remoções de mídia pendentes.");
  if(audit.falhasMidia>0)alertas.push("Há falhas de mídia registradas nas últimas 24 horas.");
  const ops=operacional();
  if(ops?.http.erros>0)alertas.push("Há respostas HTTP 5xx na janela local de até 60 minutos.");
  if(ops?.rotinas.some(j=>["falha","atrasada"].includes(j.estado)))alertas.push("Há rotinas operacionais com falha ou atraso.");
  return {operacional:ops,coletadoEm:stamp,processo:{cpuPercent,memoriaMiB:mib(mem.rss),heapMiB:mib(mem.heapUsed),uptimeSegundos:Math.floor(uptime())},banco:db,reunioes:metrics,provedores:{sfuConfigurado:!!provider.sfu,turnConfigurado:!!provider.turn,estado:"sem_sonda"},auditoria:audit,backup:{estado:"nao_verificado"},qualidadeMidia:{estado:"nao_medida"},consumo:{estado:"nao_medido"},alertas};
 }
 return async function snapshot(){
  if(last&&clock()-last.finished<10000)return last.data;
  if(pending)return pending;
  pending=collect().then(data=>{last={data,finished:clock()};return data;}).finally(()=>{pending=null;});
  return pending;
 };
}
