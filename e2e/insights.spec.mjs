import test from "node:test";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {subir} from "../test/apoio-web.js";
const out="e2e/artifacts/insights";
test("07.7: dashboard, exportação, TV Full HD/4K e revogação em navegador",async t=>{
 assert.ok(!process.env.RENDER&&!process.env.TESTE_BANCO&&!process.env.TESTE_DATABASE_URL&&process.env.NODE_ENV!=="production");
 const s=await subir();let browser;
 t.after(async()=>{try{await browser?.close();}finally{await s.encerrar();}});
 const diretor=await s.criarConta("fixture-diretor","Diretoria");
 const tv=await s.criarConta("fixture-tv","Diretoria");
 const fin=await s.criarConta("fixture-fin","Marketing");
 const cad=await s.criarConta("fixture-cad","Marketing");
 for(const [usuario_id,setor,papel] of [[diretor,null,"diretoria"],[fin,"financeiro","colaborador"],[cad,"cadastro","colaborador"]])await s.banco.inserir("core_corp_perfil",{usuario_id,setor,papel},{retorno:null});
 const stamp="2026-12-01T12:00:00.000Z";
 await s.banco.inserir("core_insights_tv",{usuario_id:tv,setor:"financeiro",ativo:1,atualizado_em:stamp},{retorno:null});
 for(const [id,n] of [[fin,1],[cad,2]])for(let j=0;j<n;j++)await s.banco.inserir("core_ti_chamado",{solicitante_id:id,tipo:"incidente",setor:"infraestrutura",categoria:"internet",titulo:"Título privado sintético "+id,descricao:"Descrição privada sintética",status:"triagem",prioridade:"P1",criado_em:stamp,atualizado_em:stamp,prazo_resposta:stamp});
 browser=await chromium.launch({headless:true});
 await mkdir(out,{recursive:true});
 const errors=[];
 async function abrir(user){
  const nav=s.navegador();assert.ok([302,303].includes((await nav.entrar(user)).status));
  const ctx=await browser.newContext({viewport:{width:1920,height:1080},locale:"pt-BR",acceptDownloads:true});
  await ctx.addCookies([...nav.cookies].map(([name,value])=>({name,value,url:s.base})));
  await ctx.route("**/*",r=>new URL(r.request().url()).origin===s.base?r.continue():r.abort());
  const p=await ctx.newPage();p.on("pageerror",e=>errors.push(e.message));return p;
 }
 const painel=await abrir("fixture-diretor"),periodo="?inicio=2026-12-01&fim=2026-12-31";
 assert.equal((await painel.goto(s.base+"/insights/"+periodo)).status(),200);
 await painel.locator("[data-insights-alertas]").waitFor();
 if(await painel.locator('[data-shell-group="Trabalho"]').count()){
   const trabalho=painel.locator('[data-shell-group="Trabalho"]');
   assert.equal(await trabalho.getAttribute("open"),null);
   await trabalho.locator("summary").click();assert.notEqual(await trabalho.getAttribute("open"),null);
   await trabalho.locator("summary").click();assert.equal(await trabalho.getAttribute("open"),null);
   await painel.locator("[data-zen-command-open]").click();await painel.locator("[data-zen-query]").fill("Nova solicitação");
   assert.equal(await painel.locator('[data-zen-results] a[href="/trabalho/?aba=nova"]').count(),1);
   await painel.locator("[data-zen-command-close]").click();
 }
 assert.equal(await painel.locator('[data-ti-kpi="total"]').textContent(),"3");
 for(const tema of ["dia","noite"]){
  await painel.evaluate(v=>window.ZenTema.escolher(v),tema);
  const tokens=await painel.evaluate(()=>{const s=getComputedStyle(document.documentElement);return {brand:s.getPropertyValue("--zen-brand").trim(),fundo:s.getPropertyValue("--ground").trim(),accent:s.getPropertyValue("--accent").trim()};});
  if(tokens.brand){assert.equal(tokens.brand,"#0755c5");assert.equal(tokens.fundo,tema==="dia"?"#f5f8fc":"#0b111b");assert.equal(tokens.accent,tema==="dia"?"#0755c5":"#2563ce");}
  await painel.screenshot({path:out+"/dashboard-"+tema+".png",fullPage:true});
 }
 const download= painel.waitForEvent("download");await painel.locator('[data-insights-export="xlsx"]').click();await (await download).saveAs(out+"/zen-insights.xlsx");
 const csv=await painel.request.get(s.base+"/insights/"+periodo+"&exportar=csv");assert.equal(csv.status(),200);
 assert.match(csv.headers()["content-type"],/text\/csv/);assert.match(await csv.text(),/"Chamados registrados";3;/);
 await writeFile(out+"/zen-insights.csv",await csv.body());
 const tela=await abrir("fixture-tv");await tela.bringToFront();
 await tela.clock.install();
 assert.equal((await tela.goto(s.base+"/insights/"+periodo+"&modo=tv")).status(),200);
 await tela.locator("[data-tv-payload]").waitFor();
 assert.match(await tela.locator('[data-tv-slide="chamados"]').textContent(),/Registrados1/);
 assert.doesNotMatch(await tela.content(),/Título privado sintético|Descrição privada sintética|chat-rapido/);
 assert.equal(await tela.locator("[data-tv-slide]").count(),5);
 await tela.locator("[data-tv-pause]").click();
 for(const [w,h] of [[1920,1080],[3840,2160]]){
  await tela.setViewportSize({width:w,height:h});
  for(let i=0;i<5;i++){
   const vis=tela.locator("[data-tv-slide]:visible");assert.equal(await vis.count(),1);
   const medida=await vis.evaluate(el=>({largura:document.documentElement.scrollWidth,w:innerWidth,bottom:el.getBoundingClientRect().bottom,h:innerHeight}));
   assert.ok(medida.largura<=medida.w+1,"Overflow horizontal");assert.ok(medida.bottom<=medida.h+1,"Painel ultrapassa altura");
   const nome=await vis.getAttribute("data-tv-slide");await tela.screenshot({path:out+"/tv-"+w+"-"+nome+".png"});
   await tela.locator("[data-tv-next]").click();
  }
 }
 const atual=await tela.locator("[data-tv-slide]:visible").getAttribute("data-tv-slide");
 await tela.clock.runFor(21000);assert.equal(await tela.locator("[data-tv-slide]:visible").getAttribute("data-tv-slide"),atual);
 await tela.locator("[data-tv-pause]").click();await tela.clock.runFor(21000);
 assert.notEqual(await tela.locator("[data-tv-slide]:visible").getAttribute("data-tv-slide"),atual);
 await s.banco.executar("UPDATE core_insights_tv SET ativo=0 WHERE usuario_id=?",[tv]);
 const refresh=tela.waitForResponse(r=>r.url().includes("modo=tv")&&r.request().resourceType()==="fetch");
 await tela.clock.runFor(20000);assert.equal((await refresh).status(),403);
 await tela.locator("[data-tv-payload]").waitFor({state:"hidden"});
 assert.match(await tela.locator("[data-tv-status]").textContent(),/revogado/);
 assert.deepEqual(errors,[]);
});
