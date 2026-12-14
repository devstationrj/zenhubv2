import test from "node:test";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";
import {subir} from "../test/apoio-web.js";
test("Design 3.0: navegação por módulo e responsividade em viewport real",async t=>{
 const s=await subir();let browser;t.after(async()=>{try{await browser?.close();}finally{await s.encerrar();}});
 const id=await s.criarConta("design-fixture","Marketing",{superusuario:true});
 await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor:null,papel:"diretoria"},{retorno:null});
 const mes=new Date().toISOString().slice(0,7)+"-01";
 await s.banco.inserir("core_metrica",{periodo:mes,canal:"trafego",investimento:1000,leads:11,origem:"meta_ads",alcance:0,conversas:0,observacoes:"",atualizado_em:"2026-01-01 00:00:00.000000"});
 const membro=await s.criarConta("design-distribuicao","Marketing");
 await s.banco.inserir("core_corp_perfil",{usuario_id:membro,setor:"ti",papel:"colaborador"},{retorno:null});
 const nav=s.navegador();await nav.entrar("design-fixture");await nav.get("/trabalho/");
 const criada=await nav.post("/trabalho/nova/",{origem:"financeiro",destino:"ti",titulo:"Distribuição de teste visual",descricao:"Descrição fictícia de demanda para validar a interface.",categoria:"Documentação",prioridade:"normal"});
 assert.equal(criada.status,303);
 browser=await chromium.launch({headless:true});const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce"});
 await ctx.addCookies([...nav.cookies].map(([name,value])=>({name,value,url:s.base})));await ctx.route("**/*",r=>new URL(r.request().url()).origin===s.base?r.continue():r.abort());
 const p=await ctx.newPage();const erros=[];p.on("pageerror",e=>erros.push(e.message));
 const out="e2e/artifacts/insights/design";await mkdir(out,{recursive:true});
 for(const [w,h] of [[1440,900],[768,1024],[390,844]]){
   await p.setViewportSize({width:w,height:h});
   assert.equal((await p.goto(s.base+criada.local)).status(),200);
   const dist=p.locator("[data-distribuicao]");await dist.waitFor();assert.equal(await dist.locator("[data-candidato]").count(),1);
   assert.ok(await dist.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   assert.equal(await dist.locator("select[name=responsavel_id]").inputValue(),"");
   await p.screenshot({path:out+"/distribuicao-"+w+".png"});
   assert.equal((await p.goto(s.base+"/administracao/automacoes/")).status(),200);
   const editor=p.locator("[data-auto-form]").first();
   await editor.locator("[data-auto-preview]").waitFor();
   await editor.locator("select[name=condicao]").selectOption("categoria:internet");
   await editor.locator("select[name=proposta]").selectOption("sugerir_fila:infraestrutura");
   assert.match(await editor.locator("[data-auto-frase]").innerText(),/Internet/);
   await editor.locator("[data-auto-valor]").selectOption("categoria:internet");
   await editor.locator("[data-auto-testar]").click();
   assert.match(await editor.locator("[data-auto-resultado]").innerText(),/Condição atendida/);
   await editor.locator("[data-auto-valor]").selectOption("categoria:sistemas");
   await editor.locator("[data-auto-testar]").click();
   assert.match(await editor.locator("[data-auto-resultado]").innerText(),/Condição não atendida/);
   assert.ok(await editor.locator(".auto-flow").evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   await p.screenshot({path:out+"/automacoes-"+w+".png"});
   assert.equal((await p.goto(s.base+"/administracao/automacoes/auditoria/")).status(),200);
   const audit=p.locator("[data-auto-audit]");await audit.waitFor();
   assert.ok(await audit.evaluate(n=>n.scrollWidth<=n.clientWidth+1));
   await audit.locator("select[name=tipo]").selectOption("simulacao");
   await audit.locator("button[type=submit]").click();
   assert.equal(new URL(p.url()).searchParams.get("tipo"),"simulacao");
   assert.equal(await audit.locator("select[name=tipo]").inputValue(),"simulacao");
   await p.screenshot({path:out+"/auditoria-automacoes-"+w+".png"});
   for(const [url,grupo] of [["/demandas/","Trabalho"],["/trabalho/","Trabalho"],["/chat/","Comunicação"],["/chat/reunioes/","Comunicação"],["/chamados/?aba=meus","Meus chamados"],["/chamados/fila/","Fila de atendimento"],["/arquivos/","Biblioteca"],["/conhecimento/","Biblioteca"],["/insights/","Insights"],["/metricas/","Marketing"],["/influenciadores/","Marketing"],["/perfis/","Marketing"],["/administracao/","Administração"],["/conexoes/","Administração"]]){
     assert.equal((await p.goto(s.base+url)).status(),200,url);
     if(url==="/metricas/"){
       assert.equal(await p.locator('[data-shell-group="Marketing"] .shell-subnav a').count(),2);
       assert.equal(await p.locator('[data-module-nav="Marketing"] .zen-module-tabs a').count(),2);
       assert.ok(await p.locator('[data-chave="leads"]').count());
       assert.equal(await p.locator('[data-shell-group="Marketing"] a[title="Métricas"][aria-current="page"]').count(),1);
       await p.locator('[data-seletor-fontes] a[data-fonte="meta_ads"]').first().click();
       assert.equal(await p.locator('[data-metricas-palco]').getAttribute("data-fonte-ativa"),"meta_ads");
       assert.ok(await p.locator('[data-chave="meta_ads-leads"]').isVisible());
     }
     if(url==="/demandas/"){assert.equal(await p.locator('[data-shell-group="Trabalho"]').count(),0);assert.equal(await p.locator('.navtopo-abas a[title="Minhas demandas"][aria-current="page"]').count(),1);}
     const el=p.locator('[data-module-nav="'+grupo+'"]').first();await el.waitFor();
     assert.equal(await el.evaluate(n=>n.scrollWidth<=n.clientWidth+1),true,grupo+" "+w);
     if(url.startsWith("/chamados/")){
       const fila=url.startsWith("/chamados/fila/");
       assert.equal(await el.getAttribute("data-chamados-area"),fila?"fila":"meus");
       const tabs=el.locator(".zen-ticket-tabs a");
       assert.ok(await tabs.count()>0);
       for(const href of await tabs.evaluateAll(nodes=>nodes.map(n=>n.getAttribute("href"))))assert.ok(href.startsWith(fila?"/chamados/fila/?aba=":"/chamados/?aba="),grupo+" link "+href);
       assert.equal(await el.locator('a[href="/chamados/?aba=novo"]').count(),fila?0:1);
       assert.equal(await p.locator('.navtopo-abas a[title="'+grupo+'"][aria-current="page"]').count(),1);
       assert.equal(await p.locator('.navtopo-abas a[title="'+(fila?"Meus chamados":"Fila de atendimento")+'"][aria-current="page"]').count(),0);
       assert.equal(await p.locator('[data-chamados-area]').count(),1);
       await p.screenshot({path:out+"/"+(fila?"fila-atendimento":"meus-chamados")+"-"+w+".png"});
     }else if(w===390)assert.ok(await el.locator(".zen-module-tabs>a").first().evaluate(n=>n.getBoundingClientRect().height>=44),grupo+" alvo");
     if(url==="/trabalho/"||url==="/insights/"||url==="/metricas/")await p.screenshot({path:out+"/"+grupo+"-"+w+".png"});
   }
 }
 assert.deepEqual(erros,[]);
});
