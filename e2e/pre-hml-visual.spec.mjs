// Ensaios de interface com dados exclusivamente fictícios. Nenhuma integração externa.
import test from "node:test";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {chromium} from "playwright";
import {subir,SENHA} from "../test/apoio-web.js";
import {popularDemoCorporativa} from "../backend/banco/popular-demo-corporativa.js";
const out="e2e/artifacts/revisao-geral";
test("05.8.7: auditoria visual dirigida dos módulos, temas e perfis", {timeout:240000},async t=>{
 assert.ok(!process.env.RENDER&&process.env.NODE_ENV!=="production"&&!process.env.TESTE_BANCO&&!process.env.TESTE_DATABASE_URL);
 const s=await subir({env:{ZEN_MEET_SFU:"0"}});let browser;
 t.after(async()=>{try{await browser?.close();}finally{await s.encerrar();}});
 await popularDemoCorporativa(s.banco,{senha:SENHA,senhaAdmin:SENHA,umaVez:true});
 browser=await chromium.launch({headless:true});
 await mkdir(out,{recursive:true});
 const results=[],failures=[];
 const plans=[
  {user:"demo.admin",routes:[["visao","/"],["organograma","/equipe/"],["agenda","/agenda/"],["demandas","/demandas/"],["projetos","/projetos/"],["arquivos","/arquivos/"],["chat","/chat/"],["reunioes","/chat/reunioes/"],["notificacoes","/notificacoes/"],["administracao","/administracao/"],["monitoramento","/administracao/monitoramento/"]]},
  {user:"demo.marketing",routes:[["trabalho","/trabalho/"],["chamados","/chamados/"],["meu-dia","/meu-dia/"]]},
  {user:"demo.diretoria",routes:[["insights","/insights/"]]},
  {user:"demo.financeiro",routes:[["trabalho-financeiro","/trabalho/"]]},
  {user:"demo.suporte",routes:[["fila-suporte","/chamados/"]]}
 ];
 for(const {user,routes} of plans){
  const nav=s.navegador();assert.ok([302,303].includes((await nav.entrar(user)).status));
  const context=await browser.newContext({viewport:{width:1920,height:1080},locale:"pt-BR",reducedMotion:"reduce"});
  await context.addCookies([...nav.cookies].map(([name,value])=>({name,value,url:s.base})));
  await context.route("**/*",route=>{const url=new URL(route.request().url());return url.origin===s.base||["data:","blob:"].includes(url.protocol)?route.continue():route.abort();});
  const page=await context.newPage();let current=null;
  page.on("pageerror",e=>{failures.push({user,route:current,kind:"pageerror",message:e.message.slice(0,300)});});
  try{
   for(const [name,route] of routes){
    current=route;await page.setViewportSize({width:1920,height:1080});
    const response=await page.goto(s.base+route,{waitUntil:"domcontentloaded"});
    if(response?.status()!==200||new URL(page.url()).origin!==s.base||/\/login\/?$/.test(new URL(page.url()).pathname)){
     failures.push({user,route,kind:"navigation",status:response?.status(),finalPath:new URL(page.url()).pathname});continue;
    }
    await page.locator("main").first().waitFor({state:"visible"});
    for(const [width,height] of [[1920,1080],[390,844],[320,720]]){
     await page.setViewportSize({width,height});
     for(const theme of ["dia","noite"]){
      await page.evaluate(theme=>window.ZenTema.escolher(theme),theme);
      await page.waitForFunction(theme=>document.documentElement.dataset.tema===theme,theme);
      // Wait for layout to settle; not a timing assertion.
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const metrics=await page.evaluate(()=>{
       const visible=el=>{const r=el.getBoundingClientRect(),c=getComputedStyle(el);return r.width>0&&r.height>0&&c.visibility!=="hidden"&&c.display!=="none"&&!el.closest("[hidden],[aria-hidden='true']");};
       const main=[...document.querySelectorAll("main,[role='main']")].filter(visible);
       const label=el=>{const ids=(el.getAttribute("aria-labelledby")||"").split(/\s+/).filter(Boolean);return (el.getAttribute("aria-label")||ids.map(id=>document.getElementById(id)?.textContent||"").join(" ")||el.getAttribute("title")||el.innerText||el.querySelector("img[alt]")?.alt||"").trim();};
       const unnamed=[...document.querySelectorAll("button,a[href]")].filter(visible).filter(el=>!label(el)).map(el=>({tag:el.tagName,className:String(el.className).slice(0,90),id:el.id||null})).slice(0,15);
       return {mainCount:main.length,nestedMain:main.some(el=>el.parentElement?.closest("main,[role='main']")),rootOverflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),bodyOverflow:Math.max(0,document.body.scrollWidth-innerWidth),unnamedControls:unnamed};
      });
      results.push({user,module:name,width,theme,...metrics});
      // Two representative widths for every module/theme; 320 only metrics.
      if(width!==320)await page.screenshot({path:out+"/"+name+"-"+width+"-"+theme+".png",animations:"disabled",timeout:15000});
     }
    }
   }
  }finally{await context.close();}
 }
 const report={scope:"Chromium headless; dados fictícios; heurística DOM, não certificação WCAG",checks:results.length,rootOverflow:results.filter(r=>r.rootOverflow>2),multipleMain:results.filter(r=>r.mainCount!==1||r.nestedMain),unnamed:results.filter(r=>r.unnamedControls.length),failures,results};
 await writeFile(out+"/auditoria.json",JSON.stringify(report,null,2));
 console.log("[hml-visual] "+JSON.stringify({checks:report.checks,rootOverflow:report.rootOverflow.map(r=>({module:r.module,width:r.width,theme:r.theme,px:r.rootOverflow})),multipleMain:report.multipleMain.map(r=>({module:r.module,width:r.width,theme:r.theme,count:r.mainCount})),unnamed:report.unnamed.map(r=>({module:r.module,width:r.width,theme:r.theme,count:r.unnamedControls.length})),failures}));
 assert.equal(results.length,plans.reduce((n,p)=>n+p.routes.length*6,0),"Todos os módulos e estados devem ser visitados");
 assert.deepEqual(failures,[],"Navegação e erros JavaScript são bloqueantes; achados visuais ficam no relatório");
});
