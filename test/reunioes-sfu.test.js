import test from "node:test";
import assert from "node:assert/strict";
import { registrarReunioes } from "../backend/web/visoes/reunioes.js";

test("SFU: capacidade configurável, tokens apenas por convite e moderação no servidor",async()=>{
 const rotas=new Map(),app={use:(handler)=>{assert.equal(typeof handler,"function");assert.equal(handler.length,4);},get:(p,...h)=>{for(const route of [].concat(p))rotas.set("GET "+route,h.at(-1));},post:(p,...h)=>{for(const route of [].concat(p))rotas.set("POST "+route,h.at(-1));}};
 const chamadas=[];
 let indisponivel=false;const media={sdkFile:"teste",criar:async(...a)=>{if(indisponivel)throw Error("SFU offline");chamadas.push(["criar",...a]);},token:async(id,uid)=>({url:"ws://local",token:"teste-"+uid}),silenciar:async(...a)=>chamadas.push(["mute",...a]),retirar:async()=>{},encerrar:async(...a)=>chamadas.push(["fim",...a])};
 // Banco sintético para o diretório nativo, sem credenciais ou SDK.
 const banco={consultar:async()=>Array.from({length:105},(_,i)=>({id:i+2,username:"teste"+(i+2),pessoa:"Pessoa "+(i+2)})),executar:async()=>{},async transacao(fn){return fn(this);}};
 registrarReunioes(app,{banco,config:{debug:true,meetMaxRooms:12,meetMaxParticipants:80},env:{},meetMedia:media});
 async function run(k,uid,params={},body={}){
  const res={codigo:200,dados:null,set(){return this;},status(n){this.codigo=n;return this;},json(d){this.dados=d;return this;},sendStatus(n){this.codigo=n;return this;},redirect(n,u){this.codigo=n;this.dados=u;return this;}};
  await rotas.get(k)({usuario:{id:uid,username:"demo"+uid},params,body,headers:{},sessao:{idHash:"sessao-"+uid}},res);return res;
 }
 const create=(limite,n)=>run("POST /chat/reunioes/nova/",1,{}, {titulo:"Teste de capacidade",limite:String(limite),convidados:Array.from({length:n},(_,i)=>String(i+2))});
 assert.equal((await create(50,100)).codigo,409);
 assert.equal((await create(100,1)).codigo,400);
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
