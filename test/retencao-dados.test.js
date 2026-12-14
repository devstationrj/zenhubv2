import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {limparCredenciaisExpiradas,preverRetencao} from "../backend/dominio/retencao.js";
import {instanteParaBanco} from "../backend/dominio/tempo.js";

test("09.5: elimina somente credenciais expiradas e simula auditoria sem excluir",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const aId=await s.criarConta("ret-super","Administracao",{superusuario:true});
 const bId=await s.criarConta("ret-colab","Marketing");
 const a=s.navegador(),b=s.navegador();await a.entrar("ret-super");await b.entrar("ret-colab");
 const agora=Date.now(),passado=agora-60000,futuro=agora+3600000;
 for(const [id,expira,suf] of [[aId,futuro,"a"],[bId,passado,"b"]]){
  const sessao=await s.banco.um("SELECT id_hash FROM sessoes WHERE usuario_id=?",[id]);
  assert.ok(sessao);
  await s.banco.executar("UPDATE sessoes SET expira_em=? WHERE id_hash=?",[instanteParaBanco(new Date(expira)),sessao.id_hash]);
  await s.banco.inserir("core_mfa_pending",{sessao_id:sessao.id_hash,usuario_id:id,tipo:"login",prova:suf.repeat(64),expira},{retorno:null});
  await s.banco.inserir("core_dispositivo_confiavel",{id_hash:suf.repeat(64),usuario_id:id,dispositivo:"Teste",criado:passado,ultimo:passado,expira,prova:suf.repeat(64)},{retorno:null});
  await s.banco.inserir("core_google_agenda_oauth",{usuario_id:id,sessao_hash:sessao.id_hash,state_hash:suf.repeat(64),verifier:"teste",expira},{retorno:null});
 }
 await s.banco.inserir("core_auditoria",{categoria:"acesso",evento:"entrada",usuario_id:bId,alvo_id:null,criado_em:new Date(agora-400*86400000).toISOString()});
 const antes=await preverRetencao(s.banco,365,agora);
 assert.equal(antes.auditoria,1);assert.deepEqual(antes.expirados.map(x=>x.total),[1,1,1,1]);
 const resultado=await limparCredenciaisExpiradas(s.banco,agora);
 assert.deepEqual(Object.values(resultado),[1,1,1,1]);
 for(const tabela of ["sessoes","core_mfa_pending","core_dispositivo_confiavel","core_google_agenda_oauth"]){
  const r=await s.banco.consultar("SELECT usuario_id FROM "+tabela);
  assert.deepEqual(r.map(x=>Number(x.usuario_id)),[aId]);
 }
 assert.equal((await preverRetencao(s.banco,365,agora)).auditoria,1);
 assert.deepEqual(Object.values(await limparCredenciaisExpiradas(s.banco,agora)),[0,0,0,0]);
});

test("09.5: simulação restrita, somente leitura e prazo validado",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await s.criarConta("ret-admin","Administracao",{superusuario:true});
 await s.criarConta("ret-comum","Marketing");
 const a=s.navegador(),b=s.navegador();await a.entrar("ret-admin");await b.entrar("ret-comum");
 assert.equal((await b.get("/administracao/retencao/")).status,403);
 assert.equal((await a.get("/administracao/retencao/?dias=1")).status,400);
 const r=await a.get("/administracao/retencao/?dias=180");
 assert.equal(r.status,200);assert.match(r.texto,/Simulação de retenção/);
});
