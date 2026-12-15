import test from "node:test";
import assert from "node:assert/strict";
import {podeGerirWiki,podePublicarWiki,resumoGovernanca} from "../backend/dominio/governanca.js";
import {subir} from "./apoio-web.js";

test("11.01: tiers não são permissões cumulativas nem confundem grupo legado com cargo",()=>{
 const conta=(grupos=[],superusuario=false)=>({is_active:true,is_superuser:superusuario,grupos});
 const gestor={papel:"gestor",setor:"financeiro"},diretoria={papel:"diretoria"},dev={papel:"desenvolvimento",setor:"ti"};
 for(const [u,p,tier] of [[conta([],true),null,"S"],[conta(["Administracao"]),null,"A"],[conta(["Diretoria"]),diretoria,"A+"],[conta(["Marketing"]),gestor,"B"],[conta(["Marketing"]),dev,"D"],[conta(["Diretoria"]),null,"D"],[conta(["Marketing"]),{papel:"editor",setor:"financeiro"},"D"]]){
  assert.equal(resumoGovernanca(u,p).niveis[0].tier,tier);
 }
 assert.deepEqual(resumoGovernanca(conta(["Administracao"]),gestor).niveis.map(n=>n.tier),["A","B"]);
 assert.equal(resumoGovernanca(conta([],true),null).editorial,"Publicação autorizada");
 assert.equal(resumoGovernanca(conta(["Administracao"]),null).escopo,"Toda a empresa e setores");
 assert.equal(resumoGovernanca(conta(["Marketing"]),gestor,{moduloWiki:false}).editorial,"Módulo restrito");
 assert.deepEqual(resumoGovernanca(conta([],true),diretoria,{bloqueado:true}).niveis,[]);
 assert.deepEqual(resumoGovernanca({...conta(),is_active:false},gestor).niveis,[]);
 assert.deepEqual(resumoGovernanca({...conta(),senha_provisoria:true},gestor).niveis,[]);
 for(const p of [null,dev,{papel:"colaborador",setor:"financeiro"},{papel:"editor",setor:"financeiro"},{papel:"gestor",setor:"todos"},{papel:"gestor",setor:"inexistente"}]){
  assert.equal(Boolean(podeGerirWiki(p)),false);
  for(const setor of ["financeiro","ti","todos","inexistente"])assert.equal(podePublicarWiki(p,setor),false);
 }
 assert.equal(podePublicarWiki(gestor,"financeiro"),true);
 assert.equal(podePublicarWiki(gestor,"ti"),false);
 assert.equal(podePublicarWiki(gestor,"todos"),false);
 for(const setor of ["financeiro","ti","todos"])assert.equal(podePublicarWiki(diretoria,setor),true);
 assert.equal(podePublicarWiki(diretoria,"inexistente"),false);
});

test("11.01: consulta administrativa e Wiki refletem autoridade independente",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={};
 for(const [login,grupo,superusuario,papel,setor] of [
  ["tier-super","Administracao",true,null,null],
  ["tier-admin","Administracao",false,null,null],
  ["tier-dir","Diretoria",false,"diretoria",null],
  ["tier-gestor","Marketing",false,"gestor","financeiro"],
  ["tier-leitor","Marketing",false,"colaborador","financeiro"],
  ["tier-dev","Marketing",false,"desenvolvimento","ti"]
 ]){
  const id=ids[login]=await s.criarConta(login,grupo,{superusuario,pessoa:login});
  if(papel)await s.banco.inserir("core_corp_perfil",{usuario_id:id,papel,setor},{retorno:null});
  const nav=n[login]=s.navegador();await nav.entrar(login);assert.equal((await nav.get("/conhecimento/")).status,200);
 }
 const sup=n["tier-super"],dir=n["tier-dir"],gestor=n["tier-gestor"],admin=n["tier-admin"],leitor=n["tier-leitor"],dev=n["tier-dev"];
 const rota="/administracao/acesso-efetivo/?conta=";
 for(const [login,tier] of [["tier-super","S"],["tier-admin","A"],["tier-dir","A+"],["tier-gestor","B"],["tier-leitor","D"],["tier-dev","D"]]){
  const r=await sup.get(rota+ids[login]);assert.equal(r.status,200);
  assert.ok(r.texto.includes('data-governanca-tier="'+tier+'"'));
 }
 assert.equal((await admin.get(rota+ids["tier-gestor"])).status,403);
 const base={setor:"todos",categoria:"procedimento",titulo:"Manual fictício da governança",conteudo:"Procedimento sintético para testar a autoridade editorial.",confirmar:"1"};
 for(const nav of [leitor,dev])assert.equal((await nav.post("/conhecimento/novo/",base)).status,403);
 for(const nav of [sup,admin]){
  assert.match((await nav.get("/conhecimento/")).texto,/Publicar novo artigo/);
  const institucional=await nav.post("/conhecimento/novo/",{...base,titulo:"Manual administrativo institucional"});assert.equal(institucional.status,303);
  const setorial=await nav.post("/conhecimento/novo/",{...base,setor:"ti",titulo:"Manual administrativo TI"});assert.equal(setorial.status,303);
  assert.equal((await nav.get(setorial.local)).status,200);
  assert.equal((await nav.post(setorial.local+"editar/",{...base,versao:"1",titulo:"Manual administrativo TI revisado"})).status,303);
  assert.equal((await nav.post(setorial.local+"restaurar/",{origem:"1",versao:"2",confirmar:"1"})).status,303);
  assert.equal((await nav.post("/conhecimento/novo/",{...base,setor:"inexistente"})).status,403);
  assert.equal((await nav.post("/conhecimento/novo/",base,{comCsrf:false})).status,403);
  assert.equal((await nav.get("/conhecimento/revisoes/")).status,403);
 }
 const r=await gestor.post("/conhecimento/novo/",base);assert.equal(r.status,303);
 const id=Number(r.local.split("/").filter(Boolean).at(-1));
 assert.equal((await s.banco.um("SELECT setor FROM core_zen_conhecimento WHERE id=?",[id])).setor,"financeiro");
 assert.equal((await dev.get(r.local)).status,404);
 assert.equal((await leitor.post(r.local+"editar/",{...base,versao:"1"})).status,403);
 assert.equal((await dir.post("/conhecimento/novo/",base)).status,303);
 // Compatibilidade com formulário legado: administrador com setor, sem campo público.
 await s.banco.inserir("core_corp_perfil",{usuario_id:ids["tier-admin"],papel:"gestor",setor:"ti"},{retorno:null});
 const legado={...base};delete legado.setor;
 const legadoPub=await admin.post("/conhecimento/novo/",legado);assert.equal(legadoPub.status,303);
 const legadoId=Number(legadoPub.local.split("/").filter(Boolean).at(-1));
 assert.equal((await s.banco.um("SELECT setor FROM core_zen_conhecimento WHERE id=?",[legadoId])).setor,"ti");
 assert.equal((await leitor.get(legadoPub.local)).status,404);
 assert.equal((await admin.post("/conhecimento/novo/",{...legado,setor:""})).status,403);
 assert.match((await gestor.get("/conhecimento/")).texto,/Gestão setorial transitória/);
 await s.banco.executar("UPDATE core_corp_perfil SET papel='colaborador' WHERE usuario_id=?",[ids["tier-gestor"]]);
 assert.equal((await gestor.post(r.local+"editar/",{...base,versao:"1"})).status,403);
 assert.ok((await sup.get(rota+ids["tier-gestor"])).texto.includes('data-governanca-tier="D"'));
});
