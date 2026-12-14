import {performance} from "node:perf_hooks";

// Estado limitado por processo. Sem URL, IP, identidade, corpo ou mensagem de erro.
const rotinas={recorrencias:60000,lembretes_corp:60000,escalonamento_ti:60000,lembretes_agenda:30000,retencao:3600000};
export function criarMonitoramentoOperacional({clock=Date.now,monotonic=()=>performance.now(),ativo=true}={}){
 const jobs=Object.fromEntries(Object.entries(rotinas).map(([nome,intervalo])=>[nome,{intervalo,habilitado:nome==="retencao"||ativo,ultimaTentativa:null,ultimoSucesso:null,ultimoErro:null,executando:false,falhasSeguidas:0}]));
 const buckets=Array.from({length:60},()=>({minuto:-1,total:0,erros:0,abortadas:0,soma:0,max:0}));
 function registrar(status,duracao,abortada=false){
  const minuto=Math.floor(clock()/60000),i=((minuto%60)+60)%60;
  if(buckets[i].minuto!==minuto)buckets[i]={minuto,total:0,erros:0,abortadas:0,soma:0,max:0};
  const b=buckets[i];
  if(abortada){b.abortadas++;return;}
  b.total++;if(status>=500)b.erros++;
  const ms=Math.max(0,Number.isFinite(duracao)?duracao:0);b.soma+=ms;b.max=Math.max(b.max,ms);
 }
 function observar(req,res,next){
  const inicio=monotonic();let acabou=false;
  res.once("finish",()=>{acabou=true;registrar(res.statusCode,monotonic()-inicio);});
  res.once("close",()=>{if(!acabou)registrar(0,0,true);});
  next();
 }
 async function executar(nome,fn){
  const j=jobs[nome];
  if(!j)throw Error("Rotina desconhecida.");
  j.ultimaTentativa=clock();j.executando=true;
  try{const resultado=await fn();j.ultimoSucesso=clock();j.falhasSeguidas=0;return resultado;}
  catch(erro){j.ultimoErro=clock();j.falhasSeguidas++;throw erro;}
  finally{j.executando=false;}
 }
 function snapshot(){
  const agora=clock(),minuto=Math.floor(agora/60000),http={total:0,erros:0,abortadas:0,soma:0,max:0};
  for(const b of buckets)if(b.minuto>=0&&b.minuto<=minuto&&minuto-b.minuto<60){
   http.total+=b.total;http.erros+=b.erros;http.abortadas+=b.abortadas;http.soma+=b.soma;http.max=Math.max(http.max,b.max);
  }
  const {soma,max,...contagem}=http;
  return {http:{...contagem,mediaMs:http.total?Math.round(soma/http.total):null,maxMs:http.total?Math.round(max):null},rotinas:Object.entries(jobs).map(([nome,j])=>{
   const atraso=j.ultimaTentativa!==null&&agora-j.ultimaTentativa>j.intervalo*2;
   const estado=!j.habilitado?"desativada":atraso?"atrasada":j.executando?"executando":j.falhasSeguidas?"falha":j.ultimoSucesso!==null?"ok":"sem_amostra";
   return {nome,estado,ultimoSucesso:j.ultimoSucesso,ultimaTentativa:j.ultimaTentativa,falhasSeguidas:j.falhasSeguidas};
  })};
 }
 return {observar,executar,snapshot,registrar};
}
