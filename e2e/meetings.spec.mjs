// 04C.6.7 — navegador real, servidor e banco descartáveis.
// Execute na raiz: npm install --prefix e2e --no-save --package-lock=false playwright@1.56.1
// npx --prefix e2e playwright install chromium
// node --test --test-timeout=180000 e2e/meetings.spec.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { subir } from "../test/apoio-web.js";

const output = "e2e/artifacts";
const selector = (page, s) => page.locator(s);
const actionButton = (page, action) => selector(page, '[data-action="'+action+'"]');
async function visible(page, s) {
  await selector(page, s).first().waitFor({state:"visible",timeout:15000});
}
async function requestFor(page, action, trigger) {
  const waiting = page.waitForResponse(r => {
    const req = r.request();
    return req.method() === "POST" && new URL(req.url()).pathname.endsWith("/acao/") &&
      new URLSearchParams(req.postData() || "").get("acao") === action;
  }, {timeout:20000});
  const [response] = await Promise.all([waiting, trigger()]);
  assert.ok(response.ok(), action+" HTTP "+response.status()+" "+await response.text());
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
  await page.goto(url);
  await visible(page,"[data-prejoin]");
  for(const device of ["mic","cam"])
    assert.equal(await selector(page,'[data-pre-toggle="'+device+'"]').getAttribute("aria-pressed"),"false");
  await requestFor(page,"entrar",()=>selector(page,"[data-join]").click());
  await visible(page,"[data-live]");
  await selector(page,"[data-prejoin]").waitFor({state:"hidden"});
  await page.waitForFunction(()=>document.querySelector("[data-join]").getAttribute("aria-busy")==="false");
}
async function screenshot(page,name) {
  await mkdir(output,{recursive:true});
  await page.screenshot({path:output+"/"+name+".png",animations:"disabled"});
}
async function room(t) {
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
  browser=await chromium.launch({headless:true,args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  const errors=[];
  async function newPage(nav){
    const context=await browser.newContext({viewport:{width:1440,height:900},locale:"pt-BR"});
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
    await visible(host,".meet-doc-overlay [data-anot-id]");
    await visible(member,".meet-doc-overlay [data-anot-id]");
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
