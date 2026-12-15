import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {salvarEquipe} from "../backend/dominio/equipes.js";
import {vincularSetorOficial} from "../backend/dominio/governanca.js";

test("11.04: snapshot editorial, devolução, reenvio e aprovação única com isolamento",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={},pessoas={};
 for(const [login,papel,setor,sup] of [
  ["rev-sup",null,null,true],["rev-dir","diretoria",null,false],["rev-lider","colaborador","financeiro",false],["rev-editor","colaborador","financeiro",false],["rev-leitor","colaborador","financeiro",false],["rev-fora","gestor","cadastro",false]
 ]){
  const id=ids[login]=await s.criarConta(login,sup?"Administracao":"Marketing",{superusuario:sup,pessoa:login});
  if(papel)await s.banco.inserir("core_corp_perfil",{usuario_id:id,papel,setor},{retorno:null});
  pessoas[login]=(await s.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[id])).id;
  n[login]=s.navegador();await n[login].entrar(login);assert.equal((await n[login].get("/conhecimento/")).status,200);
 }
 const sup=n["rev-sup"],dir=n["rev-dir"],lider=n["rev-lider"],editor=n["rev-editor"],leitor=n["rev-leitor"],fora=n["rev-fora"];
 const e=(await salvarEquipe(s.banco,{nome:"Financeiro de revisão",cor:"azul",lider:pessoas["rev-lider"],membros:[pessoas["rev-lider"],pessoas["rev-editor"],pessoas["rev-leitor"]]})).id;
 await vincularSetorOficial(s.banco,"financeiro",e);
 const grant={setor:"financeiro",usuario_id:String(ids["rev-editor"]),acao:"conceder",confirmar:"1"};
 assert.equal((await lider.post("/conhecimento/editores/",grant)).status,303);
 const rota="/conhecimento/revisoes/",envio=rota+"enviar/",doc={setor:"todos",categoria:"procedimento",titulo:"Manual sintético revisao1104",conteudo:"## Instruções\n\nConteúdo inicial sintético revisao1104.",confirmar:"1"};
 assert.equal((await leitor.post(envio,doc)).status,403);
 assert.equal((await editor.post(envio,doc,{comCsrf:false})).status,403);
 const r=await editor.post(envio,doc);assert.equal(r.status,303);
 const id=Number(r.local.split("/").filter(Boolean).at(-1));
 assert.equal((await editor.post(envio,doc)).status,409);
 assert.equal((await editor.post("/conhecimento/rascunho/",{...doc,conteudo:"Alteração privada sem efeito na submissão."})).status,303);
 assert.match((await lider.get(r.local)).texto,/Conteúdo inicial sintético/);
 assert.doesNotMatch((await lider.get(r.local)).texto,/Alteração privada sem efeito/);
 for(const nav of [sup,leitor,fora]){
  assert.equal((await nav.get(r.local)).status,404);
  assert.equal((await nav.get(rota)).status,403);
  assert.equal((await nav.post(r.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,404);
 }
 assert.deepEqual(JSON.parse((await leitor.get("/busca/?q=revisao1104&modulo=wiki&formato=json")).texto).grupos,[]);
 assert.equal((await editor.post(r.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,403);
 assert.equal((await lider.post(r.local+"decidir/",{acao:"devolver",motivo:"curto",confirmar:"1"})).status,422);
 assert.equal((await lider.post(r.local+"decidir/",{acao:"devolver",motivo:"Corrigir as etapas descritas.",confirmar:"1"})).status,303);
 assert.match((await editor.get(r.local)).texto,/Corrigir as etapas descritas/);
 const corrigido={...doc,titulo:"Manual corrigido revisao1104",conteudo:"## Etapas\n\nConteúdo final sintético revisao1104."};
 const rr=await editor.post(r.local+"reenviar/",corrigido);assert.equal(rr.status,303);
 assert.equal((await editor.post(r.local+"reenviar/",corrigido)).status,409);
 assert.equal((await lider.post("/conhecimento/editores/",{...grant,acao:"revogar"})).status,303);
 assert.equal((await dir.post(rr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,409);
 assert.equal((await editor.get(rr.local)).status,404);
 assert.equal((await lider.post("/conhecimento/editores/",grant)).status,303);
 assert.equal((await dir.post(rr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,303);
 assert.equal((await lider.post(rr.local+"decidir/",{acao:"aprovar",confirmar:"1"})).status,409);
 const rev=await s.banco.um("SELECT * FROM core_wiki_revisao WHERE anterior_id=?",[id]);
 assert.equal(rev.estado,"publicado");assert.equal(Number(rev.decisor_id),Number(ids["rev-dir"]));
 assert.equal((await s.banco.um("SELECT estado FROM core_wiki_revisao WHERE id=?",[id])).estado,"devolvido");
 const a=await s.banco.um("SELECT * FROM core_zen_conhecimento WHERE id=?",[rev.artigo_id]);
 assert.equal(a.setor,"financeiro");
 const v=await s.banco.um("SELECT * FROM core_zen_conhecimento_versao WHERE artigo_id=?",[a.id]);
 assert.equal(v.conteudo,corrigido.conteudo);assert.equal(Number(v.autor_id),Number(ids["rev-editor"]));
 assert.equal((await leitor.get("/conhecimento/"+a.id+"/")).status,200);
 assert.equal((await fora.get("/conhecimento/"+a.id+"/")).status,404);
 assert.equal((await editor.post("/conhecimento/"+a.id+"/editar/",{...doc,versao:"1"})).status,403);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_zen_conhecimento WHERE id=?",[a.id])).n),1);
});
