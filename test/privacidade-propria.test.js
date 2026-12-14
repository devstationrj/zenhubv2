import test from "node:test";
import assert from "node:assert/strict";
import {subir,SENHA} from "./apoio-web.js";

test("09.6: inventário e exportação próprios, reautenticação e minimização",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const id=await s.criarConta("priv-titular","Marketing",{pessoa:"Titular Teste",email:"titular@example.test"});
 const outro=await s.criarConta("priv-outro","Administracao",{pessoa:"Outro Teste",email:"outro@example.test",superusuario:true});
 const nav=s.navegador(),adm=s.navegador(),anon=s.navegador();
 assert.equal((await anon.get("/contas/privacidade/")).status,302);
 await nav.entrar("priv-titular");await adm.entrar("priv-outro");
 await s.banco.inserir("core_perfil_aniversario",{usuario_id:id,dia:5,mes:7,compartilhar:0},{retorno:null});
 await s.banco.inserir("core_apple_agenda",{usuario_id:id,nonce:"n".repeat(64),token_hash:"t".repeat(64)},{retorno:null});
 const r=await nav.get("/contas/privacidade/?conta="+outro);
 assert.equal(r.status,200);assert.match(r.texto,/titular@example.test/);assert.doesNotMatch(r.texto,/outro@example.test/);
 assert.equal((await nav.post("/contas/privacidade/",{senha:"incorreta"})).status,403);
 const exp=await nav.post("/contas/privacidade/?conta="+outro,{senha:SENHA,usuario_id:outro});
 assert.equal(exp.status,200);
 const dados=JSON.parse(exp.texto);assert.equal(dados.conta.usuario,"priv-titular");
 assert.equal(dados.conta.email,"titular@example.test");assert.equal(dados.aniversario.compartilhar,false);
 assert.equal(dados.integracoes.calendario_apple,true);
 assert.doesNotMatch(exp.texto,/outro@example.test|password|mfa_secret|token_hash|refresh_cifrado|nonce|tttttttt/);
 const da=JSON.parse((await adm.post("/contas/privacidade/",{senha:SENHA,usuario_id:id})).texto);
 assert.equal(da.conta.usuario,"priv-outro");
 assert.equal(da.integracoes.calendario_apple,false);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_auditoria WHERE evento=? AND usuario_id=?",["dados_proprios_exportados",id])).n),1);
});
