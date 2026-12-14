import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {subir,SENHA} from "./apoio-web.js";
import {exigeMfaInstitucional} from "../backend/web/mfa-institucional.js";
import {carregarUsuario} from "../backend/dominio/contas.js";
import {abrirSegredo,codigoTotp} from "../backend/dominio/mfa.js";

test("10.06: acesso privilegiado sem 2FA limitado ao cadastro; ativação libera acesso",async t=>{
 const key=randomBytes(32);
 // Servidor HTTP local sintético; guardião de configuração real tem testes próprios.
 const s=await subir({config:{ambiente:"prod",mfaKey:key,mfaPiloto:true}});t.after(()=>s.encerrar());
 const id=await s.criarConta("admin1006","Administracao",{superusuario:true});
 const n=s.navegador();await n.entrar("admin1006",SENHA);
 const bloqueio=await n.get("/administracao/");
 assert.equal(bloqueio.status,303);assert.equal(bloqueio.local,"/contas/2fa/");
 assert.equal((await n.get("/eventos/?assuntos=online")).status,403);
 assert.equal((await n.post("/administracao/",{})).status,403);
 const cadastro=await n.get("/contas/2fa/");
 assert.equal(cadastro.status,200);assert.match(cadastro.texto,/Seu acesso exige autenticação/);
 const iniciar=await n.post("/contas/2fa/iniciar/",{senha:SENHA});
 assert.equal(iniciar.status,303);
 const pending=await s.banco.um("SELECT segredo FROM core_mfa_pending WHERE usuario_id=?",[id]);
 assert.ok(pending);
 await n.get("/contas/2fa/");
 const segredo=abrirSegredo(pending.segredo,key,id);
 const ativar=await n.post("/contas/2fa/ativar/",{tipo:"ativar",codigo:codigoTotp(segredo,Math.floor(Date.now()/30000))});
 assert.equal(ativar.status,200);
 assert.equal(await exigeMfaInstitucional(s.banco,s.config,await carregarUsuario(s.banco,id)),false);
 assert.equal((await n.get("/administracao/")).status,200);
});
test("10.06: setor, delegações e suporte reavaliados sem promover cargos; HML inalterada",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const id=await s.criarConta("editor1006","Marketing");
 const usuario=await carregarUsuario(s.banco,id),prod={ambiente:"prod"};
 assert.equal(await exigeMfaInstitucional(s.banco,prod,usuario),false);
 await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor:"ti",papel:"gestor"},{retorno:null});
 assert.equal(await exigeMfaInstitucional(s.banco,prod,usuario),true);
 assert.equal(await exigeMfaInstitucional(s.banco,{ambiente:"hml"},usuario),false);
 await s.banco.executar("UPDATE core_corp_perfil SET papel='colaborador' WHERE usuario_id=?",[id]);
 assert.equal(await exigeMfaInstitucional(s.banco,prod,usuario),false);
 await s.banco.inserir("core_ti_acesso",{usuario_id:id,setor:"suporte"},{retorno:null});
 assert.equal(await exigeMfaInstitucional(s.banco,prod,usuario),true);
 await s.banco.executar("DELETE FROM core_ti_acesso WHERE usuario_id=?",[id]);
 assert.equal(await exigeMfaInstitucional(s.banco,prod,usuario),false);
});
