import test from "node:test";
import assert from "node:assert/strict";
import { registrarReunioes } from "../backend/web/visoes/reunioes.js";
test("P2P: 80 convidados, 6 vagas simultâneas e máximo de 100 pessoas na lista",async()=>{
 const routes=new Map(),app={use:(handler)=>{assert.equal(typeof handler,"function");assert.equal(handler.length,4);},get:(p,...h)=>{for(const route of [].concat(p))routes.set("GET "+route,h.at(-1));},post:(p,...h)=>{for(const route of [].concat(p))routes.set("POST "+route,h.at(-1));}};
 const agendas=new Map(),convites=new Map(),equipes=new Set();
 const pessoas=Array.from({length:110},(_,i)=>({id:i+1,username:"teste"+(i+1),pessoa:"Pessoa "+(i+1)}));
 const banco={consultar:async(sql,p)=>sql.includes("SELECT usuario_id FROM core_meet_convite")?[...(convites.get(p[0])||[])].map(usuario_id=>({usuario_id})):pessoas.filter(x=>x.id!==p?.[0]),
 async um(sql,p){return agendas.has(p[0])&&convites.get(p[0])?.has(p[1])?agendas.get(p[0]):null;},
 async executar(sql,p){if(sql.includes("INSERT INTO core_meet_agenda")){const [id,titulo,host_id,inicio,fim,limite]=p;agendas.set(id,{id,titulo,host_id,inicio,fim,limite,encerrada:0});}else if(sql.includes("INSERT INTO core_meet_convite")){if(!convites.has(p[0]))convites.set(p[0],new Set());convites.get(p[0]).add(p[1]);}else if(sql.includes("INSERT INTO core_meet_equipe"))equipes.add(p[0]);},async transacao(fn){return fn(this);}};
 registrarReunioes(app,{banco,config:{debug:true,meetMaxRooms:12,meetMaxParticipants:36},env:{}});
 const base="/chat/reunioes/";
 async function run(path,uid,body,params={}){const res={code:200,data:null,set(){return this;},status(n){this.code=n;return this;},json(d){this.data=d;return this;},redirect(n,d){this.code=n;this.data=d;return this;},sendStatus(n){this.code=n;return this;}};await routes.get("POST "+base+path)({usuario:{id:uid,username:"teste"+uid},body,params,headers:{},sessao:{idHash:"sessao-"+uid}},res);return res;}
 const create=n=>run("nova/",1,{titulo:"Geral",modo:"agora",convidados:Array.from({length:n},(_,i)=>String(i+2))});
 assert.equal((await create(100)).code,409);
 assert.equal((await run("nova/",1,{titulo:"Sem provedor",modo:"agora",limite:"7",convidados:"2"})).code,503);
 assert.equal(agendas.size,0,"Não existe downgrade silencioso para P2P");
 const res=await create(80);assert.equal(res.code,303);
 const id=res.data.split("/").at(-2);assert.equal(convites.get(id).size,81);assert.equal(agendas.get(id).limite,6);assert.ok(equipes.has(id));
 const enter=uid=>run(":sala/acao/",uid,{acao:"entrar"},{sala:id});
 for(let uid=1;uid<=6;uid++)assert.equal((await enter(uid)).code,200);
 assert.equal((await enter(7)).code,409);
 assert.equal((await enter(82)).code,404);
 const scheduled=await run("nova/",1,{titulo:"Futura",modo:"agendar",inicio:new Date(Date.now()+86400000-10800000).toISOString().slice(0,16),convidados:Array.from({length:80},(_,i)=>String(i+2))});
 assert.equal(scheduled.code,303);assert.equal([...convites.values()].at(-1).size,81);
});
