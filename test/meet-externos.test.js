import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";
import { criarLobby,criarConviteExterno,hashConviteExterno } from "../backend/dominio/meet-externos.js";

test("convites: token aleatório, estado por reunião e sessão, expiração",()=>{
 const l=criarLobby(),a=criarConviteExterno(),b=criarConviteExterno();
 assert.notEqual(a.token,b.token);assert.equal(hashConviteExterno(a.token),a.hash);assert.equal(hashConviteExterno("invalido"),null);
 const x=l.solicitar({sala:"a",sessao:"s",nome:"Pessoa teste",expira:1000,tokenHash:a.hash,modo:"manual"},10);
 assert.ok(x.id<0);assert.equal(x.status,"espera");
 assert.equal(l.obter("b","s",11),null);assert.equal(l.obter("a","outra",11),null);
 assert.equal(l.decidir("a",b.hash,x.id,"aceito",11),false);
 assert.equal(l.decidir("a",a.hash,x.id,"aceito",11),true);
 assert.equal(l.obter("a","s",12).status,"aceito");
 l.invalidar("a");assert.equal(x.status,"recusado");assert.equal(l.obter("a","s",12),null);
 const y=l.solicitar({sala:"a",sessao:"s",nome:"Pessoa teste",expira:1000,tokenHash:b.hash,modo:"auto"},10);
 assert.equal(y.status,"aceito");assert.equal(l.obter("a","s",1000),null);
});

test("HTTP P2P: entrada externa, aprovação manual/automática, isolamento e limite de seis",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await s.criarConta("meet-host","Administracao",{superusuario:true});
 const outroId=await s.criarConta("meet-outro","Administracao",{superusuario:true});
 const a=s.navegador(),b=s.navegador(),g=s.navegador(),h=s.navegador();
 assert.ok([302,303].includes((await a.entrar("meet-host")).status));
 await b.entrar("meet-outro");
 assert.equal((await a.get("/chat/reunioes/")).status,200);
 assert.equal((await b.get("/chat/reunioes/")).status,200);
 const nova=await a.post("/chat/reunioes/nova/",{titulo:"Reunião P2P teste",convidados:String(outroId),modo:"agora"});
 assert.equal(nova.status,303,nova.texto.slice(0,350));const path=nova.local,sala=path.split("/").filter(Boolean).at(-1),externa="/meet/sala/"+sala+"/",admin=path+"externos/";
 const acao=(n,p,acao,dados={},instancia="")=>n.post(p+"acao/",{acao,dados:JSON.stringify(dados),instancia});
 assert.equal((await a.get(path)).status,200);
 assert.equal((await b.post(admin,{modo:"auto"})).status,404);
 assert.equal((await g.get(externa)).status,404);
 const link=async modo=>{
   const r=await a.post(admin,{modo});assert.equal(r.status,200);
   const m=/data-guest-link value="(\/meet\/entrar\/[A-Za-z0-9_-]{43}\/)" /.exec(r.texto);
   assert.ok(m,"link externo deve aparecer apenas após geração");return m[1];
 };
 const convite=await link("manual");
 assert.ok(!(await a.get(admin)).texto.includes(convite));
 assert.equal((await g.get(convite)).status,200);
 assert.equal((await g.post(convite,{nome:"Convidado teste"},{comCsrf:false})).status,403);
 assert.equal((await g.post(convite,{nome:"Convidado teste",empresa:"Empresa teste"})).status,303);
 assert.equal((await g.get(externa)).status,200);
 assert.equal(JSON.parse((await g.get(externa+"status/")).texto).status,"espera");
 assert.equal((await acao(g,externa,"entrar")).status,403);
 const ja=await acao(a,path,"entrar");assert.equal(ja.status,200);
 const ia=JSON.parse(ja.texto).instancia;
 const fila=JSON.parse((await a.get(admin+"fila/")).texto);
 const id=fila.convidados[0].id;assert.ok(id<0);
 assert.equal((await b.post(admin+"decidir/",{id:String(id),decisao:"aceito"})).status,404);
 assert.equal((await a.post(admin+"decidir/",{id:String(id),decisao:"aceito"})).status,200);
 assert.equal(JSON.parse((await g.get(externa+"status/")).texto).pronto,true);
 const tela=await g.get(externa);assert.equal(tela.status,200);assert.match(tela.texto,/data-external="1"/);assert.match(tela.texto,/name="usuario-id" content="-\d+"/);assert.ok(!tela.texto.includes("navtopo-conta"));
 const jg=await acao(g,externa,"entrar");assert.equal(jg.status,200);
 const ig=JSON.parse(jg.texto).instancia;
 assert.equal((await acao(g,externa,"encerrar",{},ig)).status,403);
 assert.equal((await acao(g,externa,"chat_reuniao",{texto:"Olá"},ig)).status,200);
 assert.equal((await acao(h,externa,"poll",{},ig)).status,403);
 assert.equal((await g.get("/sessao/status/")).status,401);
 assert.equal((await a.post(admin+"decidir/",{id:String(id),decisao:"remover"})).status,200);
 assert.equal((await acao(g,externa,"poll",{},ig)).status,403);
 assert.ok(!JSON.parse((await acao(a,path,"poll",{},ia)).texto).participantes.some(p=>p.id===id));
 const auto=await link("auto");assert.equal((await g.get(convite)).status,404);
 const guests=[];
 for(let i=0;i<6;i++){
   const n=s.navegador();assert.equal((await n.get(auto)).status,200);assert.equal((await n.post(auto,{nome:"Visitante "+i})).status,303);
   const r=await acao(n,externa,"entrar");assert.equal(r.status,i<5?200:409);guests.push(n);
 }
 assert.equal(JSON.parse((await acao(a,path,"poll",{},ia)).texto).participantes.length,6);
 assert.equal((await acao(a,path,"encerrar",{},ia)).status,204);
 assert.equal((await guests[0].get(auto)).status,404);
 assert.equal((await guests[0].get(externa+"status/")).status,404);
});
