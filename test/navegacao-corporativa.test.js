import test from "node:test";
import assert from "node:assert/strict";
import {liberarAba} from "../backend/dominio/configuracao.js";
import {aplicarRegraDoSetor} from "../backend/dominio/superusuario-setor.js";
import {subir} from "./apoio-web.js";
test("06.2: menu institucional conserva escopo e rotas de Marketing e TI",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const perfis=[["nav-mkt","marketing","colaborador"],["nav-fin","financeiro","colaborador"],["nav-ti","ti","colaborador"],["nav-dir",null,"diretoria"]];
 const browsers={};
 for(const [login,setor,papel] of perfis){
  const id=await s.criarConta(login,"Marketing",{pessoa:login,superusuario:papel==="diretoria"});
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  // Quem está em T.I. é superusuário e vê todos os setores (17/12/2026): a conta de teste passa pela mesma regra do portal.
  if(setor==="ti")assert.equal(await aplicarRegraDoSetor(s.banco,id),"promovida");
  if(login==="nav-ti")await s.banco.inserir("core_ti_acesso",{usuario_id:id,setor:"suporte"},{retorno:null});
  const b=s.navegador();await b.entrar(login);browsers[login]=b;
 }
 const menu=texto=>texto.match(/<nav class="navtopo-abas"[\s\S]*?<\/nav>/)?.[0]||"";
 for(const [login,b] of Object.entries(browsers)){
  const root=await b.get("/");assert.equal(root.status,303);assert.equal(root.local,"/meu-dia/");
  const r=await b.get("/meu-dia/");assert.equal(r.status,200);assert.match(r.texto,/Resumo das suas pendências/);assert.match(r.texto,/data-home-unificado/);assert.match(r.texto,/<h1>Início<\/h1>/);assert.doesNotMatch(r.texto,/Visão geral anterior/);
  const html=menu(r.texto);assert.ok(html);
  for(const grupo of ["Minha rotina","Comunicação","Operações","Recursos","Indicadores"])assert.ok(html.includes('aria-label="'+grupo+'"'),login+" "+grupo);
  assert.doesNotMatch(html,/aria-label="Audiência"|title="Meu dia"|title="Visão geral"|title="Nova solicitação"|title="Busca de registros"/);
  assert.match(html,/title="Início"/);
  assert.doesNotMatch(html,/data-shell-group="Trabalho"|title="Trabalho"|title="Minhas tarefas"/);
  assert.match(html,/href="\/demandas\/" title="Minhas demandas"/);
  assert.match(html,/data-shell-group="Biblioteca"/);
  assert.doesNotMatch(html,/data-shell-group="Chamados"/,login+" não deve agrupar os dois destinos");
  assert.equal((html.match(/href="\/chamados\/\?aba=meus" title="Meus chamados"/g)||[]).length,1,login+" destino pessoal único");
  assert.equal((html.match(/href="\/chamados\/fila\/" title="Fila de atendimento"/g)||[]).length,["nav-ti","nav-dir"].includes(login)?1:0,login+" destino operacional autorizado");
  assert.ok(r.texto.includes('data-zen-command-open'));
  assert.ok(r.texto.includes('data-zen-label="Nova solicitação"'));
  assert.ok(!html.includes('href="/trabalho/?aba=nova"'));
  assert.match(html,/href="\/chamados\/\?aba=meus"/);
  assert.equal(html.includes("data-operacao-chamados"),["nav-ti","nav-dir"].includes(login));
  assert.equal(html.includes('aria-label="Marketing"'),["nav-mkt","nav-dir","nav-ti"].includes(login));
  const trabalho=await b.get("/trabalho/");assert.equal(trabalho.status,200);assert.match(menu(trabalho.texto),/href="\/demandas\/" title="Minhas demandas"\s+aria-current="location"/);assert.match(trabalho.texto,/data-module-nav="Trabalho"/);
  const marketing=await b.get("/marketing/");assert.equal(marketing.status,["nav-mkt","nav-dir","nav-ti"].includes(login)?302:404);
  if(marketing.status===302){assert.equal(marketing.local,"/metricas/");const m=await b.get(marketing.local);assert.match(m.texto,/data-metricas-palco/);assert.match(menu(m.texto),/data-shell-group="Marketing"\s+open/);}
  assert.equal((await b.get("/metricas/")).status,["nav-mkt","nav-dir","nav-ti"].includes(login)?200:404);
  assert.equal((await b.get("/insights/")).status,200);
  const meus=await b.get("/chamados/?aba=meus");assert.equal(meus.status,200);
  assert.match(menu(meus.texto),/title="Meus chamados"\s+aria-current="page"/);
  assert.doesNotMatch(menu(meus.texto),/title="Fila de atendimento"\s+aria-current="page"/);
  const fila=await b.get("/chamados/fila/");
  assert.equal(fila.status,["nav-ti","nav-dir"].includes(login)?200:403,login);
  if(fila.status===200){
   assert.match(menu(fila.texto),/title="Fila de atendimento"\s+aria-current="page"/);
   assert.doesNotMatch(menu(fila.texto),/title="Meus chamados"\s+aria-current="page"/);
  }
 }
 assert.equal((await browsers["nav-fin"].get("/chamados/?aba=pendentes")).status,403);
 assert.equal((await browsers["nav-ti"].get("/chamados/?aba=pendentes")).status,200);
});

test("07.9: superusuário de Administração da demo vê Marketing sem ampliar acesso setorial",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 for(const [login,superusuario,setor,papel,grupo] of [
  ["mkt-demo-admin",true,null,"administracao","Administracao"],
  ["mkt-ti-admin",true,"ti","colaborador","Administracao"],
  ["mkt-admin-comum",false,null,"administracao","Administracao"],
  ["mkt-fin-comum",false,"financeiro","colaborador","Marketing"],
  // T.I. é a exceção: o setor faz da conta um superusuário, e ela passa a ver Marketing.
  ["mkt-ti-setor",true,"ti","colaborador","Marketing"],
 ]){
  const id=await s.criarConta(login,grupo,{superusuario:superusuario&&login!=="mkt-ti-setor"});
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  if(login==="mkt-ti-setor")assert.equal(await aplicarRegraDoSetor(s.banco,id),"promovida");
  const b=s.navegador();await b.entrar(login);
  const inicio=await b.get("/meu-dia/");assert.equal(inicio.status,200,login);
  const menu=inicio.texto.match(/<nav class="navtopo-abas"[\s\S]*?<\/nav>/)?.[0]||"";
  assert.equal(menu.includes('title="Marketing"'),superusuario,login);
  for(const destino of ["/marketing/","/marketing/?parcial=principal","/metricas/","/influenciadores/","/perfis/"]){
   const resp=await b.get(destino);
   assert.equal(resp.status,superusuario?(destino.startsWith("/marketing/")?302:200):404,login+" "+destino);
   if(superusuario&&destino.startsWith("/marketing/"))assert.equal(resp.local,"/metricas/"+(destino.includes("?")?"?parcial=principal":""));
  }
 }
});
test("o título da página repete o nome que o menu dá ao destino",async t=>{
 // A pessoa clica em "Comunicados" e caía numa página chamada "Mural" (idem Conversas/Chat e Minhas demandas/Demandas).
 const s=await subir();t.after(()=>s.encerrar());
 await liberarAba(s.banco,"chat",true);
 await s.criarConta("nav-titulos","Marketing",{pessoa:"nav-titulos",superusuario:true});
 const b=s.navegador();await b.entrar("nav-titulos");
 for(const [rota,nome] of [["/demandas/","Minhas demandas"],["/mural/","Comunicados"],["/chat/","Conversas"],["/agenda/","Agenda"],["/projetos/","Projetos"]]){
  const r=await b.get(rota,{seguir:true});assert.equal(r.status,200,rota);
  const menu=r.texto.match(/<nav class="navtopo-abas"[\s\S]*?<\/nav>/)?.[0]||"";
  const atual=menu.match(/aria-current="page"[^>]*>[\s\S]*?<span>([^<]+)<\/span>/)?.[1];
  assert.equal(atual,nome,rota+": item marcado no menu");
  assert.ok(r.texto.includes("<h1>"+nome+"</h1>"),rota+": título da página");
 }
});
