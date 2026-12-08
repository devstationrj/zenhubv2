import test from "node:test";
import assert from "node:assert/strict";
import {configurarTetoSfu,criarCapacidadeMeet} from "../backend/web/meet-capacity.js";
import { registrarReunioes } from "../backend/web/visoes/reunioes.js";

test("SFU: capacidade configurável, tokens apenas por convite e moderação no servidor",async()=>{
 const rotas=new Map(),app={use:(handler)=>{assert.equal(typeof handler,"function");assert.equal(handler.length,4);},get:(p,...h)=>{for(const route of [].concat(p))rotas.set("GET "+route,h.at(-1));},post:(p,...h)=>{for(const route of [].concat(p))rotas.set("POST "+route,h.at(-1));}};
 const chamadas=[];
 let indisponivel=false,falhaFim=false;const eventos=[];const media={sdkFile:"teste",criar:async(...a)=>{if(indisponivel)throw Error("SFU offline");chamadas.push(["criar",...a]);},token:async(id,uid)=>({url:"ws://local",token:"teste-"+uid}),silenciar:async(...a)=>chamadas.push(["mute",...a]),retirar:async()=>{},encerrar:async(...a)=>{if(falhaFim)throw Error("Falha simulada do provedor");chamadas.push(["fim",...a]);}};
 // Banco sintético para o diretório nativo, sem credenciais ou SDK.
 const banco={consultar:async()=>Array.from({length:105},(_,i)=>({id:i+2,username:"teste"+(i+2),pessoa:"Pessoa "+(i+2)})),executar:async(sql,args)=>{if(sql.startsWith("INSERT INTO core_meet_seguranca_evento"))eventos.push(args);},async transacao(fn){return fn(this);}};
 registrarReunioes(app,{banco,config:{debug:true,meetMaxRooms:12,meetMaxParticipants:80},env:{},meetMedia:media});
 async function run(k,uid,params={},body={}){
  const res={codigo:200,dados:null,set(){return this;},status(n){this.codigo=n;return this;},json(d){this.dados=d;return this;},sendStatus(n){this.codigo=n;return this;},redirect(n,u){this.codigo=n;this.dados=u;return this;}};
  await rotas.get(k)({usuario:{id:uid,username:"demo"+uid},params,body,headers:{},sessao:{idHash:"sessao-"+uid}},res);return res;
 }
 const create=(limite,n)=>run("POST /chat/reunioes/nova/",1,{}, {titulo:"Teste de capacidade",limite:String(limite),convidados:Array.from({length:n},(_,i)=>String(i+2))});
 assert.equal((await create(50,100)).codigo,409);
 assert.equal((await create(100,1)).codigo,400);
 assert.equal((await create(60,60)).codigo,400,"60 exige configuração explícita");
 assert.equal((await create(80,80)).codigo,400,"80 exige configuração explícita");
 const small=await create(6,7);assert.equal(small.codigo,303);
 const smallId=small.dados.split("/").at(-2);
 const smallAct=(uid,acao,instancia="",dados={})=>run("POST /chat/reunioes/:sala/acao/",uid,{sala:smallId},{acao,instancia,dados:JSON.stringify(dados)});
 const smallInst=new Map();for(let uid=1;uid<=6;uid++){const x=await smallAct(uid,"entrar");assert.equal(x.codigo,200);assert.equal(x.dados.modo,"p2p");assert.equal(x.dados.credenciais,null);smallInst.set(uid,x.dados.instancia);}
 assert.equal((await smallAct(7,"entrar")).codigo,409);
 assert.equal(chamadas.length,0,"P2P não usa o adaptador SFU");
 const r=await create(50,80);assert.equal(r.codigo,303);
 const sala=r.dados.split("/").at(-2);
 assert.deepEqual(chamadas[0],["criar",sala,50,28800]);
 const act=(uid,acao,instancia="",dados={})=>run("POST /chat/reunioes/:sala/acao/",uid,{sala},{acao,instancia,dados:JSON.stringify(dados)});
 const inst=new Map();
 for(let uid=1;uid<=50;uid++){const a=await act(uid,"entrar");assert.equal(a.codigo,200);assert.equal(a.dados.modo,"sfu");assert.equal(a.dados.credenciais.token,"teste-"+uid);inst.set(uid,a.dados.instancia);}
 assert.equal((await act(51,"entrar")).codigo,409);assert.equal(chamadas.filter(c=>c[0]==="criar").length,1);
 assert.equal((await act(82,"entrar")).codigo,404);
 const poll=await act(1,"poll",inst.get(1),{boardVer:0});assert.equal(poll.dados.participantes.length,50);assert.ok(!Object.hasOwn(poll.dados,"board"));
 assert.equal((await act(2,"mutar",inst.get(2),{todos:true})).codigo,403);
 assert.equal((await act(1,"mutar",inst.get(1),{todos:true})).codigo,200);
 assert.equal(chamadas.find(c=>c[0]==="mute")[2].length,49);
 assert.equal((await act(2,"sinal",inst.get(2),{})).codigo,409);
 falhaFim=true;assert.equal((await act(1,"encerrar",inst.get(1))).codigo,503);assert.ok(eventos.some(a=>a[3]==="sala_midia_encerramento_falha"&&a[5]===sala&&a[6]===503));assert.equal((await act(2,"poll",inst.get(2))).codigo,200);falhaFim=false;
 assert.equal((await act(1,"encerrar",inst.get(1))).codigo,204);
 assert.equal((await act(2,"poll",inst.get(2))).codigo,404);
 const still=await smallAct(1,"poll",smallInst.get(1));assert.equal(still.codigo,200);assert.equal(still.dados.modo,"p2p");assert.equal(still.dados.participantes.length,6);
 const before=chamadas.length;assert.equal((await smallAct(1,"encerrar",smallInst.get(1))).codigo,204);assert.equal(chamadas.length,before,"Encerrar P2P não encerra mídia SFU");
 indisponivel=true;assert.equal((await create(7,6)).codigo,503,"SFU indisponível não cria uma sala mesh de sete");
 indisponivel=false;const seven=await create(7,7);assert.equal(seven.codigo,303);const sevenId=seven.dados.split("/").at(-2);
 const sevenAct=(uid,acao,instancia="")=>run("POST /chat/reunioes/:sala/acao/",uid,{sala:sevenId},{acao,instancia});
 const entrants=new Map();for(let uid=1;uid<=7;uid++){const x=await sevenAct(uid,"entrar");assert.equal(x.codigo,200);assert.equal(x.dados.modo,"sfu");assert.ok(x.dados.credenciais.token);entrants.set(uid,x.dados.instancia);}
 assert.equal((await sevenAct(8,"entrar")).codigo,409);assert.equal((await sevenAct(1,"encerrar",entrants.get(1))).codigo,204);
});


test("05.2.3: configuração estrita, limites agregados e P2P independente",()=>{
 assert.equal(configurarTetoSfu({}),50);for(const n of ["50","60","80"])assert.equal(configurarTetoSfu({MEET_SFU_ROOM_MAX:n}),Number(n));
 for(const n of ["81","0","80.0"," 80","100","abc"])assert.throws(()=>configurarTetoSfu({MEET_SFU_ROOM_MAX:n}),/MEET_SFU_ROOM_MAX/);
 const salas=new Map(),cap=criarCapacidadeMeet(salas,{sfu:true});const room=limite=>({limite,presentes:new Map(Array.from({length:limite},(_,i)=>[i,{fila:[]}]))});
 salas.set("p2p",room(6));salas.set("sfu",room(74));assert.equal(cap.vagaPresenca(room(7)),false);assert.equal(cap.estado().presentes,80);assert.equal(cap.estado().presentesP2P,6);assert.equal(cap.estado().presentesSFU,74);
 salas.clear();for(let i=0;i<6;i++)salas.set("p"+i,room(6));assert.equal(cap.vagaPresenca(room(6)),false);assert.equal(cap.vagaPresenca(room(7)),true);
});

for(const max of [60,80])test("05.2.3: "+max+" presenças SFU concorrentes, limites e liberação (adaptador simulado)",async()=>{
 const rotas=new Map(),app={use(){},get:(p,...h)=>{for(const route of [].concat(p))rotas.set("GET "+route,h.at(-1));},post:(p,...h)=>{for(const route of [].concat(p))rotas.set("POST "+route,h.at(-1));}};
 const chamadas=[],media={sdkFile:"teste",async criar(...a){chamadas.push(["criar",...a]);},async token(id,uid){await Promise.resolve();return {url:"ws://local",token:"teste-"+uid};},async silenciar(...a){chamadas.push(["mute",...a]);},async retirar(){},async encerrar(...a){chamadas.push(["fim",...a]);}};
 const banco={consultar:async()=>Array.from({length:105},(_,i)=>({id:i+2,username:"teste"+(i+2),pessoa:"Pessoa "+(i+2)})),executar:async()=>{},async transacao(fn){return fn(this);}};
 registrarReunioes(app,{banco,config:{debug:true,meetMaxSfuRoom:max,meetMaxParticipants:80},env:{},meetMedia:media});
 async function run(k,uid,params={},body={}){
  const res={codigo:200,dados:null,set(){return this;},status(n){this.codigo=n;return this;},json(d){this.dados=d;return this;},sendStatus(n){this.codigo=n;return this;},redirect(n,u){this.codigo=n;this.dados=u;return this;}};
  await rotas.get(k)({usuario:{id:uid,username:"demo"+uid},params,body,headers:{},sessao:{idHash:"sessao-"+uid}},res);return res;
 }
 const created=await run("POST /chat/reunioes/nova/",1,{}, {titulo:"Teste "+max,limite:String(max),convidados:Array.from({length:max},(_,i)=>String(i+2))});assert.equal(created.codigo,303);
 const sala=created.dados.split("/").at(-2),act=(uid,acao,instancia="",dados={})=>run("POST /chat/reunioes/:sala/acao/",uid,{sala},{acao,instancia,dados:JSON.stringify(dados)});
 assert.deepEqual(chamadas[0],["criar",sala,max,28800]);
 const host=await act(1,"entrar");assert.equal(host.codigo,200);
 const admissions=await Promise.all(Array.from({length:max},(_,i)=>act(i+2,"entrar")));
 assert.equal(admissions.filter(x=>x.codigo===200).length,max-1);assert.equal(admissions.filter(x=>x.codigo===409).length,1);
 assert.ok(admissions.filter(x=>x.codigo===200).every(x=>x.dados.modo==="sfu"&&x.dados.credenciais.token&&x.dados.iceServers.length===0));
 const denied=await act(105,"entrar");assert.equal(denied.codigo,404);
 const people=[{uid:1,instance:host.dados.instancia},...admissions.flatMap((x,i)=>x.codigo===200?[{uid:i+2,instance:x.dados.instancia}]:[])];
 const polls=await Promise.all(people.map(p=>act(p.uid,"poll",p.instance,{boardVer:0,chatVer:0})));
 assert.ok(polls.every(x=>x.codigo===200&&x.dados.participantes.length===max&&x.dados.sinais.length===0&&!Object.hasOwn(x.dados,"board")&&!Object.hasOwn(x.dados,"credenciais")));
 assert.equal((await act(1,"mutar",host.dados.instancia,{todos:true})).codigo,200);assert.equal(chamadas.find(x=>x[0]==="mute")[2].length,max-1);
 const exiting=people.at(-1);assert.equal((await act(exiting.uid,"sair",exiting.instance)).codigo,204);
 const rejected=admissions.findIndex(x=>x.codigo===409)+2;assert.equal((await act(rejected,"entrar")).codigo,200);
 assert.equal((await act(1,"encerrar",host.dados.instancia)).codigo,204);assert.equal((await act(1,"poll",host.dados.instancia)).codigo,404);
});
