import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
test("06.6/06.7: aprovação separada, bloqueio e próxima etapa com escopo",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const contas={};
 for(const [login,setor,papel] of [["autor","cac","colaborador"],["gestor","cac","gestor"],["cad","cadastro","colaborador"],["fin","financeiro","colaborador"]]){
  const id=await s.criarConta(login,"Marketing",{pessoa:login});
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  const nav=s.navegador();await nav.entrar(login);await nav.get("/trabalho/");contas[login]=nav;
 }
 const {autor,gestor,cad,fin}=contas;
 const r=await autor.post("/trabalho/nova/",{destino:"cadastro",titulo:"Solicitação de teste",descricao:"Conferência interna de referência fictícia.",categoria:"Conferência",prioridade:"normal",exige_aprovacao:"1",meta_prazo:"1"});
 assert.equal(r.status,303);const p=r.local,acao=p+"atualizar/";
 assert.equal((await cad.post(acao,{acao:"estado",versao:"1",estado:"execucao",mensagem:"Teste"})).status,409);
 assert.equal((await autor.post(acao,{acao:"aprovar",mensagem:"Autoaprovação"})).status,403);
 assert.equal((await fin.get(p)).status,404);
 assert.match((await gestor.get("/trabalho/?aba=aprovacoes")).texto,/Solicitação de teste/);
 assert.match((await gestor.get("/meu-dia/")).texto,/Aprovações a decidir/);
 assert.equal((await gestor.post(acao,{acao:"aprovar",mensagem:"Sem CSRF"},{comCsrf:false})).status,403);
 assert.equal((await gestor.post(acao,{acao:"aprovar",mensagem:"Autorização de teste"})).status,303);
 assert.equal((await cad.post(acao,{acao:"estado",versao:"2",estado:"execucao",mensagem:"Início"})).status,303);
 assert.equal((await cad.post(acao,{acao:"estado",versao:"3",estado:"concluida",mensagem:"Finalizado"})).status,303);
 const next=await cad.post(acao,{acao:"encaminhar",destino:"financeiro",titulo:"Nova etapa de teste",descricao:"Somente informações necessárias à etapa.",categoria:"Conferência"});
 assert.equal(next.status,303);
 assert.equal((await autor.get(next.local)).status,404);
 assert.equal((await fin.get(p)).status,404);
 assert.match((await cad.get(p)).texto,/Nova etapa de teste/);
 assert.doesNotMatch((await fin.get(next.local)).texto,/Solicitação de teste/);
 assert.equal((await cad.post(acao,{acao:"encaminhar",destino:"financeiro",titulo:"Nova etapa de teste",descricao:"Somente informações necessárias à etapa.",categoria:"Conferência"})).status,409);
});
