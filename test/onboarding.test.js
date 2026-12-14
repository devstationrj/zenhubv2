import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {onboardingPessoal} from "../backend/dominio/onboarding.js";
test("09.16: guia pessoal, leitura versionada e isolamento entre setores",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const nav={},ids={};
 for(const [login,setor,papel] of [["gestor","cadastro","gestor"],["leitor","cadastro","colaborador"],["fora","financeiro","colaborador"]]){
  const id=await s.criarConta(login,"Marketing",{pessoa:login});ids[login]=id;
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  nav[login]=s.navegador();await nav[login].entrar(login);await nav[login].get("/primeiros-passos/");
 }
 const artigo={categoria:"onboarding",titulo:"Orientação reservada Cadastro",conteudo:"## Primeiro dia\n\nConheça as orientações do seu setor.",confirmar:"1"};
 const novo=await nav.gestor.post("/conhecimento/novo/",artigo);assert.equal(novo.status,303);
 const id=novo.local.split("/").filter(Boolean).at(-1);
 const guia=await nav.leitor.get("/primeiros-passos/");assert.equal(guia.status,200);assert.match(guia.cabecalhos.get("cache-control"),/no-store/);assert.match(guia.texto,/Orientação reservada Cadastro/);
 assert.match(guia.texto,new RegExp('data-onboarding-artigo="'+id+'" data-concluida="0"'));
 assert.doesNotMatch((await nav.fora.get("/primeiros-passos/")).texto,/Orientação reservada Cadastro/);
 assert.equal((await nav.leitor.post("/primeiros-passos/",{acao:"marcar",etapa:"perfil",usuario_id:ids.fora})).status,303);
 assert.match((await nav.leitor.get("/primeiros-passos/")).texto,/data-onboarding-etapa="perfil" data-concluida="1"/);
 assert.match((await nav.fora.get("/primeiros-passos/")).texto,/data-onboarding-etapa="perfil" data-concluida="0"/);
 assert.equal((await nav.leitor.post("/primeiros-passos/",{acao:"marcar",etapa:"ocultar"})).status,422);
 assert.equal((await nav.leitor.post(novo.local+"leitura/",{versao:"1"})).status,303);
 assert.match((await nav.leitor.get("/primeiros-passos/")).texto,new RegExp('data-onboarding-artigo="'+id+'" data-concluida="1"'));
 assert.equal((await nav.gestor.post(novo.local+"editar/",{...artigo,versao:"1",titulo:"Orientação reservada revisada"})).status,303);
 assert.match((await nav.leitor.get("/primeiros-passos/")).texto,new RegExp('data-onboarding-artigo="'+id+'" data-concluida="0"'));
 assert.equal((await nav.leitor.post("/primeiros-passos/",{acao:"ocultar"})).status,303);
 assert.doesNotMatch((await nav.leitor.get("/meu-dia/")).texto,/id="onboarding-home-titulo"/);
 assert.equal((await nav.leitor.post("/primeiros-passos/",{acao:"reiniciar"})).status,303);
 assert.match((await nav.leitor.get("/meu-dia/")).texto,/id="onboarding-home-titulo"/);
 assert.ok(await s.banco.um("SELECT 1 AS sim FROM core_zen_conhecimento_leitura WHERE artigo_id=? AND usuario_id=? AND versao=1",[Number(id),ids.leitor]));
});


test("09.18: resumo oculto não consulta WikiZen; guia completo continua disponível",async()=>{
 const sqls=[],req={usuario:{id:17},corp:{setor:"cadastro",papel:"colaborador"},veAba:()=>true};
 const banco={consultar:async(sql,args)=>{
  sqls.push(sql);
  if(sql.includes("core_onboarding_pessoal")){assert.deepEqual(args,[17]);return [{etapa:"ocultar"}];}
  if(sql.includes("core_zen_conhecimento_leitura")){assert.deepEqual(args,[17]);assert.match(sql,/a.versao=l.versao/);return [{artigo_id:1,versao:2}];}
  assert.match(sql,/a.categoria=\?/);assert.deepEqual(args,["cadastro","onboarding"]);
  return [{id:1,setor:"cadastro",categoria:"onboarding",versao:2,titulo:"Orientação"},{id:2,setor:"financeiro",categoria:"onboarding",versao:1,titulo:"Reservado"},{id:3,setor:"cadastro",categoria:"politica",versao:1,titulo:"Política"}];
 }};
 assert.deepEqual(await onboardingPessoal(banco,req,{resumo:true}),{oculto:true});assert.equal(sqls.length,1);
 const guia=await onboardingPessoal(banco,req);assert.equal(guia.oculto,true);assert.deepEqual(guia.artigos.map(a=>[a.id,a.feito]),[[1,true]]);
});
