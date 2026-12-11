import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {listar,naoLidas} from "../backend/dominio/notificacoes.js";
import {criarAvisosCorporativos} from "../backend/dominio/avisos-corporativos.js";
test("08.7: destinatários por etapa, atribuição, mudança de estado e revogação",async t=>{
 const s=await subir();t.after(()=>s.encerrar());const ids={},nav={};
 for(const [login,setor,papel] of [["av-autor","financeiro","colaborador"],["av-gestor","financeiro","gestor"],["av-dir",null,"diretoria"],["av-dest","ti","gestor"],["av-tec","ti","colaborador"],["av-outro","marketing","gestor"]]){
  const id=await s.criarConta(login,"Marketing");ids[login]=id;
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});nav[login]=s.navegador();await nav[login].entrar(login);await nav[login].get("/trabalho/");
 }
 const lista=async l=>(await listar(s.banco,ids[l])).filter(n=>n.tipo==="corp_evento");
 const r=await nav["av-autor"].post("/trabalho/nova/",{destino:"ti",titulo:"Solicitação fictícia de compra",descricao:"Descrição privada de uma solicitação para teste.",categoria:"Conferência",prioridade:"normal",politica_aprovacao:"dupla"});
 assert.equal(r.status,303);const p=r.local,id=Number(p.match(/\d+/)[0]),rota=p+"atualizar/";
 assert.equal((await lista("av-gestor")).length,1);assert.equal((await lista("av-dir")).length,0);assert.equal((await lista("av-dest")).length,0);
 const primeiro=(await lista("av-gestor"))[0];assert.doesNotMatch(primeiro.texto,/compra|Descrição privada/);
 assert.match((await nav["av-gestor"].get("/notificacoes/?parcial=sino")).texto,/tipo-corp_evento/);
 assert.equal((await nav["av-outro"].get("/notificacoes/"+primeiro.id+"/abrir/")).status,404);
 const ev=await s.banco.um("SELECT id FROM core_corp_evento WHERE demanda_id=? AND tipo='criacao'",[id]);
 assert.deepEqual(await s.banco.transacao(tx=>criarAvisosCorporativos(tx,{eventoId:ev.id,demandaId:id,autor:ids["av-autor"],gatilho:"entrada"})),[]);
 const decidir=(l,etapa,versao)=>nav[l].post(rota,{acao:"aprovar",etapa_aprovacao:etapa,versao:String(versao),mensagem:"Autorização interna para teste."});
 assert.equal((await decidir("av-gestor","origem",1)).status,303);
 assert.equal(await naoLidas(s.banco,ids["av-gestor"]),0);assert.equal((await lista("av-dir")).length,1);assert.equal((await lista("av-autor")).length,1);
 assert.equal((await nav["av-gestor"].get("/notificacoes/"+primeiro.id+"/abrir/")).status,404);
 assert.equal((await decidir("av-dir","diretoria",2)).status,303);
 assert.equal((await lista("av-dir")).length,0);assert.equal((await lista("av-dest")).length,1);assert.equal((await lista("av-autor")).length,2);
 assert.equal((await nav["av-dest"].post(rota,{acao:"atribuir",versao:"3",responsavel_id:String(ids["av-tec"])})).status,303);
 const aviso=(await lista("av-tec"))[0];assert.ok(aviso);assert.equal((await nav["av-tec"].get("/notificacoes/"+aviso.id+"/abrir/")).local,p);
 assert.equal((await nav["av-dest"].post(rota,{acao:"atribuir",versao:"4",responsavel_id:String(ids["av-tec"])})).status,303);assert.equal((await lista("av-tec")).length,1);
 assert.equal((await nav["av-tec"].post(rota,{acao:"estado",versao:"5",estado:"execucao",mensagem:"Iniciada"})).status,303);
 assert.equal((await lista("av-autor")).length,3);assert.equal((await lista("av-outro")).length,0);
 await s.banco.executar("UPDATE core_corp_perfil SET setor='marketing' WHERE usuario_id=?",[ids["av-tec"]]);
 assert.equal((await lista("av-tec")).length,0);assert.equal((await nav["av-tec"].get("/notificacoes/"+aviso.id+"/abrir/")).status,404);
});
