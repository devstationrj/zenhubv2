import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
test("06.2: menu institucional conserva escopo e rotas de Marketing e TI",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const perfis=[["nav-mkt","marketing","colaborador"],["nav-fin","financeiro","colaborador"],["nav-ti","ti","colaborador"],["nav-dir",null,"diretoria"]];
 const browsers={};
 for(const [login,setor,papel] of perfis){
  const id=await s.criarConta(login,"Marketing",{pessoa:login,superusuario:papel==="diretoria"});
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  if(login==="nav-ti")await s.banco.inserir("core_ti_acesso",{usuario_id:id,setor:"suporte"},{retorno:null});
  const b=s.navegador();await b.entrar(login);browsers[login]=b;
 }
 const menu=texto=>texto.match(/<nav class="navtopo-abas"[\s\S]*?<\/nav>/)?.[0]||"";
 for(const [login,b] of Object.entries(browsers)){
  const root=await b.get("/");assert.equal(root.status,303);assert.equal(root.local,"/meu-dia/");
  const r=await b.get("/meu-dia/");assert.equal(r.status,200);assert.match(r.texto,/Resumo das suas pendências/);
  const html=menu(r.texto);assert.ok(html);
  for(const grupo of ["Minha rotina","Comunicação","Operações","Recursos","Indicadores"])assert.ok(html.includes('aria-label="'+grupo+'"'),login+" "+grupo);
  assert.doesNotMatch(html,/aria-label="Audiência"/);
  assert.match(html,/href="\/chamados\/\?aba=meus"/);
  assert.equal(html.includes("data-operacao-chamados"),["nav-ti","nav-dir"].includes(login));
  assert.equal(html.includes('aria-label="Marketing"'),["nav-mkt","nav-dir"].includes(login));
  assert.equal((await b.get("/metricas/")).status,["nav-mkt","nav-dir"].includes(login)?200:404);
  assert.equal((await b.get("/insights/")).status,200);
 }
 assert.equal((await browsers["nav-fin"].get("/chamados/?aba=pendentes")).status,403);
 assert.equal((await browsers["nav-ti"].get("/chamados/?aba=pendentes")).status,200);
});
