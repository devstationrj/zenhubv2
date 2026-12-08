// 04C.6.7 — navegador real, servidor e banco descartáveis.
// Execute na raiz: npm install --prefix e2e --no-save --package-lock=false playwright@1.56.1
// npx --prefix e2e playwright install chromium
// node --test --test-timeout=180000 e2e/meetings.spec.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdir,writeFile,mkdtemp,stat,rm } from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {makeRasterPdf} from "./pre-hml-pdf-fixture.mjs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { performance } from "node:perf_hooks";
import { chromium,firefox,webkit } from "playwright";
import { subir } from "../test/apoio-web.js";

const output = "e2e/artifacts";
const selector = (page, s) => page.locator(s);
const actionButton = (page, action) => selector(page, '[data-action="'+action+'"]');
async function visible(page, s) {
  await selector(page, s).first().waitFor({state:"visible",timeout:15000});
}
// Uma linha horizontal possui bbox geométrico de altura zero mesmo com
// contorno visível. Verifique o traço SVG, não a caixa do grupo <g>.
async function visibleInk(page) {
  await page.waitForFunction(() => {
    const svg=document.querySelector(".meet-doc-overlay");
    const ink=svg?.querySelector("[data-anot-id] polyline");
    if (!svg||!ink) return false;
    const box=svg.getBoundingClientRect(),style=getComputedStyle(ink),bounds=ink.getBBox();
    return box.width>0&&box.height>0&&style.display!=="none"&&style.visibility==="visible"&&
      style.stroke!=="none"&&parseFloat(style.strokeWidth)>0&&Number(style.opacity)>0&&
      (bounds.width>0||bounds.height>0);
  },null,{timeout:15000});
}
async function requestFor(page, action, trigger, timeout=20000) {
  const waiting = page.waitForResponse(r => {
    const req = r.request();
    if (req.method() !== "POST" || !new URL(req.url()).pathname.endsWith("/acao/")) return false;
    try {
      const payload = req.postData() || "";
      const actual = (req.headers()["content-type"] || "").includes("application/json") ? JSON.parse(payload).acao : new URLSearchParams(payload).get("acao");
      return actual === action;
    } catch { return false; }
  }, {timeout});
  const [response] = await Promise.all([waiting, trigger()]);
  // A successful 204 has no body; Chromium may already have discarded it.
  if(!response.ok())assert.fail(action+" HTTP "+response.status()+" "+await response.text().catch(()=>"(corpo indisponível)"));
  return response.status() === 204 ? null : response.json();
}
async function drag(page, s, start, end, during) {
  const loc = selector(page,s).first();
  await loc.scrollIntoViewIfNeeded();
  const box = await loc.boundingBox();
  assert.ok(box && box.width > 20 && box.height > 20, "Área de desenho utilizável");
  const pos = ([x,y]) => [box.x+x*box.width,box.y+y*box.height];
  await page.mouse.move(...pos(start));
  await page.mouse.down();
  try {
    await page.mouse.move(...pos(end),{steps:20});
    if(during) await during();
  } finally { await page.mouse.up(); }
}
async function join(page, url) {
  const failures=[];
  const onError=error=>failures.push(error.message);
  page.on("pageerror",onError);
  try{
    // Firefox can defer media-device enumeration in a background document.
    await page.bringToFront();
    await page.goto(url);
    await visible(page,"[data-prejoin]");
    await page.waitForFunction(()=>{
      const button=document.querySelector("[data-join]"),settings=document.querySelector(".meet-pre-settings");
      return document.visibilityState==="visible"&&typeof button?.onclick==="function"&&!button.disabled&&settings?.getAttribute("aria-busy")==="false";
    },null,{timeout:20000});
    for(const device of ["mic","cam"])
      assert.equal(await selector(page,'[data-pre-toggle="'+device+'"]').getAttribute("aria-pressed"),"false");
    await requestFor(page,"entrar",()=>selector(page,"[data-join]").click());
    await visible(page,"[data-live]");
    await selector(page,"[data-prejoin]").waitFor({state:"hidden"});
    await page.waitForFunction(()=>document.querySelector("[data-join]").getAttribute("aria-busy")==="false");
  }catch(error){
    const diagnostics=await page.evaluate(()=>({
      visibility:document.visibilityState,readyState:document.readyState,
      handler:typeof document.querySelector("[data-join]")?.onclick,
      disabled:document.querySelector("[data-join]")?.disabled,
      joinBusy:document.querySelector("[data-join]")?.getAttribute("aria-busy"),
      devicesBusy:document.querySelector(".meet-pre-settings")?.getAttribute("aria-busy"),
      deviceStatus:document.querySelector("[data-pre-status]")?.textContent,
      status:document.querySelector("[data-status]")?.textContent
    })).catch(()=>null);
    console.error("[join-diagnostic] "+JSON.stringify({diagnostics,failures}));
    throw error;
  }finally{page.off("pageerror",onError);}
}
async function screenshot(page,name) {
  await mkdir(output,{recursive:true});
  await page.screenshot({path:output+"/"+name+".png",animations:"disabled"});
}
async function room(t,{engine="chromium",touch=false}={}) {
  // Não herdar bancos de desenvolvimento, CI PostgreSQL ou produção.
  assert.ok(!process.env.RENDER && process.env.NODE_ENV!=="production","Somente teste local isolado");
  assert.ok(!process.env.TESTE_BANCO,"Não use banco externo para esta suíte");
  const app=await subir({env:{ZEN_MEET_SFU:"0"}});
  let browser;
  t.after(async()=>{try{await browser?.close();}finally{await app.encerrar();}});
  await app.criarConta("e2e-host","Administracao",{superusuario:true});
  const memberId=await app.criarConta("e2e-member","Administracao",{superusuario:true});
  const a=app.navegador(),b=app.navegador();
  for(const [nav,user] of [[a,"e2e-host"],[b,"e2e-member"]]){
    const login=await nav.entrar(user);
    assert.ok([302,303].includes(login.status),"Login da fixture");
    assert.equal((await nav.get("/chat/reunioes/")).status,200);
  }
  const created=await a.post("/chat/reunioes/nova/",{titulo:"Reunião E2E",convidados:String(memberId),modo:"agora"});
  assert.equal(created.status,303,created.texto.slice(0,300));
  assert.ok(created.local?.startsWith("/chat/reunioes/"));
  const browserType={chromium,firefox,webkit}[engine];assert.ok(browserType,"Navegador inválido");
  browser=await browserType.launch({headless:true,...(engine==="chromium"?{args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]}:{})});
  const errors=[];
  async function newPage(nav){
    const context=await browser.newContext({viewport:{width:1440,height:900},locale:"pt-BR",hasTouch:touch});
    await context.addCookies([...nav.cookies].map(([name,value])=>({name,value,url:app.base})));
    // Impede chamadas HTTP externas durante o teste. Não valida TURN/SFU.
    await context.route("**/*",route=>{
      const url=new URL(route.request().url());
      return url.origin===app.base||["data:","blob:"].includes(url.protocol)?route.continue():route.abort();
    });
    const page=await context.newPage();
    page.on("pageerror",error=>errors.push(error.message));
    return page;
  }
  const host=await newPage(a),member=await newPage(b),url=app.base+created.local;
  await join(host,url);await join(member,url);
  return {host,member,errors,url};
}

test("04C.6.7: reunião real — fila de fala, quadro, borracha e compartilhamento",async t=>{
  const {host,member,errors}=await room(t);
  try{
    await requestFor(member,"mao",()=>actionButton(member,"hand").click());
    await visible(member,"[data-own-hand-position]");
    assert.equal((await selector(member,"[data-own-hand-position]").textContent()).trim(),"1");
    await requestFor(host,"mao",()=>actionButton(host,"hand").click());
    await visible(host,"[data-own-hand-position]");
    assert.equal((await selector(host,"[data-own-hand-position]").textContent()).trim(),"2");
    await actionButton(host,"board").click();
    await visible(host,"[data-board]");
    await selector(host,'[data-board-view="focus"]').click();
    assert.equal(await selector(host,'[data-board-view="focus"]').getAttribute("aria-pressed"),"true");
    await selector(host,'[data-board-quick="pen"]').click();
    const drawn=await requestFor(host,"desenhar",()=>drag(host,"[data-board]",[.2,.5],[.8,.5]));
    const stroke=drawn.board.find(o=>o.tipo==="traco");
    assert.ok(stroke?.pontos?.length>=10,"Traço capturado sem perder amostras");
    assert.ok(Math.abs(stroke.pontos[0][0]-.2)<.04);
    assert.ok(Math.abs(stroke.pontos.at(-1)[0]-.8)<.04);
    await selector(host,'[data-board-quick="erase"]').click();
    const erased=await requestFor(host,"quadro_borracha",()=>drag(host,"[data-board]",[.5,.35],[.5,.65]));
    const pieces=erased.board.filter(o=>o.tipo==="traco");
    assert.ok(pieces.length>=2,"Borracha precisa deve dividir o traço, não apagar o objeto inteiro");
    await requestFor(host,"quadro_compartilhar",()=>selector(host,"[data-board-share]").click());
    await visible(member,"[data-board-panel]");
    await visible(member,"[data-board]");
    await screenshot(host,"whiteboard-focus");
    await screenshot(member,"whiteboard-participant");
    assert.deepEqual(errors,[],"Erros JavaScript não tratados");
  }catch(error){await screenshot(host,"whiteboard-failure").catch(()=>{});throw error;}
});

test("04C.6.7: Presenter — importação real, anotação, máscara imediata e sincronização",async t=>{
  const {host,member,errors}=await room(t);
  try{
    await actionButton(host,"slides").click();
    await visible(host,"[data-slides-panel]");
    // Imagem sintética, sem documentos ou dados da empresa.
    const png=await host.evaluate(()=>{
      const c=document.createElement("canvas");c.width=1000;c.height=700;
      const ctx=c.getContext("2d");ctx.fillStyle="#ffffff";ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle="#1e293b";ctx.font="32px sans-serif";ctx.fillText("Documento de teste E2E",40,60);
      return c.toDataURL("image/png").split(",")[1];
    });
    await requestFor(host,"apresentar_pagina",()=>selector(host,"[data-present-file]").setInputFiles({
      name:"documento-e2e.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")
    }));
    await visible(host,".meet-doc-overlay");
    await visible(member,".meet-doc-overlay");
    await host.waitForFunction(()=>document.querySelector(".meet-doc-paper img")?.naturalWidth>0);
    assert.ok(!(await selector(member,"[data-annotation-bar]").isVisible()),"Convidado sem autorização não deve editar");
    await selector(host,'[data-annotation-tools] [data-anot-tool="pen"]').click();
    const added=await requestFor(host,"anot_adicionar",()=>drag(host,".meet-doc-overlay",[.2,.5],[.8,.5]));
    assert.ok(added,"Servidor confirmou anotação");
    await visibleInk(host);
    await visibleInk(member);
    await selector(host,'[data-anot-tool="erase"]:visible').first().click();
    await requestFor(host,"anot_borracha",()=>drag(host,".meet-doc-overlay",[.5,.35],[.5,.65],async()=>{
      // A máscara deve estar ativa antes de soltar o mouse e antes da resposta HTTP.
      await host.waitForFunction(()=>!!document.querySelector(".meet-doc-overlay [data-anot-id][mask]") &&
        !!document.querySelector("#presenter-erase-mask path")?.getAttribute("d"));
    }));
    await host.waitForFunction(()=>document.querySelectorAll(".meet-doc-overlay [data-anot-id]").length>=2);
    await member.waitForFunction(()=>document.querySelectorAll(".meet-doc-overlay [data-anot-id]").length>=2);
    await screenshot(host,"presenter-eraser");
    assert.deepEqual(errors,[],"Erros JavaScript não tratados");
  }catch(error){await screenshot(host,"presenter-failure").catch(()=>{});throw error;}
});

test("04C.6.7: temas e responsividade no navegador",async t=>{
  const {host,errors}=await room(t);
  for(const [width,height] of [[1920,1080],[1366,768],[390,844]]){
    await host.setViewportSize({width,height});
    for(const theme of ["dia","noite"]){
      await host.evaluate(theme=>window.ZenTema.escolher(theme),theme);
      await host.waitForFunction(theme=>document.documentElement.dataset.tema===theme,theme);
      const dimensions=await host.evaluate(()=>({width:innerWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(dimensions.scroll<=dimensions.width+2,"Overflow horizontal da página "+width+" "+theme);
      await visible(host,"[data-live]");
      await screenshot(host,"room-"+width+"-"+theme);
    }
  }
  assert.deepEqual(errors,[],"Erros JavaScript não tratados");
});


test("Presenter: página vertical, navegação local e anotações após zoom",async t=>{
  const {host,member,errors}=await room(t);
  try{
    await actionButton(host,"slides").click();
    const png=await host.evaluate(()=>{
      const c=document.createElement("canvas");c.width=800;c.height=1200;
      const ctx=c.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,c.width,c.height);
      ctx.fillStyle="#26364b";ctx.font="28px sans-serif";ctx.fillText("Página vertical",30,70);
      return c.toDataURL("image/png").split(",")[1];
    });
    await requestFor(host,"apresentar_pagina",()=>selector(host,"[data-present-file]").setInputFiles({
      name:"vertical.png",mimeType:"image/png",buffer:Buffer.from(png,"base64")
    }));
    await visible(host,".meet-doc-overlay");await visible(member,".meet-doc-overlay");
    await host.waitForFunction(()=>document.querySelector(".meet-doc-paper img")?.naturalWidth>0);
    await selector(host,'[data-doc-mode="page"]').click();
    await selector(host,'[data-annotation-tools] [data-anot-tool="pen"]').click();
    await requestFor(host,"anot_adicionar",()=>drag(host,".meet-doc-overlay",[.25,.45],[.75,.45]));
    await visibleInk(host);
    await visibleInk(member);
    const geometry=page=>page.evaluate(()=>{
      const p=document.querySelector(".meet-doc-paper"),v=document.querySelector("[data-slide]"),o=document.querySelector(".meet-doc-overlay"),r=p.getBoundingClientRect(),s=o.getBoundingClientRect();
      return {ratio:r.width/r.height,aligned:Math.abs(r.width-s.width)<2&&Math.abs(r.height-s.height)<2&&Math.abs(r.left-s.left)<2&&Math.abs(r.top-s.top)<2,
        top:v.scrollTop,left:v.scrollLeft,range:v.scrollHeight-v.clientHeight,zoom:document.querySelector("[data-doc-zoom-value]").textContent,
        ink:o.querySelector("[data-anot-id] polyline")?.getAttribute("points")};
    });
    const before=await geometry(host),other=await geometry(member);
    assert.ok(before.aligned&&Math.abs(before.ratio-2/3)<.01,JSON.stringify(before));
    await selector(host,'[data-annotation-tools] [data-anot-tool="pan"]').click();
    await selector(host,'[data-doc-mode="width"]').click();
    await selector(host,'[data-doc-zoom="1"]').click();
    await selector(host,'[data-doc-zoom="1"]').click();
    const zoomed=await geometry(host);
    assert.equal(zoomed.zoom,"150%");assert.ok(zoomed.aligned&&zoomed.range>100);
    assert.equal(zoomed.ink,before.ink,"O zoom não deve alterar as coordenadas da anotação");
    // Começar o arraste na interseção visível do papel com a viewport.
    await host.evaluate(()=>{const v=document.querySelector("[data-slide]");v.scrollTop=0;});
    const point=await host.evaluate(()=>{
      const p=document.querySelector(".meet-doc-paper").getBoundingClientRect(),v=document.querySelector("[data-slide]").getBoundingClientRect();
      return {x:(Math.max(p.left,v.left)+Math.min(p.right,v.right))/2,y:(Math.max(p.top,v.top)+Math.min(p.bottom,v.bottom))/2};
    });
    await host.mouse.move(point.x,point.y);await host.mouse.down();
    try{await host.mouse.move(point.x,point.y-70,{steps:8});}finally{await host.mouse.up();}
    const panned=await geometry(host);assert.ok(panned.top>30,"Ferramenta de mão deve mover a página");
    assert.equal((await geometry(member)).zoom,other.zoom,"Zoom deve permanecer local");
    assert.equal((await geometry(member)).ink,before.ink,"A navegação não deve modificar as anotações remotas");
    await screenshot(host,"presenter-portrait-zoom");
    await selector(host,"[data-doc-reset]").click();
    assert.equal((await geometry(host)).zoom,"100%");
    assert.equal((await geometry(host)).top,0);
    assert.deepEqual(errors,[]);
  }catch(error){await screenshot(host,"presenter-portrait-failure").catch(()=>{});throw error;}
});

test("Chamadas E2E: telefone, toque, atendimento, mídia P2P e câmera alternável",async t=>{
  assert.ok(!process.env.RENDER&&!process.env.TESTE_BANCO&&process.env.NODE_ENV!=="production","Somente ambiente descartável");
  const app=await subir({env:{ZEN_MEET_SFU:"0"}});
  let browser;
  t.after(async()=>{try{await browser?.close();}finally{await app.encerrar();}});
  await app.criarConta("call-e2e-host","Administracao",{superusuario:true,pessoa:"Caller"});
  const memberId=await app.criarConta("call-e2e-member","Administracao",{superusuario:true,pessoa:"Receiver"});
  const a=app.navegador(),b=app.navegador();
  for(const [nav,user] of [[a,"call-e2e-host"],[b,"call-e2e-member"]]){
    assert.ok([302,303].includes((await nav.entrar(user)).status));
    assert.equal((await nav.get("/chat/reunioes/")).status,200);
  }
  const direct=await a.post("/chat/com/"+memberId+"/",{});
  assert.ok([302,303].includes(direct.status),direct.texto.slice(0,250));
  browser=await chromium.launch({headless:true,args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  const errors=[];
  async function context(nav){
    const ctx=await browser.newContext({viewport:{width:1440,height:900},locale:"pt-BR",permissions:["microphone","camera"]});
    await ctx.addCookies([...nav.cookies].map(([name,value])=>({name,value,url:app.base})));
    await ctx.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===app.base||["data:","blob:"].includes(u.protocol)?route.continue():route.abort();});
    await ctx.addInitScript(()=>{
      window.__callTest={notes:[],peers:[]};
      const create=AudioContext.prototype.createOscillator;
      AudioContext.prototype.createOscillator=function(){
        const oscillator=create.call(this),start=oscillator.start.bind(oscillator);
        oscillator.start=function(...args){window.__callTest.notes.push(this.frequency.value);return start(...args);};
        return oscillator;
      };
      const Peer=window.RTCPeerConnection;
      window.RTCPeerConnection=class extends Peer{constructor(...args){super(...args);window.__callTest.peers.push(this);}};
    });
    ctx.on("page",p=>p.on("pageerror",e=>errors.push(e.message)));
    return ctx;
  }
  const ca=await context(a),cb=await context(b),host=await ca.newPage(),member=await cb.newPage();
  for(const page of [host,member]){
    const navigation=await page.goto(app.base+direct.local);assert.ok(navigation?.ok(),`Chat HTTP ${navigation?.status()}`);
    const diagnostic=await page.evaluate(()=>({path:location.pathname,account:document.querySelector('meta[name="usuario-id"]')?.content,scripts:[...document.scripts].map(x=>x.src).filter(x=>x.includes("chamada")),tone:typeof window.ZenCallTone?.unlock}));
    assert.equal(diagnostic.tone,"function",JSON.stringify({diagnostic,errors}));
  }
  await visible(host,'[data-call-start] button[value="audio"]');
  assert.equal(await host.locator('[title="Marcar reunião"]').count(),0);
  // Um gesto no navegador permite o áudio, como em uma sessão normal do Zen.
  await member.bringToFront();
  const message=member.locator('textarea[name="texto"]');await message.click();
  await member.waitForFunction(()=>window.ZenCallTone?.ready()===true);
  const [calling]=await Promise.all([host.waitForEvent("popup"),host.locator('[data-call-start] button[value="audio"]').click()]);
  await calling.waitForURL("**/chat/chamadas/*/");
  await visible(calling,'[data-meet][data-call-kind="audio"]');
  assert.equal(await calling.evaluate(()=>typeof window.ZenCallTone?.unlock),"function",JSON.stringify(errors));
  assert.equal(await calling.evaluate(()=>document.permissionsPolicy?.allowsFeature("microphone")??document.featurePolicy?.allowsFeature("microphone")),true);
  await requestFor(calling,"entrar",()=>calling.locator("[data-join]").click());
  await visible(calling,"[data-live]");
  await calling.waitForFunction(()=>window.__callTest.notes.includes(440));
  console.log("[call-e2e] Toque de saída confirmado");
  await visible(member,".zen-incoming");
  await member.bringToFront();
  await member.locator(".zen-incoming button").filter({hasText:"Ativar som"}).click();
  await member.waitForFunction(()=>window.ZenCallTone?.ready()===true);
  await member.waitForFunction(()=>window.__callTest.notes.includes(523.25));
  console.log("[call-e2e] Toque de entrada confirmado");
  const [receiving]=await Promise.all([member.waitForEvent("popup"),member.locator(".zen-incoming a").click()]);
  await receiving.waitForURL("**/chat/chamadas/*/");
  await requestFor(receiving,"entrar",()=>receiving.locator("[data-join]").click());
  await visible(receiving,"[data-live]");
  const inbound=(page,kind)=>page.waitForFunction(async kind=>{
    for(const peer of window.__callTest.peers){
      const stats=await peer.getStats();
      for(const s of stats.values())if(s.type==="inbound-rtp"&&(s.kind||s.mediaType)===kind&&s.bytesReceived>0)return true;
    }
    return false;
  },kind,{timeout:25000});
  await Promise.all([inbound(calling,"audio"),inbound(receiving,"audio")]);
  console.log("[call-e2e] Áudio RTP bidirecional confirmado");
  await calling.waitForFunction(()=>document.querySelector('[data-action="cam"]')?.getAttribute("aria-pressed")==="false");
  await actionButton(calling,"cam").click();
  await receiving.waitForFunction(()=>!!document.querySelector(".zen-meet-tile:not(.is-local).has-video"));
  await inbound(receiving,"video");
  console.log("[call-e2e] Vídeo RTP confirmado");
  await actionButton(calling,"cam").click();
  await receiving.waitForFunction(()=>!document.querySelector(".zen-meet-tile:not(.is-local).has-video"));
  await screenshot(receiving,"call-audio-e2e");
  await actionButton(receiving,"leave").click();
  await calling.waitForFunction(()=>document.querySelector("[data-status]")?.textContent.includes("Chamada encerrada"));
  await member.locator(".zen-incoming").waitFor({state:"hidden"});
  const [second]=await Promise.all([host.waitForEvent("popup"),host.locator('[data-call-start] button[value="video"]').click()]);
  await second.waitForURL("**/chat/chamadas/*/");
  await visible(member,".zen-incoming");
  await member.locator(".zen-incoming button").filter({hasText:"Recusar"}).click();
  await member.locator(".zen-incoming").waitFor({state:"hidden"});
  await second.close();
  assert.deepEqual(errors,[],"Erros JavaScript não tratados nas chamadas");
});

test("Presenter: PDF de 1.000 páginas, cache antecipado, salto e sincronização",async t=>{
  const {host,member,errors}=await room(t);
  // PDF válido, sem arquivos corporativos ou dependências externas. As páginas
  // usam o mesmo stream de desenho; referências e xref são montadas em ASCII.
  const count=1000,stream="0.2 0.4 0.6 rg 20 20 160 220 re f\n",objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count "+count+" /Kids ["+Array.from({length:count},(_,i)=>(i+4)+" 0 R").join(" ")+"] >>",
    "<< /Length "+Buffer.byteLength(stream)+" >>\nstream\n"+stream+"endstream",
    ...Array.from({length:count},()=>"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Resources << >> /Contents 3 0 R >>")
  ];
  let pdf="%PDF-1.4\n",offsets=[0];objects.forEach((obj,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n";});
  const xref=Buffer.byteLength(pdf);pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
  await actionButton(host,"slides").click();
  assert.equal(await host.evaluate(()=>typeof window.JSZip),"undefined","Office não é carregado na entrada da sala");
  const started=performance.now();
  const first=await requestFor(host,"apresentar_pagina",()=>selector(host,"[data-present-file]").setInputFiles({name:"1000-paginas.pdf",mimeType:"application/pdf",buffer:Buffer.from(pdf)}));
  const importPublishMs=Math.round(performance.now()-started);
  assert.equal(first.apresentacao.total,count);assert.equal(first.apresentacao.indice,0);
  const jump=selector(host,"[data-present-jump]"),go=selector(host,"[data-present-go]");
  await visible(host,"[data-page-jump]");await host.waitForFunction(()=>!document.querySelector("[data-present-jump]").disabled);
  assert.equal(await jump.inputValue(),"1");assert.equal(await jump.getAttribute("max"),String(count));
  assert.equal(await selector(member,"[data-present-jump]").count(),0,"Participante sem controle não possui salto global");
  const received=async n=>member.waitForFunction(n=>{const paper=document.querySelector(".meet-doc-paper"),im=paper?.querySelector("img");return im?.alt.endsWith(" · página "+n)&&im.naturalWidth>0&&paper.getAttribute("aria-busy")==="false";},n,{timeout:20000});
  await received(1);await host.waitForFunction(()=>document.querySelector("[data-meet]").dataset.nextPageReady==="2",{},{timeout:30000});
  await jump.fill("2");const warmStart=performance.now();const warmed=await requestFor(host,"apresentar_pagina",()=>jump.press("Enter"));assert.equal(warmed.apresentacao.indice,1);const warmPublishMs=Math.round(performance.now()-warmStart);
  await host.waitForFunction(()=>document.querySelector("[data-meet]").dataset.presenterPageSource==="cache");await received(2);const warmVisibleMs=Math.round(performance.now()-warmStart);
  await host.waitForFunction(()=>!document.querySelector("[data-present-jump]").disabled);
  await jump.fill("1000");const jumpStart=performance.now();
  const last=await requestFor(host,"apresentar_pagina",()=>jump.press("Enter"));assert.equal(last.apresentacao.indice,999);const jumpPublishMs=Math.round(performance.now()-jumpStart);
  await received(1000);const jumpVisibleMs=Math.round(performance.now()-jumpStart);
  await host.waitForFunction(()=>!document.querySelector("[data-present-jump]").disabled);
  for(const invalid of ["0","1001","2.5",""]){
    await jump.fill(invalid);await go.click();
    assert.equal(await jump.evaluate(el=>el.validity.valid),false);
    assert.equal((await selector(host,"[data-slide-num]").textContent()).trim(),"1000 / 1000");
  }
  await jump.fill("12");await jump.press("Escape");assert.equal(await jump.inputValue(),"1000");
  await jump.fill("12");
  const earlier=await requestFor(host,"apresentar_pagina",()=>go.click());assert.equal(earlier.apresentacao.indice,11);
  await received(12);
  await host.waitForFunction(()=>!document.querySelector("[data-present-jump]").disabled);
  assert.equal(await jump.inputValue(),"12");
  assert.equal(await host.evaluate(()=>typeof window.JSZip),"undefined","PDF não requer Office");
  const metrics={fixture:"PDF sintético simples de 1000 páginas",fileBytes:Buffer.byteLength(pdf),importPublishMs,warmPublishMs,warmVisibleMs,jumpPublishMs,jumpVisibleMs};
  console.log("[presenter-benchmark] "+JSON.stringify(metrics));await mkdir(output,{recursive:true});await writeFile(output+"/presenter-benchmark.json",JSON.stringify(metrics,null,2));
  await screenshot(host,"presenter-page-jump");
  assert.deepEqual(errors,[]);
});


test("05.2.4: interrupção HTTP temporária mantém presença e recupera a sala",async t=>{
 const {host,member,errors}=await room(t);
 const readPoll=async page=>{const res=await page.waitForResponse(r=>r.ok()&&r.request().method()==="POST"&&new URL(r.url()).pathname.endsWith("/acao/")&&new URLSearchParams(r.request().postData()||"").get("acao")==="poll");return res.json();};
 const before=await readPoll(member),uid=Number(await member.locator('meta[name="usuario-id"]').getAttribute("content")),instance=before.participantes.find(p=>p.id===uid).instancia;
 let blocked=true;
 const fault=async route=>{const req=route.request();if(blocked&&req.method()==="POST"&&new URLSearchParams(req.postData()||"").get("acao")==="poll")return route.abort();return route.fallback();};
 await member.route("**/acao/",fault);
 await visible(member,"[data-core-reconnect]");
 assert.equal(await member.locator("[data-live]").isVisible(),true);
 await requestFor(host,"mao",()=>actionButton(host,"hand").click());
 blocked=false;
 const recovered=readPoll(member);await member.locator("[data-core-retry]").click();
 const after=await recovered;assert.equal(after.participantes.find(p=>p.id===uid).instancia,instance);
 assert.ok(after.participantes.some(p=>p.mao));await member.locator("[data-core-reconnect]").waitFor({state:"hidden"});
 await member.unroute("**/acao/",fault);
 assert.deepEqual(errors,[]);
});


test("05.6.4: benchmark HTTP isolado, 12 presenças e 120 consultas",async()=>{
 const {stdout}=await promisify(execFile)(process.execPath,["scripts/meet-benchmark.mjs","--rooms=2","--participants=6","--rounds=10"],{timeout:120000,maxBuffer:2*1024*1024});
 const line=stdout.split("\n").find(s=>s.startsWith("[meet-benchmark] "));
 assert.ok(line,"Relatório de benchmark ausente");const report=JSON.parse(line.slice("[meet-benchmark] ".length));
 assert.equal(report.passed,true);assert.equal(report.full.requests+report.delta.requests,120);assert.equal(report.shellReads,0);
 await mkdir(output,{recursive:true});await writeFile(output+"/meet-benchmark.json",JSON.stringify(report,null,2));console.log(line);
});


test("05.7.1: foco e estados acessíveis dos controles, temas e saída por teclado",async t=>{
 const {host,errors}=await room(t);
 const board=actionButton(host,"board"),slides=actionButton(host,"slides"),mic=actionButton(host,"mic");
 assert.equal(await mic.getAttribute("aria-pressed"),"false");
 for(const theme of ["dia","noite"]){
  await host.evaluate(theme=>window.ZenTema.escolher(theme),theme);
  await board.focus();await board.press("Enter");
  await visible(host,"[data-board-panel]");assert.equal(await board.getAttribute("aria-expanded"),"true");
  assert.ok(await host.evaluate(()=>document.activeElement?.matches("[data-board-quick]")));
  await board.focus();await board.press("Enter");
  assert.equal(await board.getAttribute("aria-expanded"),"false");
  await slides.focus();await slides.press("Enter");await visible(host,"[data-slides-panel]");
  assert.equal(await slides.getAttribute("aria-expanded"),"true");
  assert.ok(await host.evaluate(()=>document.activeElement?.matches("[data-studio-add]")),"Palco vazio direciona foco ao botão Adicionar conteúdo");
  await slides.focus();await slides.press("Enter");assert.equal(await slides.getAttribute("aria-expanded"),"false");
  assert.ok(await slides.evaluate(el=>document.activeElement===el));
  await host.keyboard.press("Tab");
  const ring=await host.evaluate(()=>{const el=document.activeElement;return !!el?.closest("[data-meet]")&&getComputedStyle(el).outlineStyle!=="none"&&parseFloat(getComputedStyle(el).outlineWidth)>=2;});
  assert.ok(ring,"Foco visível no próximo controle");
 }
 const leave=actionButton(host,"leave");await leave.focus();await requestFor(host,"sair",()=>leave.press("Enter"));
 await visible(host,"[data-prejoin]");await host.waitForFunction(()=>document.activeElement?.matches("[data-join]"));
 assert.deepEqual(errors,[]);
});


test("05.7.3: smoke responsivo e temas em navegador selecionável",async t=>{
 const engine=process.env.ZEN_MEET_UI_BROWSER||"chromium";
 const {host,errors}=await room(t,{engine,touch:true});
 const summary=host.locator(".meet-dock-more>summary"),menu=host.locator(".meet-dock-more>div");
 for(const width of [320,390,768,1440]){
  await host.setViewportSize({width,height:844});
  for(const theme of ["dia","noite"]){
   await host.evaluate(theme=>window.ZenTema.escolher(theme),theme);
   await host.waitForFunction(theme=>document.documentElement.dataset.tema===theme,theme);
   if(await host.locator(".meet-dock-more").evaluate(el=>el.open))await summary.click();
   await summary.click();await menu.waitFor({state:"visible"});
   const b=await menu.boundingBox();assert.ok(b&&b.x>=-1&&b.x+b.width<=width+1,"Menu fora da tela: "+engine+" "+width+" "+theme+" "+JSON.stringify(b));
   await summary.click();
   for(const action of ["mic","cam","leave"]){
    const control=actionButton(host,action),rect=await control.boundingBox();assert.ok(rect&&rect.width>=24&&rect.height>=24,"Controle pequeno/oculto: "+action);
    assert.ok(rect.x>=-1&&rect.x+rect.width<=width+1,"Controle fora da tela: "+action+" "+width);
   }
   assert.ok(await host.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2),"Overflow horizontal");
  }
 }
 await host.setViewportSize({width:1440,height:900});
 // Touch affordance: opacity must not depend on hovering the tile.
 const pin=host.locator(".meet-pin").first();await pin.waitFor({state:"visible"});
 assert.equal(await pin.evaluate(el=>getComputedStyle(el).opacity),"1");
 await host.emulateMedia({reducedMotion:"reduce"});assert.equal(await host.locator("[data-room-chat]").evaluate(el=>getComputedStyle(el).animationName),"none");
 assert.deepEqual(errors,[]);
 console.log("[ui-smoke] "+engine+" · 320/390/768/1440 CSS px · dia/noite");
});


// Optional: use a real, non-confidential file locally or a reproducible image-heavy fixture.
test("05.8.3: PDF volumoso, leitura integral, avanço em cache e salto remoto",{skip:!process.env.ZEN_PDF_TEST_FILE&&!process.env.ZEN_LARGE_PDF_MIB,timeout:300000},async t=>{
 const {host,member,errors}=await room(t);
 const dir=await mkdtemp(path.join(tmpdir(),"zen-pdf-hml-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 const generated=!process.env.ZEN_PDF_TEST_FILE;
 const file=generated?path.join(dir,"fixture.pdf"):path.resolve(process.env.ZEN_PDF_TEST_FILE);
 if(generated)await makeRasterPdf(file,Number(process.env.ZEN_LARGE_PDF_MIB));
 const info=await stat(file);assert.ok(info.isFile()&&info.size>0&&info.size<=500*1024*1024);
 await actionButton(host,"slides").click();
 const start=performance.now(),initial=await requestFor(host,"apresentar_pagina",()=>selector(host,"[data-present-file]").setInputFiles(file),120000);
 const importPublishMs=Math.round(performance.now()-start),total=initial.apresentacao.total;
 assert.ok(total>=3&&total<=1000);if(generated)assert.equal(total,1000);
 const received=async n=>member.waitForFunction(n=>{const paper=document.querySelector(".meet-doc-paper"),img=paper?.querySelector("img");return img?.alt.endsWith(" · página "+n)&&img.naturalWidth>0&&paper.getAttribute("aria-busy")==="false";},n,{timeout:60000});
 await received(1);const importVisibleMs=Math.round(performance.now()-start);
 await host.waitForFunction(()=>document.querySelector("[data-meet]").dataset.nextPageReady==="2",null,{timeout:60000});
 const jump=selector(host,"[data-present-jump]");
 await jump.fill("2");const warm=performance.now();const p2=await requestFor(host,"apresentar_pagina",()=>jump.press("Enter"),60000);assert.equal(p2.apresentacao.indice,1);
 const warmPublishMs=Math.round(performance.now()-warm);await host.waitForFunction(()=>document.querySelector("[data-meet]").dataset.presenterPageSource==="cache");await received(2);const warmVisibleMs=Math.round(performance.now()-warm);
 await host.waitForFunction(()=>!document.querySelector("[data-present-jump]").disabled);await jump.fill(String(total));const last=performance.now();const pN=await requestFor(host,"apresentar_pagina",()=>jump.press("Enter"),60000);assert.equal(pN.apresentacao.indice,total-1);
 const jumpPublishMs=Math.round(performance.now()-last);await received(total);
 const result={scope:generated?"fixture raster sintética":"arquivo local fornecido; conteúdo não registrado",bytes:info.size,pages:total,importPublishMs,importVisibleMs,warmPublishMs,warmVisibleMs,jumpPublishMs,jumpVisibleMs:Math.round(performance.now()-last)};
 await mkdir(output,{recursive:true});await writeFile(output+"/large-pdf-benchmark.json",JSON.stringify(result,null,2));console.log("[large-pdf] "+JSON.stringify(result));assert.deepEqual(errors,[]);
});
