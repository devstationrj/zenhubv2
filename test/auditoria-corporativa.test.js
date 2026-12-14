import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {registrarAuditoriaPersistente,consultarAuditoria} from "../backend/web/auditoria.js";

test("09.4: auditoria persistente mínima, filtros, acesso restrito e paginação",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const id=await s.criarConta("audit-super","Administracao",{superusuario:true,pessoa:"Audit Super"});
 const alvo=await s.criarConta("audit-alvo","Marketing",{pessoa:"Audit Alvo"});
 const admin=await s.criarConta("audit-admin","Administracao",{pessoa:"Audit Admin"});
 const a=s.navegador(),b=s.navegador(),c=s.navegador();
 for(const [nav,login] of [[a,"audit-super"],[b,"audit-alvo"],[c,"audit-admin"]]){await nav.entrar(login);await nav.get("/");}
 assert.equal((await b.get("/administracao/auditoria/")).status,403);
 assert.equal((await c.get("/administracao/auditoria/")).status,403);
 assert.equal((await a.get("/administracao/auditoria/?categoria=invalida")).status,400);
 const p=await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[alvo]);
 assert.equal((await a.post("/administracao/"+p.id+"/acesso/",{acao:"bloquear"})).status,302);
 const row=await s.banco.um("SELECT * FROM core_auditoria WHERE evento=? AND usuario_id=? AND alvo_id=?",["acesso_bloqueado",id,alvo]);
 assert.ok(row);assert.ok(row.criado_em);assert.ok(!("password" in row));
 assert.equal((await a.get("/administracao/auditoria/?categoria=administracao")).status,200);
 const log={log(){},error(){assert.fail("falha de auditoria");}};
 for(let i=0;i<51;i++)await registrarAuditoriaPersistente(s.banco,log,"chamados","permissao_ti_concedida",admin,alvo);
 const primeira=await consultarAuditoria(s.banco,"chamados");assert.equal(primeira.registros.length,50);assert.ok(primeira.proximo);
 const segunda=await consultarAuditoria(s.banco,"chamados",String(primeira.proximo));assert.equal(segunda.registros.length,1);
 await registrarAuditoriaPersistente(s.banco,log,"chamados","segredo: token",admin,alvo);
 assert.equal((await consultarAuditoria(s.banco,"chamados",String(primeira.proximo))).registros.length,1);
});
