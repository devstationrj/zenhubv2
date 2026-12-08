import test from "node:test";
import assert from "node:assert/strict";
import { registrarReunioes } from "../backend/web/visoes/reunioes.js";

test("reunião agendada permanece no banco e chamada privada exige convite",async()=>{
 const rotas=new Map(),agendadas=new Map(),invites=new Map();
 const pessoas=[{id:1,username:"ana",pessoa:"Ana"},{id:2,username:"bia",pessoa:"Bia"},{id:3,username:"caio",pessoa:"Caio"}];
 const banco={
  async consultar(sql,p){if(sql.includes("core_meet_convite")&&sql.includes("SELECT usuario_id"))return [...(invites.get(p[0])||[])].map(usuario_id=>({usuario_id}));
   if(sql.includes("core_meet_agenda"))return [...agendadas.values()].filter(a=>!a.encerrada&&invites.get(a.id)?.has(p[0])&&a.fim>p[1]);
   if(sql.includes("SELECT usuario_id FROM core_conversamembro"))return [{usuario_id:1},{usuario_id:2}];
   if(sql.includes("auth_user"))return pessoas.filter(x=>!sql.includes("u.id <>")||x.id!==p?.[0]);return [];},
  async um(sql,p){if(sql.includes("core_meet_agenda")){const a=agendadas.get(p[0]);return a&&!a.encerrada&&invites.get(p[0])?.has(p[1])?a:null;}
   if(sql.includes("FROM core_conversa c"))return p[0]===7?{id:7,tipo:"direta"}:null;
   if(sql.includes("FROM core_conversa WHERE"))return p[0]===7?{id:7,tipo:"direta"}:null;
   if(sql.includes("FROM core_conversamembro"))return [1,2].includes(p[1])?{id:1}:null;
   return null;},
  async executar(sql,p){if(sql.includes("INSERT INTO core_meet_agenda")){const [id,titulo,host_id,inicio,fim,limite]=p;agendadas.set(id,{id,titulo,host_id,inicio,fim,limite,encerrada:0});}
   if(sql.includes("INSERT INTO core_meet_convite")){if(!invites.has(p[0]))invites.set(p[0],new Set());invites.get(p[0]).add(p[1]);}
   if(sql.includes("UPDATE core_meet_agenda"))agendadas.get(p[0]).encerrada=1;},
  async transacao(f){return f(this);}
 };
 const mediaCalls=[];const media={sdkFile:"teste",criar:async(...args)=>mediaCalls.push(["criar",...args]),token:async(...args)=>{mediaCalls.push(["token",...args]);return {token:"teste"};},retirar:async()=>mediaCalls.push(["retirar"]),encerrar:async()=>mediaCalls.push(["encerrar"]),silenciar:async()=>mediaCalls.push(["mute"])};
 const app={use:(handler)=>{assert.equal(typeof handler,"function");assert.equal(handler.length,4);},get:(p,...h)=>{for(const route of [].concat(p))rotas.set("GET "+route,h.at(-1));},post:(p,...h)=>{for(const route of [].concat(p))rotas.set("POST "+route,h.at(-1));}};
 registrarReunioes(app,{banco,config:{debug:true,meetMaxRooms:12,meetMaxParticipants:36},env:{},meetMedia:media});
 const base="/chat/reunioes/";
 async function run(k,uid,body={},params={},query={}){const res={codigo:200,dados:null,status(n){this.codigo=n;return this;},json(d){this.dados=d;return this;},sendStatus(n){this.codigo=n;return this;},redirect(n,u){this.codigo=n;this.dados=u;return this;},renderizar(p,d){this.dados=d;return this;}};await rotas.get(k)({usuario:{id:uid,username:pessoas[uid-1].username},body,params,query,headers:{},path:k.split(" ")[1].replace(":sala",params.sala||""),sessao:{idHash:"sessao-"+uid}},res);return res;}
 const inicio=new Date(Date.now()+86400000-10800000).toISOString().slice(0,16);
 assert.equal((await run("POST "+base+"nova/",1,{titulo:"Planejamento",inicio,duracao:"60",convidados:"2"})).codigo,303);
 const id=[...agendadas.keys()][0];assert.ok(id);assert.deepEqual([...invites.get(id)],[1,2]);
 registrarReunioes(app,{banco,config:{debug:true,meetMaxRooms:12,meetMaxParticipants:36},env:{},meetMedia:media});
 const future=await run("GET "+base+":sala/",2,{}, {sala:id});assert.equal(future.dados.disponivel,false);assert.equal(future.dados.modo_sfu,false);
 assert.equal((await run("GET "+base+":sala/",3,{}, {sala:id})).codigo,404);
 assert.equal((await run("POST "+base+":sala/acao/",2,{acao:"entrar"}, {sala:id})).codigo,409);
 assert.equal((await run("POST "+base+"cancelar/",2,{sala:id})).codigo,404);
 assert.equal((await run("POST "+base+"cancelar/",1,{sala:id})).codigo,303);
 assert.equal(agendadas.get(id).encerrada,1);
 const ligacao=await run("POST /chat/chamadas/ligar/",1,{conversa:"7",modo:"audio"});assert.equal(ligacao.codigo,303);assert.match(ligacao.dados,/^\/chat\/chamadas\//);
 const sala=ligacao.dados.split("/").at(-2);
 assert.equal((await run("GET /chat/chamadas/recebidas/",2)).dados.convites[0].id,sala);
 assert.equal((await run("GET /chat/chamadas/recebidas/",3)).dados.convites.length,0);
 assert.equal((await run("POST "+base+":sala/acao/",3,{acao:"entrar"},{sala})).codigo,404);
 const a=await run("POST "+base+":sala/acao/",1,{acao:"entrar"},{sala});
 const b=await run("POST "+base+":sala/acao/",2,{acao:"entrar"},{sala});
 assert.equal(a.codigo,200);assert.equal(b.codigo,200);assert.equal(a.dados.modo,"p2p");assert.equal(b.dados.modo,"p2p");assert.equal(a.dados.credenciais,null);assert.equal(b.dados.credenciais,null);assert.equal((await run("GET /chat/chamadas/:sala/",2,{}, {sala})).dados.modo_sfu,false);assert.equal(b.dados.chamada,"aceita");assert.equal(b.dados.limite,2);assert.equal(b.dados.chamadaModo,"audio");assert.equal(agendadas.size,1,"Chamada não entra na agenda");
 assert.equal((await run("POST "+base+":sala/acao/",1,{acao:"rec_pedir",instancia:a.dados.instancia},{sala})).codigo,403);
 assert.equal((await run("POST "+base+":sala/acao/",2,{acao:"sair",instancia:b.dados.instancia},{sala})).codigo,204);
 assert.equal((await run("POST "+base+":sala/acao/",1,{acao:"poll",instancia:a.dados.instancia},{sala})).codigo,404);
 assert.deepEqual(mediaCalls,[],"Chamadas e reuniões pequenas não acionam SFU disponível");
 const ag=await run("POST "+base+"nova/",1,{titulo:"Agendada SFU",inicio,duracao:"240",limite:"7",convidados:"2"});assert.equal(ag.codigo,303);
 const sf=[...agendadas.values()].find(x=>x.titulo==="Agendada SFU");assert.equal(sf.limite,7);assert.equal(mediaCalls.length,0,"Agendar não provisiona mídia");
 sf.inicio=Date.now()-1000;sf.fim=Date.now()+3600000;
 registrarReunioes(app,{banco,config:{debug:true,meetMaxRooms:12,meetMaxParticipants:36},env:{},meetMedia:media});
 const sfuPage=await run("GET "+base+":sala/",1,{}, {sala:sf.id});assert.equal(sfuPage.dados.modo_sfu,true);
 const connected=await run("POST "+base+":sala/acao/",1,{acao:"entrar"},{sala:sf.id});assert.equal(connected.codigo,200);assert.equal(connected.dados.modo,"sfu");assert.ok(connected.dados.credenciais.token);assert.equal(mediaCalls.filter(x=>x[0]==="criar").length,1);
 registrarReunioes(app,{banco,config:{debug:true,meetMaxRooms:12,meetMaxParticipants:36},env:{}});
 assert.equal((await run("POST "+base+":sala/acao/",1,{acao:"entrar"},{sala:sf.id})).codigo,503,"Sala SFU persistida não vira P2P após restart sem provedor");
});
