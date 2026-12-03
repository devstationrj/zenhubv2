import {performance} from "node:perf_hooks";
import {subir} from "../test/apoio-web.js";
const opts={rooms:2,participants:3,rounds:10},max={rooms:4,participants:6,rounds:30},min={rooms:1,participants:2,rounds:1};
for(const arg of process.argv.slice(2)){
 const m=/^--(rooms|participants|rounds)=(\d+)$/.exec(arg);
 if(!m||+m[2]<min[m[1]]||+m[2]>max[m[1]])throw Error("Use --rooms=1..4 --participants=2..6 --rounds=1..30");
 opts[m[1]]=+m[2];
}
// Force local ephemeral database; never use TESTE_DATABASE_URL or a remote target.
delete process.env.TESTE_BANCO;delete process.env.TESTE_DATABASE_URL;
const s=await subir({env:{}}),base="/chat/reunioes/",rooms=[],latencies=[],sizes=[];
const percentile=(a,p)=>a.length?a[Math.ceil(a.length*p)-1]:null;
let errors=0;
try{
 for(let i=0;i<opts.rooms;i++){
  const people=[];
  for(let j=0;j<opts.participants;j++){
   const name="benchmark-"+i+"-"+j,id=await s.criarConta(name,"Administracao",{superusuario:true}),nav=s.navegador();
   await nav.entrar(name);await nav.get(base);people.push({id,nav});
  }
  const room=await people[0].nav.post(base+"nova/",{titulo:"Benchmark fictício "+i,modo:"agora",convidados:people.slice(1).map(p=>p.id)});
  if(room.status!==303)throw Error("Criação falhou: "+room.status);
  for(const p of people){await p.nav.get(room.local);const r=await p.nav.post(room.local+"acao/",{acao:"entrar",dados:"{}",instancia:""});if(r.status!==200)throw Error("Ingresso falhou: "+r.status);p.state=JSON.parse(r.texto);}
  rooms.push({path:room.local,people});
 }
 const admin=rooms[0].people[0].nav,metrics=async()=>JSON.parse((await admin.get(base+"desempenho/")).texto),before=await metrics(),started=performance.now();
 for(let round=0;round<opts.rounds;round++){
  await Promise.all(rooms.flatMap(room=>room.people.map(async p=>{
   const start=performance.now(),state=p.state;
   try{const r=await p.nav.post(room.path+"acao/",{acao:"poll",instancia:state.instancia,dados:JSON.stringify({boardVer:state.boardVer,chatVer:state.chatVer,anotVer:state.apresentacao?.anotacoes?.versao??-1,telaVer:state.telaAnotacoes?.versao??-1})});latencies.push(performance.now()-start);sizes.push(Buffer.byteLength(r.texto));if(r.status!==200){errors++;return;}p.state={...state,...JSON.parse(r.texto)};}catch{errors++;}
  })));
 }
 const elapsed=performance.now()-started,after=await metrics();latencies.sort((a,b)=>a-b);sizes.sort((a,b)=>a-b);
 console.log(JSON.stringify({scope:"HTTP local, SQLite descartável; sem áudio/vídeo, sem rede externa",...opts,requests:opts.rooms*opts.participants*opts.rounds,errors,elapsedMs:Math.round(elapsed),latencyMs:{p50:percentile(latencies,.5),p95:percentile(latencies,.95),p99:percentile(latencies,.99)},responseBytes:{p50:percentile(sizes,.5),p95:percentile(sizes,.95)},before,after},null,2));
 if(errors)process.exitCode=1;
}finally{await s.encerrar();}
