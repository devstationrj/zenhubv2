import assert from "node:assert/strict";
import { test } from "node:test";
import { subir } from "./apoio-web.js";
import * as repo from "../backend/dominio/repositorio.js";
import { hojeNoFuso } from "../backend/dominio/tempo.js";

test("Google Agenda: OAuth individual, projeção idempotente e revogação, API simulada",async()=>{
 const config={clientId:"test-client-123456.apps.googleusercontent.com",clientSecret:"test-only",redirect:"https://zen.example/contas/perfil/google-agenda/callback/",key:Buffer.alloc(32,7),agendar:false};
 const app=await subir({config:{googleAgenda:config}}),original=globalThis.fetch;
 const calls=[],events=new Map(),scope="https://www.googleapis.com/auth/calendar.app.created";
 let created=0,revoked=0;
 globalThis.fetch=async(url,op={})=>{
  const u=new URL(url);calls.push([u.pathname,op.method]);
  if(u.hostname==="oauth2.googleapis.com"){
   if(u.pathname==="/revoke"){revoked++;return new Response("{}",{status:200});}
   assert.equal(op.body.get("client_id"),config.clientId);
   if(op.body.get("grant_type")==="authorization_code"){assert.ok(op.body.get("code_verifier"));return Response.json({access_token:"access-test",refresh_token:"refresh-test",scope});}
   assert.equal(op.body.get("refresh_token"),"refresh-test");return Response.json({access_token:"access-test"});
  }
  assert.equal(u.hostname,"www.googleapis.com");assert.equal(op.headers.Authorization,"Bearer access-test");
  if(u.pathname==="/calendar/v3/calendars"){created++;assert.equal(JSON.parse(op.body).summary,"Zen Plus");return Response.json({id:"private-test-calendar"});}
  const id=u.pathname.split("/").at(-1);
  if(op.method==="GET"&&id==="events")return Response.json({items:[...events].map(([id])=>({id,status:"confirmed"}))});
  if(op.method==="POST"){const v=JSON.parse(op.body);assert.ok(!events.has(v.id));events.set(v.id,v);return Response.json(v);}
  if(op.method==="PUT"){if(!events.has(id))return Response.json({error:{errors:[{reason:"notFound"}]}},{status:404});events.set(id,JSON.parse(op.body));return Response.json(events.get(id));}
  if(op.method==="DELETE"){events.delete(id);return new Response(null,{status:204});}
  throw Error("Unexpected endpoint");
 };
 try{
  await app.criarConta("ana","Marketing",{pessoa:"Ana"});
  await app.criarConta("bia","Marketing",{pessoa:"Bia"});
  const ana=app.navegador(),bia=app.navegador();
  await ana.entrar("ana");await bia.entrar("bia");const antes=await ana.get("/contas/perfil/");assert.match(antes.texto,/Conta Google não vinculada/);assert.match(antes.texto,/Vincular conta Google/);assert.match(antes.texto,/action="\/contas\/perfil\/google-agenda\/vincular\/"/);
  const rota="/contas/perfil/google-agenda/";
  assert.equal((await ana.post(rota+"vincular/",{},{comCsrf:false})).status,403);
  const inicio=await ana.post(rota+"vincular/",{});
  assert.equal(inicio.status,200);assert.equal(inicio.local,null);assert.match(inicio.cabecalhos.get("content-security-policy"),/form-action 'self'(?:;|$)/);assert.equal(inicio.cabecalhos.get("referrer-policy"),"no-referrer");assert.match(inicio.cabecalhos.get("cache-control"),/no-store/);const href=inicio.texto.match(/href="(https:\/\/accounts\.google\.com\/o\/oauth2\/v2\/auth\?[^"]+)" rel="noreferrer" data-google-agenda-autorizar/);assert.ok(href);const auth=new URL(href[1].replaceAll("&amp;","&"));assert.equal(auth.searchParams.get("scope"),scope);assert.equal(auth.searchParams.get("code_challenge_method"),"S256");
  const callback=rota+"callback/?code=mock&state="+auth.searchParams.get("state");
  assert.match((await bia.get(callback)).local,/google_agenda=falha/);
  assert.equal(created,0);
  assert.match((await ana.get(callback)).local,/google_agenda=vinculado/);
  assert.equal(created,1);assert.match((await ana.get(callback)).local,/google_agenda=falha/);
  const vinculado=await ana.get("/contas/perfil/");assert.match(vinculado.texto,/Conta vinculada/);assert.ok(!vinculado.texto.includes("Conta Google não vinculada"));
  const uid=(await app.banco.um("SELECT id FROM auth_user WHERE username='ana'")).id;
  const a=(await app.banco.um("SELECT id FROM core_responsavel WHERE nome='Ana'")).id,b=(await app.banco.um("SELECT id FROM core_responsavel WHERE nome='Bia'")).id;
  const row=await app.banco.um("SELECT * FROM core_google_agenda WHERE usuario_id=?",[uid]);assert.ok(!row.refresh_cifrado.includes("refresh-test"));
  const data=hojeNoFuso(app.config.fuso),evento=await repo.inserir(app.banco,"itemagenda",{titulo:"Privado de Ana",data,hora:"10:00",visibilidade:"pessoal",responsavel:a,observacoes:"SEGREDO INTERNO"});
  await repo.inserir(app.banco,"itemagenda",{titulo:"Privado de Bia",data,visibilidade:"pessoal",responsavel:b});
  assert.equal(await app.central.googleAgenda.sincronizar(uid),true);
  assert.equal(events.size,1);assert.equal([...events.values()][0].summary,"Privado de Ana");assert.equal([...events.values()][0].description,undefined);assert.deepEqual([...events.values()][0].reminders,{useDefault:false,overrides:[{method:"popup",minutes:15}]});
  const first=[...events.keys()][0];await app.central.googleAgenda.sincronizar(uid);assert.equal(events.size,1);assert.equal([...events.keys()][0],first);
  assert.equal((await app.central.googleAgenda.estado(uid)).exportados,1);
  assert.equal((await app.central.googleAgenda.estado(uid)).elegiveis,1);
  events.delete(first);await app.central.googleAgenda.sincronizar(uid,{verificar:true});assert.equal(events.size,1);const reparado=[...events.keys()][0];assert.notEqual(reparado,first);
  await repo.atualizar(app.banco,"itemagenda",evento,{titulo:"Horário alterado",hora:"12:00"});
  await app.central.googleAgenda.sincronizar(uid);assert.equal(events.get(reparado).summary,"Horário alterado");
  assert.equal(await app.central.googleAgenda.solicitar(uid),true);
  await app.central.googleAgenda.sincronizar(uid);assert.ok(calls.some(([path,method])=>path.endsWith("/events")&&method==="GET"));
  await repo.excluir(app.banco,"itemagenda",evento);await app.central.googleAgenda.sincronizar(uid);assert.equal(events.size,0);
  await ana.get("/contas/perfil/");assert.match((await ana.post(rota+"desvincular/",{})).local,/google_agenda=desvinculado/);assert.equal(revoked,1);assert.equal(await app.banco.um("SELECT * FROM core_google_agenda WHERE usuario_id=?",[uid]),undefined);
 }finally{globalThis.fetch=original;await app.encerrar();}
});
