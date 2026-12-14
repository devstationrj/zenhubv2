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
 const results=[],failures=[],interactions=[];
 const plans=[
  {user:"demo.admin",routes:[["visao","/"],["organograma","/equipe/"],["agenda","/agenda/"],["demandas","/demandas/"],["projetos","/projetos/"],["arquivos","/arquivos/"],["chat","/chat/"],["reunioes","/chat/reunioes/"],["notificacoes","/notificacoes/"],["administracao","/administracao/"],["monitoramento","/administracao/monitoramento/"],["perfil","/contas/perfil/"],["onboarding","/primeiros-passos/"],["perfis-setoriais","/administracao/perfis-setoriais/"],["acesso-efetivo","/administracao/acesso-efetivo/"]]},
  {user:"demo.marketing",routes:[["trabalho","/trabalho/"],["nova-solicitacao","/trabalho/?aba=nova"],["aprovacoes","/trabalho/?aba=aprovacoes"],["conhecimento","/conhecimento/"],["chamados","/chamados/"],["meu-dia","/meu-dia/"],["metricas","/metricas/"],["influenciadores","/influenciadores/"]]},
  {user:"demo.diretoria",routes:[["insights","/insights/"],["wiki-diretoria","/conhecimento/"]]},
  {user:"demo.financeiro",routes:[["trabalho-financeiro","/trabalho/"],["wiki-financeiro","/conhecimento/"]]},
  {user:"demo.suporte",routes:[["fila-suporte","/chamados/fila/"],["chamados-suporte","/chamados/?aba=meus"]]}
 ];
 for(const {user,routes} of plans){
  const nav=s.navegador();assert.ok([302,303].includes((await nav.entrar(user)).status));
  // Segurança não depende de esconder itens no menu: conferir também HTTP direto.
  const acessoMarketing=["demo.admin","demo.marketing","demo.diretoria"].includes(user);
  for(const rota of ["/metricas/","/influenciadores/","/marketing/"]){
   const resposta=await nav.get(rota,{seguir:true});
   assert.equal(resposta.status,acessoMarketing?200:404,`${user}: acesso direto ${rota}`);
  }
  if(!acessoMarketing)assert.equal((await nav.get("/perfis/")).status,404,`${user}: perfis institucionais restritos`);
  const acessoAdmin=["demo.admin","demo.diretoria"].includes(user);
  const consulta=await nav.get("/administracao/acesso-efetivo/");
  if(acessoAdmin)assert.equal(consulta.status,200,`${user}: consulta administrativa`);
  else assert.ok([403,404].includes(consulta.status),`${user}: consulta administrativa deve ser negada, recebido ${consulta.status}`);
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
    if(name==="meu-dia"){assert.equal(await page.locator("main .zen-home-intro").count(),1);assert.ok(await page.locator("main .zen-home-stat").count()>=3);}
    if(name==="onboarding"){
     const progresso=page.getByRole("progressbar",{name:"Progresso dos primeiros passos"});
     assert.equal(await progresso.count(),1);
     const revisao=page.getByRole("button",{name:"Confirmar revisão: Revisar meu perfil"});
     assert.equal(await revisao.count(),1);
     await page.setViewportSize({width:320,height:720});
     await revisao.focus();
     assert.ok(await revisao.evaluate(el=>{const c=getComputedStyle(el);return c.outlineStyle!=="none"&&parseFloat(c.outlineWidth)>=2;}),"Foco visível no checklist");
     assert.ok(await revisao.evaluate(el=>el.getBoundingClientRect().height>=44),"Controle móvel com alvo de 44px");
     await page.setViewportSize({width:1920,height:1080});
    }
    if(name==="perfil"){
     assert.equal(await page.locator("main #integracoes-calendario.perfil-integracoes").count(),1,"Integrações dentro do conteúdo principal");
     assert.equal(await page.locator("main #perfil-aniversario").count(),1,"Aniversário dentro do conteúdo principal");
     assert.equal(await page.locator("#perfil-aniversario form").count(),1,"Formulário independente do aniversário");
     assert.equal(await page.locator("form form").count(),0,"Sem formulários aninhados");
     assert.equal(await page.locator("main .perfil-integracoes #google-agenda").count(),1);
     assert.equal(await page.locator("main .perfil-integracoes #apple-agenda").count(),1);
     assert.equal(await page.locator(".perfil-google-agenda").count(),2);
     assert.equal(await page.locator(".perfil-form .perfil-google-agenda").count(),0,"Sem formulários aninhados");
     assert.ok(await page.evaluate(()=>{const p=document.querySelector(".pagina-perfil");return p&&p.getAttribute("class").length<300&&!p.getAttribute("class").includes("<section");}),"Classe da página não contém HTML");
    }
    const menu=page.locator("nav.navtopo-abas");
    const ponto=`${user} ${route}`;
    const rotina=menu.getByRole("group",{name:"Minha rotina",exact:true});
    assert.equal(await rotina.count(),1,`${ponto}: Minha rotina única`);
    const inicio=rotina.getByRole("link",{name:"Início",exact:true});
    assert.equal(await inicio.count(),1,`${ponto}: Início unifica Meu dia e Visão geral`);
    assert.equal(await inicio.getAttribute("href"),"/meu-dia/");
    for(const antigo of ["Meu dia","Visão geral","Trabalho"]){
     assert.equal(await menu.getByRole("link",{name:antigo,exact:true}).count(),0,`${ponto}: sem link legado ${antigo}`);
    }
    const demandas=rotina.getByRole("link",{name:"Minhas demandas",exact:true});
    assert.equal(await demandas.count(),1,`${ponto}: Minhas demandas sem duplicidade`);
    assert.ok(["/demandas/","/trabalho/"].includes(await demandas.getAttribute("href")),`${ponto}: destino de demandas válido`);
    assert.equal(await menu.getByRole("group",{name:"Audiência",exact:true}).count(),0);
    const indicadores=menu.getByRole("group",{name:"Indicadores",exact:true});
    assert.equal(await indicadores.count(),1,`${ponto}: Indicadores corporativos`);
    // Summary não é um role=group. Inspecionar os dois formatos reais sem
    // ignorar conteúdo de acordeões recolhidos (incluindo links não autorizados).
    const marketing=menu.locator('summary[aria-label="Marketing"], a[aria-label="Marketing"]');
    assert.equal(await marketing.count(),acessoMarketing?1:0,`${ponto}: entrada Marketing`);
    const metricas=menu.locator('a[href="/metricas/"]');
    const influenciadores=menu.locator('a[href="/influenciadores/"]');
    assert.equal(await metricas.count(),acessoMarketing?1:0,`${ponto}: Métricas`);
    assert.equal(await influenciadores.count(),acessoMarketing?1:0,`${ponto}: Influenciadores`);
    if(acessoMarketing){
     const grupo=indicadores.locator('details[data-shell-group="Marketing"]');
     assert.equal(await grupo.count(),1,`${ponto}: acordeão com os dois módulos autorizados`);
     assert.equal(await grupo.locator('a[href="/metricas/"]').getAttribute("title"),"Métricas");
     assert.equal(await grupo.locator('a[href="/influenciadores/"]').getAttribute("title"),"Influenciadores");
     if(name==="metricas"||name==="influenciadores"){
      assert.ok(await grupo.evaluate(el=>el.open),`${ponto}: acordeão aberto no módulo ativo`);
      assert.equal(await grupo.locator('a[aria-current="page"]').getAttribute("href"),route);
     }
    }else{
     assert.equal(await page.locator('[data-shell-actions] a[href="/metricas/"], [data-shell-actions] a[href="/influenciadores/"], [data-shell-actions] a[href="/perfis/"]').count(),0,`${ponto}: sem atalhos de Marketing`);
    }
    assert.equal(await menu.locator("[data-operacao-chamados]").count(),(acessoAdmin||user==="demo.suporte")?1:0,`${ponto}: fila reservada ao prestador ou superusuário`);
    assert.ok(await menu.locator('[aria-current="page"]').count()<=1,`${ponto}: Uma única página ativa no menu`);
    if(name==="chat"){
     assert.equal(await page.locator(".zen-chat-flutuante").count(),0,"Atalho rápido não deve ser renderizado no módulo Chat");
    }
    if(name==="visao"||name==="reunioes"){
     assert.equal(await page.locator(".zen-chat-flutuante").count(),1,"Atalho permanece fora do módulo Chat");
    }
    for(const [width,height] of [[1920,1080],[1440,900],[768,1024],[390,844],[320,720]]){
     await page.setViewportSize({width,height});
     for(const theme of ["dia","noite"]){
      await page.evaluate(theme=>window.ZenTema.escolher(theme),theme);
      await page.waitForFunction(theme=>document.documentElement.dataset.tema===theme,theme);
      // Wait for layout to settle; not a timing assertion.
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const metrics=await page.evaluate(()=>{
       const visible=el=>{
        const r=el.getBoundingClientRect(),c=getComputedStyle(el);
        if(!(r.width>0&&r.height>0)||c.visibility==="hidden"||c.display==="none"||el.closest("[hidden],[aria-hidden='true']"))return false;
        for(let parent=el.parentElement;parent;parent=parent.parentElement){
         if(parent.tagName==="DETAILS"&&!parent.open){
          const summary=[...parent.children].find(child=>child.tagName==="SUMMARY");
          if(!summary?.contains(el))return false;
         }
        }
        return true;
       };
       const main=[...document.querySelectorAll("main,[role='main']")].filter(visible);
       const label=el=>{const ids=(el.getAttribute("aria-labelledby")||"").split(/\s+/).filter(Boolean);return (el.getAttribute("aria-label")||ids.map(id=>document.getElementById(id)?.textContent||"").join(" ")||el.getAttribute("title")||el.innerText||el.querySelector("img[alt]")?.alt||"").trim();};
       const selector=el=>{const parts=[];for(let p=el;p&&p!==document.body&&parts.length<5;p=p.parentElement){if(p.id){parts.unshift("#"+CSS.escape(p.id));break;}const classes=[...p.classList].slice(0,3).map(c=>"."+CSS.escape(c)).join("");const siblings=p.parentElement?[...p.parentElement.children].filter(x=>x.tagName===p.tagName):[];parts.unshift(p.tagName.toLowerCase()+classes+(siblings.length>1?":nth-of-type("+(siblings.indexOf(p)+1)+")":""));}return parts.join(" > ");};
       const unnamed=[];
       const inspectControls=root=>{
        for(const el of root.querySelectorAll("button,a[href]")){
         if(visible(el)&&!label(el)){
          const item={tag:el.tagName,selector:selector(el),className:String(el.className).slice(0,90),id:el.id||null,action:el.getAttribute("data-acao")||el.getAttribute("name")||null};
          if(!unnamed.some(x=>x.selector===item.selector))unnamed.push(item);
         }
        }
       };
       inspectControls(document);
       // A closed details can have non-zero child rectangles in Chromium;
       // audit its real controls in the open state, then restore the UI.
       for(const details of document.querySelectorAll("details:not([open])")){
        if(!visible(details))continue;
        details.open=true;
        try{inspectControls(details);}finally{details.open=false;}
       }
       const rootOverflow=Math.max(0,document.documentElement.scrollWidth-innerWidth);
       const overflowSources=rootOverflow>2?[...document.body.querySelectorAll("*")].filter(el=>el instanceof HTMLElement&&visible(el)).map(el=>{
        const rect=el.getBoundingClientRect(),style=getComputedStyle(el);let ancestor=el.parentElement,clipped=false;
        for(;ancestor&&ancestor!==document.body&&ancestor!==document.documentElement;ancestor=ancestor.parentElement){const a=getComputedStyle(ancestor),r=ancestor.getBoundingClientRect();if(/^(auto|scroll|hidden|clip)$/.test(a.overflowX)&&r.right<=innerWidth+2&&r.left>=-2){clipped=true;break;}}
        return {selector:selector(el),right:Math.round(rect.right),left:Math.round(rect.left),width:Math.round(rect.width),scrollWidth:el.scrollWidth,overflowX:style.overflowX,minWidth:style.minWidth,display:style.display,clipped,excess:Math.max(0,rect.right-innerWidth,-rect.left)};
       }).filter(x=>!x.clipped&&x.excess>2).sort((a,b)=>b.excess-a.excess).slice(0,12):[];
       // Record residual outlines for inspection; not all borders are defects.
       const actionButtons=[...document.querySelectorAll(".btn")].filter(visible);
       const outlinedButtons=actionButtons.flatMap(el=>{
        const c=getComputedStyle(el);
        return parseFloat(c.borderTopWidth)>0&&c.borderTopStyle!=="none"&&!["transparent","rgba(0, 0, 0, 0)"].includes(c.borderTopColor)?[{selector:selector(el),label:label(el).slice(0,80),color:c.borderTopColor}]:[];
       });
       return {mainCount:main.length,nestedMain:main.some(el=>el.parentElement?.closest("main,[role='main']")),rootOverflow,bodyOverflow:Math.max(0,document.body.scrollWidth-innerWidth),unnamedControls:unnamed,overflowSources,buttonCount:actionButtons.length,outlinedButtons};
      });
      results.push({user,module:name,width,theme,...metrics});
      // Two representative widths for every module/theme; 320 only metrics.
      if(width===1920||width===390)await page.screenshot({path:out+"/"+name+"-"+width+"-"+theme+".png",animations:"disabled",timeout:15000});
     }
    }
    if(name==="visao"){
     const quick=page.locator(".zen-chat-flutuante"),panel=quick.locator(".zen-chat-painel"),launcher=quick.locator("[data-gaveta-abrir]");
     await page.setViewportSize({width:390,height:844});
     await launcher.click();await panel.waitFor({state:"visible"});
     const item=panel.locator("[data-rapido-conversa]").first();
     await item.waitFor({state:"visible"});
     await item.click();
     const input=panel.getByRole("textbox",{name:"Mensagem",exact:true});
     await input.waitFor({state:"visible"});
     await input.fill("Mensagem fictícia não enviada");
     for(const [width,height] of [[390,844],[320,568],[390,400]]){
      await page.setViewportSize({width,height});
      // A VisualViewport emite resize de forma assíncrona. Aguardar o
      // layout observável, mantendo a mesma condição de geometria bloqueante.
      await page.waitForFunction(({width,height})=>{
       const p=document.querySelector(".zen-chat-painel"),f=p?.querySelector(".zen-rapido-form textarea");
       if(!p||!f)return false;
       const b=p.getBoundingClientRect(),r=f.getBoundingClientRect();
       return b.width>0&&r.height>0&&b.x>=-1&&b.right<=width+1&&r.bottom<=height+1;
      },{width,height},{timeout:2500});
      const bounds=await panel.boundingBox(),field=await input.boundingBox();
      assert.ok(bounds&&field&&bounds.x>=-1&&bounds.x+bounds.width<=width+1&&field.y+field.height<=height+1,"Painel e compositor dentro da viewport "+JSON.stringify({width,height,bounds,field}));
      assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+2),"Sem overflow horizontal do chat rápido");
     }
     await page.setViewportSize({width:390,height:844});
     await page.screenshot({path:out+"/chat-rapido-mobile.png",animations:"disabled"});
     await panel.getByRole("button",{name:"Voltar às conversas"}).click();
     await panel.locator("[data-gaveta-bloco]").waitFor({state:"visible"});
     await panel.getByRole("button",{name:"Fechar chat"}).click();
     await panel.waitFor({state:"hidden"});
     assert.ok(await launcher.evaluate(el=>document.activeElement===el),"Foco retorna ao atalho");
     interactions.push("chat rápido: abrir, navegar, compositor em viewport curta, voltar e fechar");
     const shell=page.locator("[data-shell-tools]"),opener=page.locator("[data-menu-abrir]"),drawer=page.locator("#menu-principal");
     for(const [width,height] of [[320,720],[390,844]]){
      await page.setViewportSize({width,height});
      await page.waitForFunction(()=>document.querySelector("[data-shell-tools]")?.parentElement?.hasAttribute("data-shell-mobile"));
      assert.equal(await shell.count(),1);
      const conta=shell.locator("[data-conta-topo]");assert.equal(await conta.count(),1);
      await conta.locator("summary").click();await conta.locator(".zen-conta-menu").waitFor({state:"visible"});
      const contaRect=await conta.locator(".zen-conta-menu").boundingBox();assert.ok(contaRect&&contaRect.x>=-1&&contaRect.x+contaRect.width<=width+1);
      await page.keyboard.press("Escape");assert.equal(await conta.getAttribute("open"),null);
      await opener.click();await drawer.locator("[data-menu-fechar]").waitFor({state:"visible"});
      assert.equal(await opener.getAttribute("aria-expanded"),"true");
      await page.keyboard.press("Escape");
      assert.equal(await opener.getAttribute("aria-expanded"),"false");
      assert.ok(await opener.evaluate(el=>document.activeElement===el));
      const bell=shell.locator('[data-gaveta="sino"] [data-gaveta-abrir]'),notificationPanel=page.locator("#zen-notificacoes-painel");
      await bell.click();await notificationPanel.waitFor({state:"visible"});
      const rect=await notificationPanel.boundingBox();assert.ok(rect&&rect.x>=-1&&rect.x+rect.width<=width+1);
      await page.keyboard.press("Escape");await notificationPanel.waitFor({state:"hidden"});
      await page.screenshot({path:out+"/shell-mobile-"+width+".png",animations:"disabled"});
     }
     await page.setViewportSize({width:1440,height:900});
     await page.waitForFunction(()=>document.querySelector("[data-shell-tools]")?.parentElement?.hasAttribute("data-shell-desktop"));
     assert.equal(await page.locator(".navtopo-conta").count(),0);
     assert.equal(await page.locator(".barra-topo [aria-label='Nova demanda']").count(),0);
     const searchRect=await shell.locator("[data-zen-command-open]").boundingBox(),headerRect=await page.locator(".barra-topo").boundingBox();
     assert.ok(searchRect&&headerRect&&Math.abs(searchRect.x+searchRect.width/2-headerRect.x-headerRect.width/2)<4);
     for(const width of [901,1024,1280,1440]){
      await page.setViewportSize({width,height:900});
      const geometry=await page.locator(".barra-topo").evaluate(el=>{
       const r=x=>x.getBoundingClientRect(),b=r(el),l=r(el.querySelector(".trilha")),s=r(el.querySelector("[data-zen-command-open]")),a=r(el.querySelector("[data-shell-actions-topo]"));
       return {center:Math.abs((s.left+s.right-b.left-b.right)/2),left:l.right,searchLeft:s.left,searchRight:s.right,actionsLeft:a.left,actionsRight:a.right,headerRight:b.right};
      });
      assert.ok(geometry.center<4&&geometry.left<=geometry.searchLeft+1&&geometry.searchRight<=geometry.actionsLeft+1&&geometry.actionsRight<=geometry.headerRight+1,"Cabeçalho sem sobreposição "+JSON.stringify({width,geometry}));
     }
     const skip=page.locator(".zen-skip-link");await skip.focus();await page.keyboard.press("Enter");assert.equal(await page.locator("#zen-conteudo").evaluate(el=>document.activeElement===el),true);
     const collapse=page.locator("[data-nav-alternar]");
     const before=await collapse.getAttribute("aria-expanded");
     await collapse.click();assert.notEqual(await collapse.getAttribute("aria-expanded"),before);
     await collapse.click();assert.equal(await collapse.getAttribute("aria-expanded"),before);
     interactions.push("app shell: navegação móvel, sino, foco e recolhimento");

     // Exercitar o modal real de comandos em ambos os temas, sem alterar registros.
     const command=page.locator("dialog[data-zen-command]");
     const commandTrigger=page.locator("[data-zen-command-open]").first();
     for(const theme of ["dia","noite"]){
      await page.evaluate(theme=>window.ZenTema.escolher(theme),theme);
      await page.waitForFunction(theme=>document.documentElement.dataset.tema===theme,theme);
      for(const [width,height] of [[390,844],[320,568],[1440,900]]){
       await page.setViewportSize({width,height});
       await commandTrigger.click();
       await command.waitFor({state:"visible"});
       const query=command.locator("[data-zen-query]");
       await query.fill("agenda");
       await query.press("ArrowDown");assert.ok(await command.locator("[data-zen-results] a").first().evaluate(el=>document.activeElement===el));
       await page.keyboard.press("ArrowUp");assert.ok(await query.evaluate(el=>document.activeElement===el));
       const metrics=await command.evaluate(el=>{
        const r=el.getBoundingClientRect(),s=getComputedStyle(el),field=el.querySelector("[data-zen-query]");
        const f=getComputedStyle(field);
        return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth,radius:parseFloat(s.borderTopLeftRadius),fieldRadius:parseFloat(f.borderTopLeftRadius),focus:document.activeElement===field};
       });
       assert.ok(metrics.left>=-1&&metrics.right<=width+1&&metrics.top>=-1&&metrics.bottom<=height+1,"Modal contido na viewport");
       assert.ok(metrics.scrollWidth<=metrics.clientWidth+2,"Sem overflow horizontal do modal");
       assert.equal(metrics.radius,16);assert.equal(metrics.fieldRadius,9);assert.ok(metrics.focus);
       if(width===390)await page.screenshot({path:out+"/comandos-soft-"+theme+".png",animations:"disabled"});
       await command.locator("[data-zen-command-close]").click();
       await command.waitFor({state:"hidden"});
      }
     }
     interactions.push("modal: busca, foco, geometria e raios em seis combinações de viewport/tema");

    }
    if(name==="reunioes"){
     await page.locator('[data-zen-meet-tab="create"]').click();
     const form=page.locator("[data-meet-invite-form]");
     const mode=form.locator(".zen-meet-mode");
     const now=mode.locator('[data-zen-meet-mode="now"]'),schedule=mode.locator('[data-zen-meet-mode="schedule"]');
     const date=form.locator('[name="inicio"]'),submit=form.locator('button[name="modo"]');
     const firstGroup=form.locator("[data-meet-group]").first();
     for(const theme of ["dia","noite"]){
      await page.evaluate(theme=>window.ZenTema.escolher(theme),theme);
      for(const [width,height] of [[1440,900],[390,844],[320,720]]){
       await page.setViewportSize({width,height});
       await schedule.click();
       assert.equal(await schedule.getAttribute("aria-pressed"),"true");
       assert.ok(await date.isEnabled());assert.equal(await date.getAttribute("required"),"");
       assert.equal(await submit.filter({visible:true}).count(),1);
       assert.equal(await submit.filter({visible:true}).getAttribute("value"),"agendar");
       await now.click();assert.equal(await now.getAttribute("aria-pressed"),"true");
       assert.ok(await date.isDisabled());
       assert.equal(await submit.filter({visible:true}).getAttribute("value"),"agora");
       assert.ok(await submit.filter({visible:true}).evaluate(el=>{const s=getComputedStyle(el);return parseFloat(s.borderTopWidth)===0||s.borderTopColor==="rgba(0, 0, 0, 0)"||s.borderTopColor==="transparent";}),"CTA de reunião sem contorno decorativo");
       const styles=await form.evaluate(el=>{
        const choice=el.querySelector(".zen-choice"),group=el.querySelector("[data-meet-group]"),review=el.querySelector(".invite-review");
        return {choice:getComputedStyle(choice).borderTopWidth,group:getComputedStyle(group).borderTopWidth,review:getComputedStyle(review).borderTopWidth,overflow:document.documentElement.scrollWidth-innerWidth};
       });
       assert.equal(styles.choice,"0px");assert.equal(styles.group,"0px");assert.equal(styles.review,"0px");
       const field=form.locator('input[name="titulo"]');
       await now.focus();
       const fieldStyle=await field.evaluate(el=>{const s=getComputedStyle(el);return {top:s.borderTopColor,bottom:s.borderBottomColor};});
       assert.ok(["transparent","rgba(0, 0, 0, 0)"].includes(fieldStyle.top),"Campo sem moldura externa");
       assert.ok(!["transparent","rgba(0, 0, 0, 0)"].includes(fieldStyle.bottom),"Linha funcional visível");
       await field.focus();await page.waitForFunction(()=>{const el=document.querySelector('[data-meet-invite-form] input[name="titulo"]');if(!el||document.activeElement!==el)return false;const s=getComputedStyle(el);return (s.outlineStyle!=="none"&&parseFloat(s.outlineWidth)>=2)||(s.boxShadow!=="none"&&s.borderTopColor!==s.backgroundColor);},{},{timeout:2500});
       await now.focus();
       const capacity=form.locator(".zen-meet-capacity");
       if(await capacity.evaluate(el=>el.open))await capacity.locator("summary").click();
       await capacity.locator("summary").click();assert.ok(await capacity.evaluate(el=>el.open));
       await capacity.locator("summary").click();assert.ok(!(await capacity.evaluate(el=>el.open)));assert.ok(styles.overflow<=2,"Nova reunião sem overflow horizontal");
       if(width===390)await page.screenshot({path:out+"/nova-reuniao-soft-"+theme+".png",animations:"disabled"});
      }
     }
     const groupSummary=firstGroup.locator("summary");
     if(!(await firstGroup.evaluate(el=>el.open)))await groupSummary.click();
     await firstGroup.locator("[data-meet-sector]").check();
     assert.ok(Number(await form.locator("[data-invite-selected-count]").innerText())>0);
     await form.locator("[data-meet-clear]").click();
     assert.equal(await form.locator("[data-invite-selected-count]").innerText(),"0");
     assert.ok(await form.locator("[data-meet-clear]").isDisabled());
     interactions.push("nova reunião: seletor, data e CTA, diretório e limpeza em ambos os temas");
    }
    if(name==="administracao"){
     // Test the actual directory independently of the default tab.
     await page.setViewportSize({width:1440,height:900});
     await page.goto(s.base+"/administracao/?secao=pessoas",{waitUntil:"domcontentloaded"});
     const directory=page.locator(".usuarios-administracao");
     await directory.waitFor({state:"visible"});
     const menu=directory.locator(".usuarios-opcoes").first();
     await menu.locator("summary").click();
     const firstAction=menu.locator(".usuarios-menu .btn").first();
     await firstAction.waitFor({state:"visible"});
     assert.equal(await firstAction.evaluate(el=>getComputedStyle(el).borderTopWidth),"0px");
     assert.equal(await directory.locator(".usuarios-rolagem").evaluate(el=>getComputedStyle(el).borderTopWidth),"0px");
     await page.screenshot({path:out+"/administracao-menu-soft.png",animations:"disabled"});
     await menu.locator("summary").click();
     assert.ok(!(await menu.evaluate(el=>el.open)));
     await page.setViewportSize({width:320,height:720});
     assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Diretório com rolagem local");
     interactions.push("administração: menu inline, hierarquia de ações e rolagem local");
    }
    if(name==="trabalho"){
     await page.setViewportSize({width:390,height:844});
     const root=page.locator("[data-zen-filter-root]").first();
     const input=root.locator("[data-zen-filter]");
     const rows=root.locator("[data-zen-filter-row]");
     const total=await rows.count();
     assert.ok(total>0,"Fixture de trabalho com demandas");
     await input.fill("zzznuncaencontrado-05-8-7");
     await root.locator("[data-zen-filter-empty]").waitFor({state:"visible"});
     assert.equal(await rows.filter({visible:true}).count(),0);
     const clear=root.getByRole("button",{name:"Limpar busca"});
     await clear.click();
     assert.equal(await input.inputValue(),"");
     assert.equal(await rows.filter({visible:true}).count(),total);
     assert.ok(await input.evaluate(el=>document.activeElement===el),"Foco volta à busca");
     await root.locator("[data-zen-filter-empty]").waitFor({state:"hidden"});
     interactions.push("filtro: busca vazia, limpar, restaurar registros e foco");
     const link=root.locator("a[data-zen-drawer-open]").first();
     const target=new URL(await link.getAttribute("href"),s.base);
     await page.route(url=>url.pathname===target.pathname,async route=>{
      await new Promise(resolve=>setTimeout(resolve,350));await route.continue();
     });
     await link.click();
     const dialog=page.locator("[data-zen-drawer]");
     await dialog.waitFor({state:"visible"});
     await dialog.locator(".zen-drawer-skeleton").waitFor({state:"visible"});
     assert.equal(await dialog.locator("[data-zen-drawer-body]").getAttribute("aria-busy"),"true");
     await dialog.locator("[data-zen-drawer-content]").waitFor({state:"visible"});
     await dialog.locator(".zen-drawer-skeleton").waitFor({state:"hidden"});
     assert.equal(await dialog.locator("[data-zen-drawer-body]").getAttribute("aria-busy"),null);
     await page.keyboard.press("Escape");
     await dialog.waitFor({state:"hidden"});
     assert.ok(await link.evaluate(el=>document.activeElement===el),"Foco retorna ao registro");
     interactions.push("drawer: skeleton, aria-busy, conteúdo e retorno de foco");
    }
   }
  }finally{await context.close();}
 }
 const report={scope:"Chromium headless; dados fictícios; heurística DOM, não certificação WCAG",checks:results.length,interactions,rootOverflow:results.filter(r=>r.rootOverflow>2),multipleMain:results.filter(r=>r.mainCount!==1||r.nestedMain),unnamed:results.filter(r=>r.unnamedControls.length),failures,results};
 await writeFile(out+"/auditoria.json",JSON.stringify(report,null,2));
 console.log("[hml-visual] "+JSON.stringify({checks:report.checks,interactions:report.interactions,rootOverflow:report.rootOverflow.map(r=>({module:r.module,width:r.width,theme:r.theme,px:r.rootOverflow})),multipleMain:report.multipleMain.map(r=>({module:r.module,width:r.width,theme:r.theme,count:r.mainCount})),unnamed:report.unnamed.map(r=>({module:r.module,width:r.width,theme:r.theme,count:r.unnamedControls.length})),failures}));
 console.log("[hml-button-outlines] "+JSON.stringify(results.filter(r=>r.outlinedButtons.length).map(r=>({module:r.module,width:r.width,theme:r.theme,total:r.buttonCount,remaining:r.outlinedButtons.slice(0,6)}))));
 assert.equal(results.length,plans.reduce((n,p)=>n+p.routes.length*10,0),"Todos os módulos e estados devem ser visitados");
 console.log("[hml-visual-diagnostics] "+JSON.stringify({overflow:report.rootOverflow.map(r=>({module:r.module,width:r.width,theme:r.theme,sources:r.overflowSources.slice(0,4)})),unnamed:report.unnamed.map(r=>({module:r.module,width:r.width,theme:r.theme,controls:r.unnamedControls}))}));
 assert.equal(interactions.length,7,"Fluxos interativos devem ser exercitados");
 assert.deepEqual(failures,[],"Navegação e erros JavaScript são bloqueantes; achados visuais ficam no relatório");
 if(process.env.ZEN_HML_VISUAL_STRICT==="1"){assert.equal(report.rootOverflow.length,0,"Não deve haver rolagem horizontal no documento");assert.equal(report.multipleMain.length,0,"Um único landmark principal visível");assert.equal(report.unnamed.length,0,"Controles devem ter nome acessível na heurística");}
});

test("Google Agenda: navegação real do Chromium respeita form-action self e alcança consentimento", {timeout:30000}, async t=>{
 const config={clientId:"test-client-123456.apps.googleusercontent.com",clientSecret:"test-only",redirect:"https://zen.example/contas/perfil/google-agenda/callback/",key:Buffer.alloc(32,7),agendar:false};
 const s=await subir({config:{googleAgenda:config}});let browser;
 t.after(async()=>{try{await browser?.close();}finally{await s.encerrar();}});
 await s.criarConta("oauth-ana","Marketing",{pessoa:"Ana OAuth"});
 const nav=s.navegador();await nav.entrar("oauth-ana");
 browser=await chromium.launch({headless:true});
 const ctx=await browser.newContext();
 await ctx.addCookies([...nav.cookies].map(([name,value])=>({name,value,url:s.base})));
 const page=await ctx.newPage(),violacoes=[];let destino=null,metodo=null;
 page.on("console",m=>{if(/form-action.*self|violates.*Content Security Policy/i.test(m.text()))violacoes.push(m.text().slice(0,160));});
 await ctx.route("**/*",async route=>{
  const u=new URL(route.request().url());
  if(u.origin===s.base||["data:","blob:"].includes(u.protocol))return route.continue();
  if(u.origin==="https://accounts.google.com"&&u.pathname==="/o/oauth2/v2/auth"){
   destino=u;metodo=route.request().method();
   return route.fulfill({status:200,contentType:"text/html",body:"<html><body>Consentimento simulado</body></html>"});
  }
  return route.abort();
 });
 const r=await page.goto(s.base+"/contas/perfil/",{waitUntil:"domcontentloaded"});
 assert.match(r.headers()["content-security-policy"],/form-action 'self'(?:;|$)/);
 await page.getByRole("button",{name:"Vincular conta Google"}).click();
 await page.waitForURL(u=>u.origin==="https://accounts.google.com"&&u.pathname==="/o/oauth2/v2/auth",{timeout:10000});
 assert.equal(metodo,"GET");
 assert.ok(destino.searchParams.get("state"));assert.equal(destino.searchParams.get("code_challenge_method"),"S256");
 assert.deepEqual(violacoes,[]);
 assert.equal(await page.locator("body").innerText(),"Consentimento simulado");
});
