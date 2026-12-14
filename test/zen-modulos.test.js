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
 for(const [url,grupo] of [["/demandas/","Trabalho"],["/trabalho/","Trabalho"],["/chat/","Comunicação"],["/chat/reunioes/","Comunicação"],["/chamados/?aba=meus","Meus chamados"],["/chamados/fila/","Fila de atendimento"],["/arquivos/","Biblioteca"],["/conhecimento/","Biblioteca"],["/chat/reunioes/biblioteca/","Biblioteca"],["/equipe/","Pessoas"],["/insights/","Insights"],["/metricas/","Marketing"],["/influenciadores/","Marketing"],["/perfis/","Marketing"],["/administracao/","Administração"],["/conexoes/","Administração"]]){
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
 const chamados=await b.get("/chamados/?aba=meus");assert.equal(chamados.status,200);
 assert.match(chamados.texto,/data-module-nav="Meus chamados" data-chamados-area="meus"/);
 assert.doesNotMatch(chamados.texto,/aria-label="Operação autorizada de chamados"|data-operacao-chamados/);
 assert.equal((await b.get("/chamados/fila/")).status,403);
 assert.equal((await b.get("/chamados/?aba=pendentes")).status,403);
 for(const aba of ["historico","resolvidos","indicadores","permissoes"])assert.equal((await b.get("/chamados/fila/?aba="+aba)).status,403,aba);
 const meusAdmin=await a.get("/chamados/?aba=meus");
 assert.match(meusAdmin.texto,/data-module-nav="Meus chamados"/);
 assert.doesNotMatch(meusAdmin.texto,/aria-label="Operação autorizada de chamados"/);
 const filaAdmin=await a.get("/chamados/fila/");
 assert.equal(filaAdmin.status,200);assert.match(filaAdmin.texto,/data-module-nav="Fila de atendimento" data-chamados-area="fila"/);
 assert.doesNotMatch(filaAdmin.texto,/aria-label="Acompanhamento de chamados"/);
 const insights=await b.get("/insights/");assert.equal(insights.status,200);const nav=insights.texto.match(/<nav class="zen-module-nav"[\s\S]*?<\/nav>/)?.[0]||"";assert.ok(nav);assert.doesNotMatch(nav,/href="\/metricas\/"/);
 assert.equal((await b.get("/metricas/")).status,404);
 const trabalho=await b.get("/trabalho/");assert.match(trabalho.texto,/data-module-nav="Trabalho"/);assert.doesNotMatch(trabalho.texto,/Abrir início/);
});

test("Marketing: tela integral, alias e fragmentos respeitam fontes autorizadas e acesso a cadastros",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const id=await s.criarConta("mkt-fontes","Marketing",{semEquipe:true});
 const equipe=await s.equipeDeTeste("Marketing fontes limitadas",["mkt-fontes"]);
 await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor:"marketing",papel:"colaborador"},{retorno:null});
 const estado=await acessosDaEquipe(s.banco,equipe);
 assert.equal((await salvarAbasDaEquipe(s.banco,equipe,["metricas"],estado.versao,false,["trafego"])).ok,true);
 const mes=new Date().toISOString().slice(0,7)+"-01";
 const base={periodo:mes,alcance:0,conversas:0,observacoes:"",atualizado_em:"2026-01-01 00:00:00.000000"};
 await s.banco.inserir("core_metrica",{...base,canal:"trafego",investimento:1000,leads:11,origem:"meta_ads"});
 await s.banco.inserir("core_metrica",{...base,canal:"google_ads",investimento:500,leads:4,origem:"google_ads"});
 const nav=s.navegador();await nav.entrar("mkt-fontes");
 const alias=await nav.get("/marketing/");assert.equal(alias.status,302);assert.equal(alias.local,"/metricas/");
 const r=await nav.get(alias.local);assert.equal(r.status,200);assert.match(r.texto,/data-module-nav="Marketing"/);assert.match(r.texto,/href="\/marketing\/" title="Marketing" aria-label="Marketing"/);
 assert.match(r.texto,/data-seletor-fontes/);assert.doesNotMatch(r.texto,/data-shell-group="Marketing"/);
 const parcial=await nav.get("/marketing/?parcial=principal");assert.equal(parcial.status,302);assert.equal(parcial.local,"/metricas/?parcial=principal");
 const bloco=await nav.get(parcial.local);assert.equal(bloco.status,200);
 assert.match(bloco.texto,/data-fonte="meta_ads"/);assert.match(bloco.texto,/último valor 11 em/);
 assert.doesNotMatch(bloco.texto,/último valor 15 em|data-fonte="google_ads"|data-fonte="rd_crm"|data-fonte="rd_marketing"|data-fonte="rd_conversas"/);
 assert.equal((await nav.get("/influenciadores/")).status,404);
 const atualizado=await acessosDaEquipe(s.banco,equipe);
 assert.equal((await salvarAbasDaEquipe(s.banco,equipe,["influenciadores"],atualizado.versao,false,[])).ok,true);
 const restrito=await nav.get("/marketing/?parcial=principal");assert.equal(restrito.status,302);assert.equal(restrito.local,"/influenciadores/?parcial=principal");
 const lista=await nav.get(restrito.local);assert.equal(lista.status,200);assert.match(lista.texto,/parceiros cadastrados/);assert.doesNotMatch(lista.texto,/data-fonte=/);
 assert.equal((await nav.get("/metricas/")).status,404);
 const bloqueado=await acessosDaEquipe(s.banco,equipe);
 assert.equal((await salvarAbasDaEquipe(s.banco,equipe,[],bloqueado.versao,false,[])).ok,true);
 assert.equal((await nav.get("/marketing/")).status,404);
 assert.equal((await nav.get("/marketing/?parcial=principal")).status,404);
});
