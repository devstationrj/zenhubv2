import {performance,monitorEventLoopDelay} from "node:perf_hooks";
import {subir} from "../test/apoio-web.js";
const opts={rooms:2,participants:3,rounds:10},max={rooms:4,participants:6,rounds:30},min={rooms:1,participants:2,rounds:2};
for(const arg of process.argv.slice(2)){
 const m=/^--(rooms|participants|rounds)=(\d+)$/.exec(arg);
 if(!m||+m[2]<min[m[1]]||+m[2]>max[m[1]])throw Error("Use --rooms=1..4 --participants=2..6 --rounds=2..30");
 opts[m[1]]=+m[2];
}
delete process.env.TESTE_BANCO;delete process.env.TESTE_DATABASE_URL;
const s=await subir({env:{}}),base="/chat/reunioes/",rooms=[],samples={full:[],delta:[]};
const pct=(a,p)=>a.length?Math.round(a[Math.ceil(a.length*p)-1]*100)/100:null;
const stats=a=>{const latency=a.map(x=>x.ms).sort((a,b)=>a-b),size=a.map(x=>x.bytes).sort((a,b)=>a-b);return {requests:a.length,errors:a.filter(x=>!x.ok).length,p50:pct(latency,.5),p95:pct(latency,.95),p99:pct(latency,.99),responseP50:pct(size,.5),responseP95:pct(size,.95),totalBytes:size.reduce((n,x)=>n+x,0)};};
const histogram=monitorEventLoopDelay({resolution:20});
const act=(p,room,acao,dados={})=>p.nav.post(room.path+"acao/",{acao,instancia:p.instance||"",dados:JSON.stringify(dados)});
const must=(r,status,action)=>{if(r.status!==status)throw Error(action+": HTTP "+r.status);return r;};
let admin,metrics;
try{
 for(let i=0;i<opts.rooms;i++){
  const people=[];
  for(let j=0;j<opts.participants;j++){
   const name="benchmark-"+i+"-"+j,id=await s.criarConta(name,"Administracao",{superusuario:true}),nav=s.navegador();
   must(await nav.entrar(name),302,"login");must(await nav.get(base),200,"hub");people.push({id,nav});
   if(!admin){admin=nav;metrics=async()=>JSON.parse(must(await admin.get(base+"desempenho/"),200,"diagnóstico").texto);}
  }
  const room=must(await people[0].nav.post(base+"nova/",{titulo:"Benchmark fictício "+i,modo:"agora",convidados:people.slice(1).map(p=>p.id)}),303,"criação");
  const item={path:room.local,people};rooms.push(item);
  for(const p of people){
   must(await p.nav.get(room.local),200,"página");
   const data=JSON.parse(must(await act(p,item,"entrar"),200,"ingresso").texto);p.instance=data.instancia;p.state=data;
  }
  const host=people[0];
  for(let j=0;j<12;j+=people.length){
   if(j)await new Promise(resolve=>setTimeout(resolve,550));
   await Promise.all(people.slice(0,Math.min(people.length,12-j)).map(async(p,k)=>must(await act(p,item,"chat_reuniao",{texto:"Mensagem de teste "+(j+k)+" "+("x".repeat(100))}),200,"chat")));
  }
  for(let j=0;j<6;j++)must(await act(host,item,"desenhar",{cor:"#123456",pontos:Array.from({length:20},(_,k)=>[k/20,j/10+k/100])}),200,"quadro");
  for(const p of people){
   p.state=JSON.parse(must(await act(p,item,"poll"),200,"aquecimento").texto);
   if(p.state.participantes.length!==people.length||p.state.chatReuniao?.length!==12||p.state.board?.length!==6)throw Error("Snapshot inicial inconsistente.");
  }
 }
 const before=await metrics(),cpuStart=process.cpuUsage(),started=performance.now();
 // Count top-level read calls, not physical SQL statements.
 const originalRead=s.banco.consultar.bind(s.banco),originalOne=s.banco.um.bind(s.banco);let readCalls=0,shellReads=0;
 const observe=sql=>{readCalls++;if(/FROM\s+(?:core_ajusteimagem|core_cor)\b/i.test(sql))shellReads++;};
 s.banco.consultar=(sql,...args)=>{observe(sql);return originalRead(sql,...args);};
 s.banco.um=(sql,...args)=>{observe(sql);return originalOne(sql,...args);};
 histogram.enable();
 for(let round=0;round<opts.rounds;round++){
  const mode=round%2===0?"full":"delta";
  await Promise.all(rooms.flatMap(room=>room.people.map(async p=>{
   const start=performance.now(),state=p.state,dados=mode==="full"?{}:{boardVer:state.boardVer,chatVer:state.chatVer,anotVer:state.apresentacao?.anotacoes?.versao??-1,telaVer:state.telaAnotacoes?.versao??-1};
   let bytes=0,ok=false;
   try{
    const r=await act(p,room,"poll",dados);bytes=Buffer.byteLength(r.texto);
    if(r.status===200){
     const next=JSON.parse(r.texto);
     ok=next.participantes.length===room.people.length&&next.boardVer===state.boardVer&&next.chatVer===state.chatVer&&(mode==="delta"?(!Object.hasOwn(next,"board")&&!Object.hasOwn(next,"chatReuniao")):(next.board?.length===6&&next.chatReuniao?.length===12));
     p.state={...state,...next};
    }
   }catch{}
   samples[mode].push({ms:performance.now()-start,bytes,ok});
  })));
 }
 histogram.disable();
 s.banco.consultar=originalRead;s.banco.um=originalOne;
 const elapsed=performance.now()-started,cpu=process.cpuUsage(cpuStart),after=await metrics(),full=stats(samples.full),delta=stats(samples.delta);
 for(const room of rooms){
  for(const p of room.people.slice(1))must(await act(p,room,"sair"),204,"saída");
  must(await act(room.people[0],room,"encerrar"),204,"encerramento");
 }
 const cleanup=await metrics();
 const reduction=full.responseP50?Math.round((1-delta.responseP50/full.responseP50)*10000)/100:null;
 const checks={noShellReads:shellReads===0,noErrors:full.errors+delta.errors===0,allRequests:full.requests+delta.requests===opts.rooms*opts.participants*opts.rounds,deltaSmaller:reduction>0,latencyWithinSmokeTarget:full.p95<=1500&&delta.p95<=1500,roomsReleased:cleanup.residentes===0&&cleanup.presentes===0&&cleanup.reservadas===0&&cleanup.cacheBytes===0&&cleanup.sinais===0};
 const report={scope:"HTTP loopback, SQLite descartável, sem áudio/vídeo",...opts,readCalls,shellReads,elapsedMs:Math.round(elapsed),cpuMs:Math.round((cpu.user+cpu.system)/1000),eventLoopP95Ms:Math.round(histogram.percentile(95)/1e4)/100,full,delta,reductionPercent:reduction,before,after,cleanup,checks,passed:Object.values(checks).every(Boolean)};
 console.log("[meet-benchmark] "+JSON.stringify(report));
 if(!report.passed)process.exitCode=1;
}finally{histogram.disable();await s.encerrar();}
