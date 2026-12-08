// Ensaios reais opt-in, somente na máquina de desenvolvimento, sem Cloud.
import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright";
import {subir} from "../test/apoio-web.js";
import {configurarTurn} from "../backend/web/meet-turn.js";

const selector=(page,s)=>page.locator(s);
const enabled=process.env.ZEN_MEET_LOCAL_SFU==="1";
const relay=process.env.ZEN_MEET_LOCAL_TURN==="1";
function guard(){
 assert.ok(!process.env.RENDER&&!process.env.TESTE_BANCO&&process.env.NODE_ENV!=="production","Somente laboratório descartável");
 assert.ok(!process.env.DATABASE_URL,"Não herdar banco externo");
}
async function lab(t,{count,sfu,turn,forceRelay=false}){
 guard();
 const app=await subir({env:{ZEN_MEET_SFU:sfu?"1":"0"},config:{meetTurn:turn||null}});
 let browser;
 t.after(async()=>{try{await browser?.close();}finally{await app.encerrar();}});
 const ids=[],navs=[];
 for(let i=0;i<count;i++){
  const username="media-lab-"+i;
  ids.push(await app.criarConta(username,"Administracao",{superusuario:true,pessoa:"Lab "+i}));
  const n=app.navegador();assert.ok([302,303].includes((await n.entrar(username)).status));
  assert.equal((await n.get("/chat/reunioes/")).status,200);navs.push(n);
 }
 const created=await navs[0].post("/chat/reunioes/nova/",{titulo:"Mídia local descartável",modo:"agora",limite:String(sfu?7:6),convidados:ids.slice(1).map(String)});
 assert.equal(created.status,303,created.texto.slice(0,300));
 browser=await chromium.launch({headless:true,args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
 const errors=[],pages=[];
 for(const n of navs){
  const ctx=await browser.newContext({viewport:{width:1280,height:800},permissions:["microphone","camera"]});
  await ctx.addCookies([...n.cookies].map(([name,value])=>({name,value,url:app.base})));
  await ctx.route("**/*",route=>{const u=new URL(route.request().url());return u.origin===app.base||["data:","blob:"].includes(u.protocol)||(sfu&&u.origin==="http://127.0.0.1:7880")?route.continue():route.abort();});
  await ctx.addInitScript(force=>{
   window.__mediaLabPeers=[];
   const Peer=window.RTCPeerConnection;
   window.RTCPeerConnection=class extends Peer{
    constructor(config,...args){super(force?{...config,iceTransportPolicy:"relay"}:config,...args);window.__mediaLabPeers.push(this);}
   };
  },forceRelay);
  const p=await ctx.newPage();p.on("pageerror",e=>errors.push(e.message));pages.push(p);
  assert.ok((await p.goto(app.base+created.local)).ok());
  assert.equal(await selector(p,"[data-meet]").getAttribute("data-sfu"),sfu?"1":"0");
  const entering=p.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname.endsWith("/acao/")&&new URLSearchParams(r.request().postData()||"").get("acao")==="entrar",{timeout:30000});
  await selector(p,"[data-join]").click();
  const res=await entering;assert.equal(res.status(),200);const snapshot=await res.json();
  assert.equal(snapshot.modo,sfu?"sfu":"p2p");
  if(sfu){assert.equal(snapshot.credenciais.url,"ws://127.0.0.1:7880");assert.deepEqual(snapshot.iceServers,[]);}
  else{assert.equal(snapshot.credenciais,null);assert.equal(snapshot.iceServers.length,1);}
  await p.waitForFunction(()=>!document.querySelector("[data-live]").hidden&&document.querySelector("[data-join]").getAttribute("aria-busy")==="false",{},{timeout:30000});
 }
 return {pages,errors,ids};
}
async function enable(p,kind){
 const b=selector(p,'[data-action="'+kind+'"]');
 if(await b.getAttribute("aria-pressed")!=="true")await b.click();
 await p.waitForFunction(kind=>document.querySelector('[data-action="'+kind+'"]')?.getAttribute("aria-pressed")==="true",kind,{timeout:15000});
}
async function inbound(p,kind,requireRelay=false){
 await p.waitForFunction(async ({kind,requireRelay})=>{
  for(const peer of window.__mediaLabPeers){
   const stats=await peer.getStats();
   const received=[...stats.values()].some(s=>s.type==="inbound-rtp"&&(s.kind||s.mediaType)===kind&&s.bytesReceived>0);
   if(!received)continue;
   if(!requireRelay)return true;
   for(const transport of stats.values()){
    if(transport.type!=="transport"||!transport.selectedCandidatePairId)continue;
    const pair=stats.get(transport.selectedCandidatePairId),candidate=pair&&stats.get(pair.localCandidateId);
    if(pair?.state==="succeeded"&&candidate?.candidateType==="relay")return true;
   }
  }
  return false;
 },{kind,requireRelay},{timeout:45000});
}
test("SFU local real: sete navegadores, mídia RTP e moderação",{skip:!enabled,timeout:180000},async t=>{
 const {pages,errors}=await lab(t,{count:7,sfu:true});
 // Todos ficam em galeria durante a medição de RTP; no palco, a paginação pode ocultar um publicador.
 for(const p of pages)await p.locator('[data-layout="gallery"]').evaluate(el=>el.click());
 const [a,b]=pages;
 for(const p of [a,b]){await enable(p,"mic");await enable(p,"cam");}
 // Os dois publicadores e os cinco ouvintes precisam receber áudio e vídeo.
 await Promise.all(pages.flatMap(p=>[inbound(p,"audio"),inbound(p,"video")]));
 for(const p of pages)await p.waitForFunction(()=>document.querySelector("[data-camera-count]")?.textContent.startsWith("7 / 7"),null,{timeout:20000});
 console.log("[lab] SFU: 7 participantes com RTP recebido; 2 publicadores.");
 await selector(a,'[data-action="leave"]').click();
 assert.deepEqual(errors,[],"Erros JavaScript não tratados");
});
test("TURN local real: conexão P2P forçada a relay, áudio e vídeo",{skip:!relay,timeout:180000},async t=>{
 const secret=process.env.ZEN_MEET_LOCAL_TURN_SECRET||"";
 // Segredo descartável do coturn local; nenhum endpoint de provedor comercial.
 const turn=configurarTurn({MEET_TURN_ENABLED:"1",MEET_TURN_URLS:"turn:127.0.0.1:3478?transport=udp",MEET_TURN_SECRET:secret});
 const {pages,errors}=await lab(t,{count:2,sfu:false,turn,forceRelay:true});
 for(const p of pages){await enable(p,"mic");await enable(p,"cam");}
 await Promise.all(pages.flatMap(p=>[inbound(p,"audio",true),inbound(p,"video",true)]));
 console.log("[lab] TURN: RTP bidirecional com candidato relay selecionado.");
 assert.deepEqual(errors,[]);
});
