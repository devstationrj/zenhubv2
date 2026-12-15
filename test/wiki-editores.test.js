import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {salvarEquipe,equipePorId} from "../backend/dominio/equipes.js";
import {vincularSetorOficial,perfilEditorial,podeRascunharWiki,podeGerirWiki} from "../backend/dominio/governanca.js";
import {exigeMfaInstitucional} from "../backend/web/mfa-institucional.js";
import {carregarUsuario} from "../backend/dominio/contas.js";

test("11.03: delegação restrita a setor oficial, rascunho privado e revogação",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={},pessoas={};
 for(const [login,grupo,papel,setor,sup] of [
  ["wiki11-sup","Administracao",null,null,true],
  ["wiki11-dir","Marketing","diretoria",null,false],
  ["wiki11-lider","Marketing","colaborador","financeiro",false],
  ["wiki11-editor","Marketing","colaborador","financeiro",false],
  ["wiki11-leitor","Marketing","colaborador","financeiro",false],
  ["wiki11-fora","Marketing","colaborador","cadastro",false],
  ["wiki11-gestor","Marketing","gestor","ti",false]
 ]){
  const id=ids[login]=await s.criarConta(login,grupo,{superusuario:sup,pessoa:login});
  if(papel)await s.banco.inserir("core_corp_perfil",{usuario_id:id,papel,setor},{retorno:null});
  pessoas[login]=(await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[id])).id;
  n[login]=s.navegador();await n[login].entrar(login);assert.equal((await n[login].get("/conhecimento/")).status,200);
 }
 const sup=n["wiki11-sup"],dir=n["wiki11-dir"],lider=n["wiki11-lider"],editor=n["wiki11-editor"],leitor=n["wiki11-leitor"],fora=n["wiki11-fora"],gestor=n["wiki11-gestor"];
 const dados={nome:"Financeiro fictício",cor:"azul",lider:pessoas["wiki11-lider"],membros:[pessoas["wiki11-lider"],pessoas["wiki11-editor"],pessoas["wiki11-leitor"],pessoas["wiki11-fora"]]};
 const e=(await salvarEquipe(s.banco,dados)).id;await vincularSetorOficial(s.banco,"financeiro",e);
 const rota="/conhecimento/editores/",grant={setor:"financeiro",usuario_id:String(ids["wiki11-editor"]),acao:"conceder",confirmar:"1"};
 const artigo={setor:"todos",categoria:"procedimento",titulo:"Rascunho sintético editor",conteudo:"Conteúdo privado para teste de delegação wikieditor1103.",confirmar:"1"};
 for(const nav of [sup,editor,leitor,fora,gestor]){
  assert.equal((await nav.get(rota)).status,403);
  assert.equal((await nav.post(rota,grant)).status,403);
 }
 assert.equal((await lider.get(rota)).status,200);
 assert.equal((await lider.post(rota,{...grant,usuario_id:String(ids["wiki11-fora"])})).status,403);
 assert.equal((await lider.post(rota,grant,{comCsrf:false})).status,403);
 assert.equal((await lider.post(rota,grant)).status,303);
 assert.equal((await lider.post(rota,grant)).status,303);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_wiki_editor")).n),1);
 assert.match((await editor.get("/conhecimento/")).texto,/Preparar rascunho privado/);
 assert.equal((await editor.post("/conhecimento/rascunho/",artigo)).status,303);
 const draft=await s.banco.um("SELECT setor FROM core_zen_conhecimento_rascunho WHERE usuario_id=?",[ids["wiki11-editor"]]);assert.equal(draft.setor,"financeiro");
 assert.equal((await editor.post("/conhecimento/novo/",artigo)).status,403);
 assert.doesNotMatch((await lider.get("/conhecimento/")).texto,/wikieditor1103/);
 assert.doesNotMatch((await leitor.get("/conhecimento/")).texto,/wikieditor1103/);
 assert.deepEqual(JSON.parse((await editor.get("/busca/?q=wikieditor1103&modulo=wiki&formato=json")).texto).grupos,[]);
 assert.equal((await editor.get("/equipe/estrutura/nova/")).status,403);
 assert.equal((await editor.post(rota,{...grant,usuario_id:String(ids["wiki11-leitor"])})).status,403);
 const publicado=await lider.post("/conhecimento/novo/",{...artigo,titulo:"Manual publicado",conteudo:"Orientação pública setorial sem conteúdo do rascunho."});assert.equal(publicado.status,303);
 assert.equal((await editor.post(publicado.local+"editar/",{...artigo,versao:"1"})).status,403);
 assert.equal((await editor.post(publicado.local+"editar/",{acao:"arquivar",versao:"1",confirmar:"1"})).status,403);
 const usuario=await carregarUsuario(s.banco,ids["wiki11-editor"]);
 assert.equal(await exigeMfaInstitucional(s.banco,{ambiente:"prod"},usuario),true);
 assert.match((await sup.get("/administracao/acesso-efetivo/?conta="+usuario.id)).texto,/data-governanca-tier="C"/);
 const perfil=await perfilEditorial(s.banco,{setor:"financeiro",papel:"colaborador"},usuario.id);assert.equal(podeRascunharWiki(perfil),true);assert.equal(podeGerirWiki(perfil),false);
 assert.equal((await dir.post(rota,{...grant,acao:"revogar"})).status,303);
 assert.equal((await editor.post("/conhecimento/rascunho/",artigo)).status,403);
 assert.doesNotMatch((await editor.get("/conhecimento/")).texto,/wikieditor1103/);
 assert.ok(await s.banco.um("SELECT usuario_id FROM core_zen_conhecimento_rascunho WHERE usuario_id=?",[usuario.id]));
 assert.equal(await exigeMfaInstitucional(s.banco,{ambiente:"prod"},usuario),false);
 assert.equal((await dir.post(rota,grant)).status,303);
 await s.banco.executar("UPDATE core_corp_perfil SET setor='cadastro' WHERE usuario_id=?",[usuario.id]);
 assert.equal((await editor.post("/conhecimento/rascunho/",artigo)).status,403);
 await s.banco.executar("UPDATE core_corp_perfil SET setor='financeiro' WHERE usuario_id=?",[usuario.id]);
 await salvarEquipe(s.banco,{...dados,lider:null,sem_lider:true},await equipePorId(s.banco,e),{autorizarOficial:true});
 assert.equal((await editor.post("/conhecimento/rascunho/",artigo)).status,403);
 assert.equal((await dir.post(rota,{...grant,usuario_id:String(ids["wiki11-leitor"])})).status,409);
 await vincularSetorOficial(s.banco,"financeiro",null);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_wiki_editor")).n),0);
 assert.equal((await editor.post("/conhecimento/rascunho/",artigo)).status,403);
});
