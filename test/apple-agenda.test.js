import assert from "node:assert/strict";
import {test} from "node:test";
import {subir} from "./apoio-web.js";
import * as repo from "../backend/dominio/repositorio.js";
import {hojeNoFuso} from "../backend/dominio/tempo.js";

test("assinatura Apple: consentimento, privacidade, formato ICS, atualização e revogação",async()=>{
 const app=await subir({config:{appleAgendaOrigem:"https://zen.example"}});
 try{
  await app.criarConta("ana","Marketing",{pessoa:"Ana"});
  await app.criarConta("bia","Marketing",{pessoa:"Bia"});
  const ana=app.navegador(),anon=app.navegador();
  await ana.entrar("ana");await ana.get("/contas/perfil/");
  const rota="/contas/perfil/apple-agenda/";
  assert.equal((await ana.post(rota+"ativar/",{})).status,403);
  assert.equal((await ana.post(rota+"ativar/",{consentimento:"1"})).status,303);
  const tela=await ana.get("/contas/perfil/");
  assert.match(tela.texto,/class="[^"]*pagina-perfil[^"]*"/);
  assert.ok(!tela.texto.includes('pagina-perfil<section'));
  assert.ok(tela.texto.indexOf('class="perfil-integracoes"')>tela.texto.indexOf('class="perfil-form"'));
  const match=tela.texto.match(/https:\/\/zen\.example(\/calendario\/assinatura\/[A-Za-z0-9_-]{43}\/zen-plus\.ics)/);
  assert.ok(match);const path=match[1];
  const p=await app.banco.um("SELECT id FROM core_responsavel WHERE nome='Ana'"),b=await app.banco.um("SELECT id FROM core_responsavel WHERE nome='Bia'");
  const data=hojeNoFuso(app.config.fuso);
  const id=await repo.inserir(app.banco,"itemagenda",{titulo:"Reunião, teste; é",data,hora:"10:00",visibilidade:"pessoal",responsavel:p.id,observacoes:"SIGILO INTERNO"});
  await repo.inserir(app.banco,"itemagenda",{titulo:"Não exportar Bia",data,visibilidade:"pessoal",responsavel:b.id});
  const r=await anon.get(path);assert.equal(r.status,200);assert.match(r.texto,/BEGIN:VCALENDAR\r\n/);assert.ok(r.texto.includes("SUMMARY:Reunião\\, teste\\; é"));assert.ok(!r.texto.includes("SIGILO INTERNO"));assert.ok(!r.texto.includes("Não exportar Bia"));assert.match(r.texto,/DTSTART:\d{8}T130000Z/);assert.match(r.texto,/BEGIN:VALARM\r\nTRIGGER:-PT15M\r\nACTION:DISPLAY/);
  const uid=r.texto.match(/UID:([^\r]+)/)[1];
  await repo.atualizar(app.banco,"itemagenda",id,{titulo:"Atualizado",hora:"12:00"});
  const atualizado=await anon.get(path);assert.ok(atualizado.texto.includes("UID:"+uid));assert.ok(atualizado.texto.includes("SUMMARY:Atualizado"));
  await repo.excluir(app.banco,"itemagenda",id);assert.ok(!(await anon.get(path)).texto.includes("SUMMARY:Atualizado"));
  assert.equal((await anon.get("/calendario/assinatura/"+"A".repeat(43)+"/zen-plus.ics")).status,404);
  await ana.get("/contas/perfil/");assert.equal((await ana.post(rota+"revogar/",{})).status,303);
  assert.equal((await anon.get(path)).status,404);
  await ana.get("/contas/perfil/");await ana.post(rota+"ativar/",{consentimento:"1"});
  assert.equal((await anon.get(path)).status,404);
 }finally{await app.encerrar();}
});
