import assert from "node:assert/strict";
import {test} from "node:test";
import {subir} from "./apoio-web.js";
import {aniversariosEntre,aniversarioValido} from "../backend/dominio/agenda-aniversarios.js";
import {eventosAgendaExportacao} from "../backend/dominio/agenda-exportacao.js";
import {processarLembretes} from "../backend/dominio/agenda-lembretes.js";
test("aniversários: perfil, autorização, recorrência, ausência de alerta, revogação",async()=>{
 const app=await subir({config:{appleAgendaOrigem:"https://zen.example"}});
 try{
  const ana=await app.criarConta("ana","Marketing",{pessoa:"Ana"}),bia=await app.criarConta("bia","Marketing",{pessoa:"Bia"});
  const a=app.navegador(),b=app.navegador();await a.entrar("ana");await b.entrar("bia");
  await a.get("/contas/perfil/");await b.get("/contas/perfil/");
  assert.equal(aniversarioValido(31,4),false);assert.equal(aniversarioValido(29,2),true);
  const rota="/contas/perfil/aniversario/";
  assert.match((await a.post(rota,{dia:"31",mes:"4",compartilhar:"1"})).local,/aniversario=erro/);
  assert.match((await a.post(rota,{dia:"29",mes:"2"})).local,/aniversario=salvo/);
  const proj=uid=>eventosAgendaExportacao(app.banco,uid,app.config.fuso);
  assert.ok((await proj(ana)).has("aniversario:"+ana));assert.ok(!(await proj(bia)).has("aniversario:"+ana));
  assert.match((await a.post(rota,{dia:"29",mes:"2",compartilhar:"1"})).local,/aniversario=salvo/);
  const e=(await proj(bia)).get("aniversario:"+ana);
  assert.equal(e.summary,"Aniversário de Ana");assert.equal(e.transparency,"transparent");assert.deepEqual(e.reminders,{useDefault:false,overrides:[]});assert.deepEqual(e.recurrence,["RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1"]);
  assert.deepEqual((await aniversariosEntre(app.banco,"2027-02-01","2028-03-01",{conta:bia})).map(x=>x.data),["2027-02-28","2028-02-29"]);
  const tela=await b.get("/agenda/?modo=pessoal&ver=mes&mes=2027-02");assert.match(tela.texto,/Aniversário de Ana/);
  assert.doesNotMatch(tela.texto,/data-cartao="aniversario-/);
  assert.equal(await processarLembretes({banco:app.banco,hub:app.hub,fuso:app.config.fuso}),0);
  await b.get("/contas/perfil/");await b.post("/contas/perfil/apple-agenda/ativar/",{consentimento:"1"});
  const perfil=await b.get("/contas/perfil/");const path=perfil.texto.match(/https:\/\/zen\.example(\/calendario\/assinatura\/[A-Za-z0-9_-]{43}\/zen-plus\.ics)/)[1];
  const ics=(await app.navegador().get(path)).texto;assert.match(ics,/RRULE:FREQ=YEARLY;BYMONTH=2;BYMONTHDAY=-1/);assert.match(ics,/TRANSP:TRANSPARENT/);assert.doesNotMatch(ics,/BEGIN:VALARM/);
  await a.get("/contas/perfil/");await a.post(rota,{dia:"29",mes:"2"});
  assert.ok(!(await proj(bia)).has("aniversario:"+ana));
  await a.post(rota,{dia:"",mes:""});assert.ok(!(await proj(ana)).has("aniversario:"+ana));
 }finally{await app.encerrar();}
});
