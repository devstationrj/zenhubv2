import assert from "node:assert/strict";
import {test} from "node:test";
import {subir} from "./apoio-web.js";
import * as repo from "../backend/dominio/repositorio.js";
import {guardarReuniao} from "../backend/dominio/agenda-reunioes.js";
import {eventosAgendaExportacao} from "../backend/dominio/agenda-exportacao.js";
import {hojeNoFuso} from "../backend/dominio/tempo.js";
import {randomUUID} from "node:crypto";
test("convites: aceite individual, recusa, ACL, agenda pessoal e projeção Google/Apple",async()=>{
 const app=await subir();
 try{
  const ana=await app.criarConta("ana","Marketing",{pessoa:"Ana"}),bia=await app.criarConta("bia","Marketing",{pessoa:"Bia"}),caio=await app.criarConta("caio","Marketing",{pessoa:"Caio"});
  const p=(await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[ana])).id;
  const data=hojeNoFuso(app.config.fuso),item=await repo.inserir(app.banco,"itemagenda",{titulo:"Workshop da Ana",data,tipo:"workshop",visibilidade:"grupo",colaboradores:[bia],responsavel:p});
  const id=randomUUID();
  await app.banco.transacao(tx=>guardarReuniao(tx,{id,titulo:"Reunião da Ana",host:ana,inicio:Date.now()+86400000,fim:Date.now()+90000000,limite:5,ids:[ana,bia]}));
  const nav=app.navegador(),outro=app.navegador();await nav.entrar("bia");await outro.entrar("caio");
  const proj=uid=>eventosAgendaExportacao(app.banco,uid,app.config.fuso);
  assert.equal((await proj(ana)).size,2);assert.equal((await proj(bia)).size,0);
  assert.match((await nav.get("/agenda/convites/")).texto,/Workshop da Ana/);
  assert.match((await nav.get("/agenda/convites/")).texto,/Reunião da Ana/);
  assert.doesNotMatch((await nav.get("/agenda/?modo=pessoal&ver=lista")).texto,/Workshop da Ana|Reunião da Ana/);
  assert.doesNotMatch((await outro.get("/agenda/convites/")).texto,/Workshop da Ana|Reunião da Ana/);
  const responder=(n,origem,id,estado)=>n.post("/agenda/convites/responder/",{origem,id,estado});
  assert.equal((await responder(outro,"item",item,"aceito")).status,404);
  assert.equal((await responder(outro,"reuniao",id,"aceito")).status,404);
  assert.equal((await responder(nav,"item",item,"aceito")).status,303);
  assert.equal((await responder(nav,"reuniao",id,"aceito")).status,303);
  assert.equal((await proj(bia)).size,2);
  assert.match((await nav.get("/agenda/?modo=pessoal&ver=lista")).texto,/Workshop da Ana/);
  assert.match((await nav.get("/agenda/?modo=pessoal&ver=lista")).texto,/Reunião da Ana/);
  assert.equal((await responder(nav,"item",item,"recusado")).status,303);
  assert.equal((await responder(nav,"reuniao",id,"recusado")).status,303);
  assert.equal((await proj(bia)).size,0);assert.equal((await proj(ana)).size,2);
  assert.equal((await responder(nav,"item",item,"aceito")).status,303);
  await repo.atualizar(app.banco,"itemagenda",item,{visibilidade:"pessoal",colaboradores:[]});
  assert.equal((await proj(bia)).size,0);
 }finally{await app.encerrar();}
});
