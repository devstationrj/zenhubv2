import assert from "node:assert/strict";
import {test} from "node:test";
import {subir} from "./apoio-web.js";
import {guardarReuniao} from "../backend/dominio/agenda-reunioes.js";
import {eventosAgendaExportacao} from "../backend/dominio/agenda-exportacao.js";
import {processarLembretes} from "../backend/dominio/agenda-lembretes.js";
import {hojeNoFuso,somarDias} from "../backend/dominio/tempo.js";
import * as repo from "../backend/dominio/repositorio.js";
import {randomUUID} from "node:crypto";

test("lembretes de agenda: consentimento, configuração, deduplicação e dia inteiro",async()=>{
 const app=await subir();
 try{
  const ana=await app.criarConta("ana","Marketing",{pessoa:"Ana"}),bia=await app.criarConta("bia","Marketing",{pessoa:"Bia"});
  const nav=app.navegador();await nav.entrar("bia");await nav.get("/contas/perfil/");
  const id=randomUUID(),agora=Date.now(),inicio=agora+10*60000;
  await app.banco.transacao(tx=>guardarReuniao(tx,{id,titulo:"Workshop próximo",host:ana,inicio,fim:inicio+3600000,limite:5,ids:[ana,bia]}));
  const rodar=now=>processarLembretes({banco:app.banco,hub:app.hub,fuso:app.config.fuso,agora:now});
  assert.equal(await rodar(agora),1);
  assert.equal(await rodar(agora),0,"não repete");
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_notificacao WHERE usuario_id=?",[bia])).n,0,"pendente não recebe");
  assert.equal((await nav.post("/agenda/convites/responder/",{origem:"reuniao",id,estado:"aceito"})).status,303);
  assert.equal((await nav.post("/contas/perfil/lembretes-agenda/",{minutos:"5"})).status,303);
  assert.deepEqual((await eventosAgendaExportacao(app.banco,bia,app.config.fuso)).get("reuniao:"+id).reminders.overrides,[{method:"popup",minutes:5}]);
  assert.equal(await rodar(agora),0);
  assert.equal(await rodar(agora+6*60000),1);
  assert.equal(await rodar(agora+7*60000),0);
  assert.equal((await nav.post("/contas/perfil/lembretes-agenda/",{minutos:"0"})).status,303);
  assert.deepEqual((await eventosAgendaExportacao(app.banco,bia,app.config.fuso)).get("reuniao:"+id).reminders.overrides,[]);
  const p=(await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[ana])).id;
  const data=somarDias(hojeNoFuso(app.config.fuso),1);
  const item=await repo.inserir(app.banco,"itemagenda",{titulo:"Evento dia inteiro",data,visibilidade:"pessoal",responsavel:p});
  const e=(await eventosAgendaExportacao(app.banco,ana,app.config.fuso)).get("agenda:"+item);
  assert.equal(e.reminders.overrides[0].minutes,900);
  const devido=Date.parse(data+"T00:00:00-03:00")-900*60000;
  assert.equal(await rodar(devido),1);
  assert.equal(await rodar(devido),0);
 }finally{await app.encerrar();}
});
