import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";

test("09.2: revogação administrativa exige permissão e confirmação, preserva senha e invalida credenciais",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await s.criarConta("admin-revogacao",null,{superusuario:true,pessoa:"Admin Revogação"});
 await s.criarConta("alvo-revogacao","Marketing",{pessoa:"Alvo Revogação"});
 await s.criarConta("outro-revogacao","Marketing",{pessoa:"Outro Revogação"});
 const admin=s.navegador(),alvo=s.navegador(),outro=s.navegador();
 await admin.entrar("admin-revogacao");await alvo.entrar("alvo-revogacao");await outro.entrar("outro-revogacao");
 const conta=()=>s.banco.um("SELECT * FROM auth_user WHERE username=?",["alvo-revogacao"]);
 const antes=await conta();
 const p=await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[antes.id]);
 const rota="/administracao/"+p.id+"/revogar-acessos/";
 assert.ok([403,404].includes((await outro.get(rota)).status));
 assert.ok([403,404].includes((await outro.post(rota,{confirmar:"1"})).status));
 assert.equal((await admin.get(rota)).status,200);
 assert.equal((await admin.post(rota,{})).status,400);
 assert.equal((await alvo.get("/sessao/status/")).status,200);
 assert.equal((await admin.post(rota,{confirmar:"1"})).status,303);
 assert.equal((await alvo.get("/sessao/status/")).status,401);
 assert.equal((await outro.get("/sessao/status/")).status,200);
 const depois=await conta();
 assert.equal(depois.password,antes.password);assert.equal(depois.mfa_secret,antes.mfa_secret);
 assert.equal(Number(depois.versao_passe),Number(antes.versao_passe)+1);
 assert.equal(Boolean(depois.is_active),true);
 await alvo.entrar("alvo-revogacao");assert.equal((await alvo.get("/sessao/status/")).status,200);
});
