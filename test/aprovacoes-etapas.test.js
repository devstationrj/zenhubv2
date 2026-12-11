import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {podeAprovar} from "../backend/dominio/corporativo.js";
test("08.5: separação de decisores",()=>{
 const d={autor_id:1,origem:"financeiro",aprovacao_etapa:"origem"};
 assert.equal(podeAprovar({setor:"financeiro",papel:"gestor"},1,d),false);
 assert.equal(podeAprovar({setor:"financeiro",papel:"gestor"},2,d),true);
 assert.equal(podeAprovar({papel:"diretoria"},3,d),false);
 assert.equal(podeAprovar({papel:"diretoria"},2,{...d,aprovacao_etapa:"diretoria",origem_decisor_id:2}),false);
});
test("08.5: duas etapas, bloqueio, recusa e escopo",async t=>{
 const s=await subir();t.after(()=>s.encerrar());const nav={},ids={};
 for(const [login,setor,papel] of [["autor-fin","financeiro","colaborador"],["gestor-fin","financeiro","gestor"],["dir-fin",null,"diretoria"],["executor-ti","ti","colaborador"],["gestor-ti","ti","gestor"]]){
  const id=await s.criarConta(login,"Marketing");ids[login]=id;
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  nav[login]=s.navegador();await nav[login].entrar(login);await nav[login].get("/trabalho/");
 }
 const autor=nav["autor-fin"],gestor=nav["gestor-fin"],dir=nav["dir-fin"],executor=nav["executor-ti"],outro=nav["gestor-ti"];
 const dados={destino:"ti",titulo:"Compra de equipamento interno",descricao:"Solicitação de aquisição para avaliação e aprovação.",categoria:"Aprovação administrativa",prioridade:"normal"};
 const criar=async politica=>{const r=await autor.post("/trabalho/nova/",{...dados,politica_aprovacao:politica});assert.equal(r.status,303);return r.local;};
 const p=await criar("dupla"),rota=p+"atualizar/",id=Number(p.match(/\d+/)[0]);
 const decidir=(b,etapa,versao,acao="aprovar")=>b.post(rota,{acao,etapa_aprovacao:etapa,versao:String(versao),mensagem:"Decisão justificada para teste."});
 assert.match((await gestor.get("/trabalho/?aba=aprovacoes")).texto,/Compra de equipamento interno/);
 assert.doesNotMatch((await dir.get("/trabalho/?aba=aprovacoes")).texto,/Compra de equipamento interno/);
 assert.equal((await decidir(dir,"origem",1)).status,403);
 assert.equal((await decidir(autor,"origem",1)).status,403);
 assert.equal((await decidir(outro,"origem",1)).status,403);
 assert.equal((await executor.post(rota,{acao:"estado",versao:"1",estado:"execucao",mensagem:"Iniciar"})).status,409);
 assert.equal((await decidir(gestor,"origem",1)).status,303);
 let ap=await s.banco.um("SELECT * FROM core_corp_aprovacao WHERE demanda_id=?",[id]);
 assert.equal(ap.estado,"pendente");assert.equal(ap.etapa,"diretoria");assert.equal(Number(ap.origem_decisor_id),ids["gestor-fin"]);
 assert.match((await dir.get("/trabalho/?aba=aprovacoes")).texto,/Compra de equipamento interno/);
 assert.doesNotMatch((await gestor.get("/trabalho/?aba=aprovacoes")).texto,/Compra de equipamento interno/);
 assert.equal((await executor.post(rota,{acao:"atribuir",versao:"2",responsavel_id:ids["executor-ti"]})).status,409);
 assert.equal((await decidir(dir,"origem",1)).status,409);
 assert.equal((await decidir(dir,"diretoria",2)).status,303);
 ap=await s.banco.um("SELECT * FROM core_corp_aprovacao WHERE demanda_id=?",[id]);
 assert.equal(ap.estado,"aprovada");assert.equal(Number(ap.decisor_id),ids["dir-fin"]);
 assert.equal((await executor.post(rota,{acao:"estado",versao:"3",estado:"execucao",mensagem:"Início autorizado"})).status,303);
 const q=await criar("diretoria"),qr=q+"atualizar/";
 assert.equal((await gestor.post(qr,{acao:"aprovar",etapa_aprovacao:"diretoria",versao:"1",mensagem:"Não permitido"})).status,403);
 assert.equal((await dir.post(qr,{acao:"recusar",etapa_aprovacao:"diretoria",versao:"1",mensagem:"Compra não autorizada"})).status,303);
 assert.equal((await s.banco.um("SELECT estado FROM core_corp_demanda WHERE id=?",[Number(q.match(/\d+/)[0])])).estado,"cancelada");
 assert.equal((await autor.post("/trabalho/nova/",{...dados,politica_aprovacao:"invalida"})).status,400);
});
