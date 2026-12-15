import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";
import { podeGerirEstrutura } from "../backend/dominio/organograma.js";
import { salvarEquipe, equipePorId } from "../backend/dominio/equipes.js";

test("11.02 Rota A: somente Super Admin, Admin e Diretoria editam a estrutura",()=>{
 const comum={id:1,is_active:true,grupos:["Marketing"]};
 for(const papel of ["colaborador","gestor","editor","desenvolvimento","administracao"])assert.equal(podeGerirEstrutura(comum,{papel,setor:"ti"},true),false);
 assert.equal(podeGerirEstrutura(comum,null,true),false);
 assert.equal(podeGerirEstrutura(comum,{papel:"diretoria"}),true);
 assert.equal(podeGerirEstrutura({...comum,grupos:["Administracao"]},null),true);
 assert.equal(podeGerirEstrutura({...comum,is_superuser:true},null),true);
 assert.equal(podeGerirEstrutura({...comum,grupos:["Diretoria"]},null),false);
 assert.equal(podeGerirEstrutura({...comum,is_active:false},{papel:"diretoria"}),false);
 assert.equal(podeGerirEstrutura({...comum,senha_provisoria:true},{papel:"diretoria"}),false);
});

test("11.02 Rota A: bloqueio de delegações antigas e de todas as rotas de edição",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={},pessoas={};
 for(const [login,grupo,papel,setor,sup] of [
  ["org-super","Administracao",null,null,true],["org-admin","Administracao",null,null,false],
  ["org-dir","Marketing","diretoria",null,false],["org-dev","Marketing","desenvolvimento","ti",false],
  ["org-lider","Marketing","gestor","financeiro",false],["org-editor","Marketing","colaborador","financeiro",false],
  ["org-comum","Marketing","colaborador","cadastro",false],["org-legado","Diretoria",null,null,false]
 ]){
  const id=ids[login]=await s.criarConta(login,grupo,{superusuario:sup,pessoa:login});
  if(papel)await s.banco.inserir("core_corp_perfil",{usuario_id:id,papel,setor},{retorno:null});
  pessoas[login]=(await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[id])).id;
  n[login]=s.navegador();await n[login].entrar(login);await n[login].get("/equipe/?ver=empresa");
 }
 const sup=n["org-super"],admin=n["org-admin"],dir=n["org-dir"];
 const tela="/equipe/?ver=empresa",perms="/equipe/estrutura/permissoes/",nova="/equipe/estrutura/nova/",ident="/equipe/estrutura/identidade/";
 const dados={nome:"Setor de teste",cor:"azul",lider:pessoas["org-lider"],membros:[pessoas["org-lider"],pessoas["org-editor"]]};
 const e=(await salvarEquipe(s.banco,dados)).id;
 const filha=(await salvarEquipe(s.banco,{nome:"Subgrupo de teste",cor:"verde",pai:e,membros:[]})).id;
 const editar="/equipe/estrutura/"+e+"/editar/",excluir="/equipe/estrutura/"+e+"/excluir/";
 await s.banco.inserir("core_org_editor",{usuario_id:ids["org-editor"],concedido_por:ids["org-super"],criado_em:new Date().toISOString()},{retorno:null});
 for(const nav of [sup,admin,dir]){
  for(const rota of [nova,ident,editar,excluir,perms])assert.equal((await nav.get(rota)).status,200);
  assert.equal((await nav.post(perms,{usuario_id:ids["org-comum"],acao:"conceder"})).status,403);
 }
 assert.doesNotMatch((await sup.get(perms)).texto,/Autorizar edição/);
 assert.match((await admin.get(perms)).texto,/Delegação antiga sem efeito/);
 for(const login of ["org-dev","org-lider","org-editor","org-comum","org-legado"]){
  const nav=n[login];
  for(const rota of [nova,ident,editar,excluir,perms])assert.equal((await nav.get(rota)).status,403);
  for(const rota of [nova,ident,editar,excluir,perms,"/equipe/mover/","/equipe/mover-equipe/"])assert.equal((await nav.post(rota,{})).status,403);
  assert.doesNotMatch((await nav.get(tela)).texto,/data-org-arrastar=/);
 }
 assert.equal((await dir.post(ident,{nome:"Zen Teste",sigla:"ZT",subtitulo:"Estrutura de teste"})).status,303);
 assert.match((await n["org-comum"].get(tela)).texto,/Zen Teste/);
 const criada=await dir.post(nova,{nome:"Conselho de teste",cor:"azul",pai:"",sem_lider:"1",descricao:"Grupo fictício",edita_mural:"1"});
 assert.equal(criada.status,302);
 const conselho=await s.banco.um("SELECT * FROM core_equipe WHERE nome=?",["Conselho de teste"]);
 assert.ok(conselho);assert.equal(Boolean(conselho.edita_mural),false);
 await assert.rejects(salvarEquipe(s.banco,{...dados,pai:filha},await equipePorId(s.banco,e)),erro=>erro.status===409);
 assert.equal((await dir.post("/equipe/mover-equipe/",{equipe:e,alvo:filha,modo:"dentro"},{cabecalhos:{"x-requested-with":"fetch"}})).status,409);
 const vinculo="/administracao/perfis-setoriais/oficial/";
 await sup.get("/administracao/perfis-setoriais/");
 assert.equal((await sup.post(vinculo,{setor:"financeiro",equipe_id:String(e),acao:"vincular",confirmar:"1"})).status,303);
 for(const nav of [dir,admin]){
  assert.equal((await nav.post(editar,{nome:dados.nome,cor:"azul",pai:"",lider:String(pessoas["org-editor"]),membros:membrosFormulario(dados.membros)})).status,302);
 }
 assert.equal(Number((await s.banco.um("SELECT lider_id FROM core_equipe WHERE id=?",[e])).lider_id),Number(pessoas["org-editor"]));
 assert.equal((await n["org-lider"].post(editar,{})).status,403);
 assert.equal((await dir.post("/equipe/mover/",{pessoa:pessoas["org-editor"],de:e,para:"",modo:"mover"},{cabecalhos:{"x-requested-with":"fetch"}})).status,204);
 assert.equal((await s.banco.um("SELECT lider_id FROM core_equipe WHERE id=?",[e])).lider_id,null);
 assert.equal((await admin.post(excluir,{})).status,302);
 assert.equal((await s.banco.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor='financeiro'")).equipe_id,null);
});
function membrosFormulario(ids){return ids.map(String);}
