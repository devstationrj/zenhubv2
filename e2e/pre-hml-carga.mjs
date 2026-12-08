// Isolated application load, not media or a production load test.
import assert from "node:assert/strict";
import {performance,monitorEventLoopDelay} from "node:perf_hooks";
import {setTimeout as sleep} from "node:timers/promises";
import {subir} from "../test/apoio-web.js";
import {liberarAba} from "../backend/dominio/configuracao.js";
if(process.env.RENDER||process.env.NODE_ENV==="production"||process.env.TESTE_BANCO||process.env.TESTE_DATABASE_URL)throw Error("Somente SQLite descartável local.");
const args={users:80,seconds:30};for(const arg of process.argv.slice(2)){const m=/^--(users|seconds)=(\d+)$/.exec(arg);if(!m)throw Error("Use --users=50..80 --seconds=10..7200");args[m[1]]=Number(m[2]);}
assert.ok(args.users>=50&&args.users<=80&&args.seconds>=10&&args.seconds<=7200);
const s=await subir({env:{ZEN_MEET_SFU:"0"}}),accounts=[],latencies=[],errors=[],samples=[];
const histogram=monitorEventLoopDelay({resolution:20});
try{
 await liberarAba(s.banco,"chat",true);
 for(let i=0;i<args.users;i++){const name="hml-carga-"+i;await s.criarConta(name,"Marketing");const nav=s.navegador();const r=await nav.entrar(name);assert.ok([302,303].includes(r.status),"login "+i);accounts.push(nav);}
 const paths=["/","/agenda/","/demandas/","/chamados/","/arquivos/","/projetos/","/notificacoes/?parcial=sino","/chat/","/meu-dia/"];
 const denied=await accounts[0].get("/administracao/monitoramento/dados/");assert.ok([403,404].includes(denied.status));
 const cpu=process.cpuUsage(),started=performance.now();let round=0,redirects=0;histogram.enable();
 do{
  await Promise.all(accounts.map(async(nav,i)=>{const route=paths[(i+round)%paths.length],t=performance.now();try{let r=await nav.get(route);if(route==="/chat/"&&r.status===302&&/^\/chat\/\d+\/$/.test(r.local||"")){redirects++;r=await nav.get(r.local);}if(r.status!==200)errors.push({route,status:r.status});}catch{errors.push({route,status:"fetch"});}finally{latencies.push(performance.now()-t);}}));
  round++;samples.push({elapsedMs:Math.round(performance.now()-started),rssMiB:Math.round(process.memoryUsage().rss/1048576),heapMiB:Math.round(process.memoryUsage().heapUsed/1048576)});
  const remain=args.seconds*1000-(performance.now()-started);if(remain>0)await sleep(Math.min(5000,remain));
 }while(performance.now()-started<args.seconds*1000&&!errors.length);
 histogram.disable();latencies.sort((a,b)=>a-b);const pct=p=>Math.round(latencies[Math.ceil(latencies.length*p)-1]*100)/100;const used=process.cpuUsage(cpu);
 const report={scope:"HTTP local, contas comuns, SQLite temporário, sem mídia",...args,rounds:round,navigations:latencies.length,redirects,requests:latencies.length+redirects,errors:errors.slice(0,20),errorCount:errors.length,p50: pct(.5),p95:pct(.95),p99:pct(.99),cpuMs:Math.round((used.user+used.system)/1000),eventLoopP95Ms:histogram.percentile(95)/1e6,samples};
 console.log("[hml-carga] "+JSON.stringify(report));assert.equal(errors.length,0);
}finally{histogram.disable();await s.encerrar();}
