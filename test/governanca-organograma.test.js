import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {salvarEquipe,equipePorId,moverPessoa,excluirEquipe} from "../backend/dominio/equipes.js";
import {perfilEditorial,podeGerirWiki} from "../backend/dominio/governanca.js";
import {exigeMfaInstitucional} from "../backend/web/mfa-institucional.js";
import {carregarUsuario} from "../backend/dominio/contas.js";

test("11.02: vínculo oficial, substituição, MFA e suspensão sem retorno à transição",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={},pessoas={};
 for(const [login,grupo,papel,setor,superusuario] of [
  ["org11-admin","Administracao",null,null,true],
  ["org11-gestor","Marketing","gestor","financeiro",false],
  ["org11-lider","Marketing","colaborador","financeiro",false],
  ["org11-novo","Marketing","colaborador","financeiro",false],
  ["org11-fora","Marketing","gestor","cadastro",false],
  ["org11-delegado","Marketing","colaborador","financeiro",false]
 ]){
  const id=ids[login]=await s.criarConta(login,grupo,{pessoa:login,superusuario});
  if(papel)await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  pessoas[login]=(await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[id])).id;
  n[login]=s.navegador();await n[login].entrar(login);await n[login].get("/conhecimento/");
 }
 const admin=n["org11-admin"],gestor=n["org11-gestor"],lider=n["org11-lider"],novo=n["org11-novo"],fora=n["org11-fora"],delegado=n["org11-delegado"];
 const membros=[pessoas["org11-lider"],pessoas["org11-novo"],pessoas["org11-gestor"],pessoas["org11-delegado"]];
 const dados={nome:"Equipe oficial teste",cor:"azul",membros,lider:pessoas["org11-lider"]};
 const e=(await salvarEquipe(s.banco,dados)).id;
 await salvarEquipe(s.banco,{nome:"Grupo temporário",cor:"azul",membros,lider:pessoas["org11-delegado"]});
 const post={categoria:"procedimento",titulo:"Manual sintético oficial",conteudo:"Instrução sintética para validar a liderança oficial.",confirmar:"1"};
 const rota="/administracao/perfis-setoriais/oficial/",v={setor:"financeiro",equipe_id:String(e),acao:"vincular",confirmar:"1"};
 assert.equal((await gestor.post("/conhecimento/novo/",post)).status,303);
 assert.equal((await lider.post("/conhecimento/novo/",post)).status,403);
 assert.equal((await delegado.post(rota,v)).status,403);
 assert.equal((await admin.get("/administracao/perfis-setoriais/")).status,200);
 assert.equal((await admin.post(rota,v)).status,303);
 assert.equal((await admin.post(rota,{...v,setor:"cadastro"})).status,409);
 assert.equal((await gestor.post("/conhecimento/novo/",post)).status,403);
 assert.equal((await delegado.post("/conhecimento/novo/",post)).status,403);
 const r=await lider.post("/conhecimento/novo/",post);assert.equal(r.status,303);
 assert.equal((await fora.get(r.local)).status,404);
 const usuario=await carregarUsuario(s.banco,ids["org11-lider"]);
 assert.equal(await exigeMfaInstitucional(s.banco,{ambiente:"prod"},usuario),true);
 assert.match((await lider.get("/conhecimento/")).texto,/Autoridade vinculada à liderança oficial/);
 await s.banco.inserir("core_org_editor",{usuario_id:ids["org11-delegado"],concedido_por:ids["org11-admin"],criado_em:new Date().toISOString()},{retorno:null});
 assert.equal((await delegado.post("/equipe/mover/",{pessoa:pessoas["org11-lider"],de:e,para:"",modo:"mover"},{cabecalhos:{"x-requested-with":"fetch"}})).status,403);
 const equipe=await equipePorId(s.banco,e);
 await assert.rejects(salvarEquipe(s.banco,{...dados,lider:pessoas["org11-delegado"]},equipe),erro=>erro.status===403);
 await assert.rejects(excluirEquipe(s.banco,e),erro=>erro.status===403);
 await salvarEquipe(s.banco,{...dados,lider:pessoas["org11-novo"]},equipe,{autorizarOficial:true});
 assert.equal((await lider.post(r.local+"editar/",{...post,versao:"1"})).status,403);
 assert.equal((await novo.post(r.local+"editar/",{...post,versao:"1"})).status,303);
 assert.equal(await exigeMfaInstitucional(s.banco,{ambiente:"prod"},usuario),false);
 await moverPessoa(s.banco,{pessoa:pessoas["org11-novo"],de:e,autorizarOficial:true});
 assert.equal((await novo.post("/conhecimento/novo/",post)).status,403);
 assert.equal((await gestor.post("/conhecimento/novo/",post)).status,403);
 assert.equal((await admin.post(rota,{...v,acao:"suspender"})).status,303);
 assert.equal((await gestor.post("/conhecimento/novo/",post)).status,403);
 assert.equal((await admin.post(rota,v)).status,303);
 await excluirEquipe(s.banco,e,{autorizarOficial:true});
 assert.equal((await gestor.post("/conhecimento/novo/",post)).status,403);
 const p=await perfilEditorial(s.banco,{setor:"financeiro",papel:"gestor"},ids["org11-gestor"]);
 assert.equal(p.modoWiki,"suspenso");assert.equal(podeGerirWiki(p),false);
});
