import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {acessosDaEquipe,salvarAbasDaEquipe} from "../backend/dominio/configuracao.js";
test("Design 3.0: navegação interna dos módulos respeita as autorizações",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const fin=await s.criarConta("shell-fin","Marketing");
 const adm=await s.criarConta("shell-admin","Marketing",{superusuario:true});
 await s.banco.inserir("core_corp_perfil",{usuario_id:fin,setor:"financeiro",papel:"colaborador"},{retorno:null});
 await s.banco.inserir("core_corp_perfil",{usuario_id:adm,setor:null,papel:"diretoria"},{retorno:null});
 const a=s.navegador(),b=s.navegador();await a.entrar("shell-admin");await b.entrar("shell-fin");
 for(const [url,grupo] of [["/demandas/","Trabalho"],["/trabalho/","Trabalho"],["/chat/","Comunicação"],["/chat/reunioes/","Comunicação"],["/chamados/?aba=meus","Chamados"],["/arquivos/","Biblioteca"],["/conhecimento/","Biblioteca"],["/chat/reunioes/biblioteca/","Biblioteca"],["/equipe/","Pessoas"],["/insights/","Insights"],["/marketing/","Marketing"],["/metricas/","Marketing"],["/influenciadores/","Marketing"],["/perfis/","Marketing"],["/administracao/","Administração"],["/conexoes/","Administração"]]){
   let r=await a.get(url);
   if(url==="/chat/"&&r.status===302){assert.match(r.local,/^\/chat\/\d+\/$/);r=await a.get(r.local);}
   assert.equal(r.status,200,url);assert.ok(r.texto.includes('data-module-nav="'+grupo+'"'),url);
 }
 // Conta realista: grupo existente, equipe própria com somente demandas liberadas
 // (Mural e Chamados continuam gerais), sem perfil corporativo.
 const semPerfil=await s.criarConta("shell-sem-perfil","Marketing",{semEquipe:true});
 const equipe=await s.equipeDeTeste("Equipe só demandas",["shell-sem-perfil"]);
 const estado=await acessosDaEquipe(s.banco,equipe);
 assert.equal((await salvarAbasDaEquipe(s.banco,equipe,["demandas"],estado.versao)).ok,true);
 assert.ok(!(await s.banco.um("SELECT usuario_id FROM core_corp_perfil WHERE usuario_id=?",[semPerfil])));
 const c=s.navegador();await c.entrar("shell-sem-perfil");
 const demandas=await c.get("/demandas/");assert.equal(demandas.status,200);
 assert.match(demandas.texto,/title="Minhas demandas"\s+aria-current="page"/);
 assert.doesNotMatch(demandas.texto,/data-shell-group="Trabalho"|data-module-nav="Trabalho"/);
 assert.equal((await c.get("/metricas/")).status,404);assert.equal((await c.get("/marketing/")).status,404);
 const chamados=await b.get("/chamados/?aba=meus");assert.equal(chamados.status,200);assert.doesNotMatch(chamados.texto,/aria-label="Operação autorizada de chamados"/);
 assert.equal((await b.get("/chamados/?aba=pendentes")).status,403);
 const insights=await b.get("/insights/");assert.equal(insights.status,200);const nav=insights.texto.match(/<nav class="zen-module-nav"[\s\S]*?<\/nav>/)?.[0]||"";assert.ok(nav);assert.doesNotMatch(nav,/href="\/metricas\/"/);
 assert.equal((await b.get("/metricas/")).status,404);
 const trabalho=await b.get("/trabalho/");assert.match(trabalho.texto,/data-module-nav="Trabalho"/);assert.doesNotMatch(trabalho.texto,/Abrir início/);
});
