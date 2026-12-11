import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {subir} from "./apoio-web.js";
import {avaliarAutomacao,criarRegra,simularRegra,arquivarRegra,painelAutomacoes} from "../backend/dominio/automacoes.js";

const regra={nome:"Internet para infraestrutura",gatilho:"chamado_aberto",campo:"categoria",valor:"internet",acao:"sugerir_fila",alvo:"infraestrutura"};
test("08.1: motor declarativo rejeita eventos e ações fora do catálogo",()=>{
 assert.deepEqual(avaliarAutomacao(regra,{gatilho:"chamado_aberto",valor:"internet"}),{corresponde:true,proposta:{acao:"sugerir_fila",alvo:"infraestrutura"}});
 assert.deepEqual(avaliarAutomacao(regra,{gatilho:"chamado_aberto",valor:"sistemas"}),{corresponde:false,proposta:null});
 assert.deepEqual(avaliarAutomacao(regra,{gatilho:"demanda_recebida",valor:"internet"}),{invalido:true});
 assert.deepEqual(avaliarAutomacao(regra,{gatilho:"chamado_aberto",valor:["internet"]}),{invalido:true});
 assert.deepEqual(avaliarAutomacao({...regra,acao:"executar_sql"},{gatilho:"chamado_aberto",valor:"internet"}),{invalido:true});
 assert.deepEqual(avaliarAutomacao({...regra,gatilho:"demanda_recebida",campo:"destino",valor:"ti"},{gatilho:"demanda_recebida",valor:"ti"}),{invalido:true});
});
test("08.1: rascunhos, simulação idempotente, histórico e arquivamento sem efeitos reais",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const admin=await s.criarConta("auto-admin","Administracao",{superusuario:true}),comum=await s.criarConta("auto-comum","Marketing"),admComum=await s.criarConta("auto-adm","Administracao");
 const a=s.navegador(),b=s.navegador(),c=s.navegador();await a.entrar("auto-admin");await b.entrar("auto-comum");await c.entrar("auto-adm");
 const rota="/administracao/automacoes/";
 const editor=await a.get(rota);assert.equal(editor.status,200);assert.match(editor.texto,/data-auto-editor/);assert.match(editor.texto,/data-auto-form/);assert.match(editor.texto,/data-auto-preview hidden/);
 assert.notEqual((await b.get(rota)).status,200);assert.equal((await c.get(rota)).status,403);
 assert.match((await a.get("/administracao/")).texto,/href="\/administracao\/automacoes\//);
 assert.equal((await criarRegra(s.banco,comum,regra)).negado,true);assert.equal(await painelAutomacoes(s.banco,admComum),null);
 const conta=async tabela=>Number((await s.banco.um("SELECT COUNT(*) AS n FROM "+tabela)).n);
 const antes=await Promise.all(["core_ti_chamado","core_corp_demanda","core_notificacao"].map(conta));
 const payload={nome:regra.nome,gatilho:regra.gatilho,condicao:"categoria:internet",proposta:"sugerir_fila:infraestrutura"};
 assert.equal((await a.post(rota+"criar/",payload,{comCsrf:false})).status,403);
 assert.equal((await a.post(rota+"criar/",{...payload,proposta:"executar_sql:drop"})).status,400);
 assert.equal((await a.post(rota+"criar/",payload)).status,303);
 assert.equal((await c.post(rota+"criar/",payload)).status,403);
 const r=(await painelAutomacoes(s.banco,admin)).regras[0];assert.equal(r.nome,regra.nome);
 const chave=randomUUID(),p=rota+r.id+"/simular/";
 assert.equal((await a.post(p,{chave,valor:"internet"})).status,303);
 assert.equal((await a.post(p,{chave,valor:"internet"})).status,303);
 assert.equal((await a.post(p,{chave,valor:"sistemas"})).status,409);
 assert.equal((await a.post(p,{chave:randomUUID(),valor:"invalido"})).status,400);
 const segunda=await simularRegra(s.banco,admin,r.id,randomUUID(),"sistemas");assert.equal(segunda.corresponde,false);
 assert.equal(await conta("core_automacao_simulacao"),2);
 assert.match((await a.get(rota)).texto,/Não correspondeu/);
 assert.equal((await arquivarRegra(s.banco,admin,r.id)).ok,true);
 assert.equal((await simularRegra(s.banco,admin,r.id,randomUUID(),"internet")).inexistente,true);
 assert.equal((await painelAutomacoes(s.banco,admin)).historico.length,2);
 assert.deepEqual(await Promise.all(["core_ti_chamado","core_corp_demanda","core_notificacao"].map(conta)),antes);
});

test("08.8: senha provisória impede criar ou simular mesmo no domínio",async t=>{
 const s=await subir();t.after(()=>s.encerrar());const id=await s.criarConta("auto-provisoria","Administracao",{superusuario:true});
 const r=await criarRegra(s.banco,id,regra);assert.equal(r.ok,true);
 await s.banco.executar("UPDATE auth_user SET senha_provisoria=1 WHERE id=?",[id]);
 assert.equal(await painelAutomacoes(s.banco,id),null);
 assert.equal((await criarRegra(s.banco,id,regra)).negado,true);
 assert.equal((await simularRegra(s.banco,id,r.id,randomUUID(),"internet")).negado,true);
});
