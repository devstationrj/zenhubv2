import test from "node:test";
import assert from "node:assert/strict";
import { validarPagina,urlGoogleSlides,importarGoogleSlides } from "../backend/web/meet-apresentacoes.js";
import {configuracaoMeetGoogle} from "../backend/config.js";
import {cabecalhosMeetGoogle} from "../backend/web/seguranca.js";
import {readFileSync} from "node:fs";
import vm from "node:vm";

test("valida página e limites do arquivo rasterizado",()=>{
 const jpeg=Buffer.from([255,216,255,0,255,217]).toString("base64"),d={nome:"Teste.pdf",total:2,indice:1,jpeg};
 assert.equal(validarPagina(d).indice,1);
 for(const patch of [{total:151},{indice:2},{indice:-1},{nome:""},{jpeg:"PHNjcmlwdD4="},{jpeg:"A".repeat(200000)}])assert.equal(validarPagina({...d,...patch}),null);
});
test("URL do Google restrita ao formato oficial",()=>{
 const url="https://docs.google.com/presentation/d/abcdefghijklmn/edit#slide=id.p";
 assert.equal(urlGoogleSlides(url),"https://docs.google.com/presentation/d/abcdefghijklmn/export/pdf");
 for(const s of ["http://docs.google.com/presentation/d/abcdefghijklmn/edit","https://docs.google.com.evil.example/presentation/d/abcdefghijklmn/edit","https://user@docs.google.com/presentation/d/abcdefghijklmn/edit","https://docs.google.com/presentation/d/e/abcdefghij/pub","https://127.0.0.1/","https://docs.google.com:8443/presentation/d/abcdefghijklmn/edit"])assert.equal(urlGoogleSlides(s),null);
});
test("importação PDF limita destino e tamanho, sem seguir login externo",async()=>{
 const url="https://docs.google.com/presentation/d/abcdefghijklmn/edit";
 let urls=[];
 const pdf=await importarGoogleSlides(url,{fetcher:async u=>{urls.push(u);return new Response("%PDF-1.7\nfake",{headers:{"content-type":"application/pdf"}});}});
 assert.equal(pdf.subarray(0,5).toString(),"%PDF-");
 assert.equal(urls.length,1);
 await assert.rejects(()=>importarGoogleSlides(url,{fetcher:async()=>new Response(null,{status:302,headers:{location:"https://evil.example/x"}})}));
 await assert.rejects(()=>importarGoogleSlides(url,{fetcher:async()=>new Response("login",{headers:{"content-type":"text/html"}})}));
 await assert.rejects(()=>importarGoogleSlides(url,{fetcher:async()=>new Response("%PDF-1.7",{headers:{"content-type":"application/pdf","content-length":"11000000"}})}));
});

test("Google Picker: configuração opt-in e CSP restrita",()=>{
 const env={MEET_GOOGLE_PICKER_ENABLED:"1",MEET_GOOGLE_CLIENT_ID:"1234567890-test.apps.googleusercontent.com",MEET_GOOGLE_API_KEY:"AIza"+"x".repeat(35),MEET_GOOGLE_APP_ID:"1234567890"};
 assert.equal(configuracaoMeetGoogle({...env,MEET_GOOGLE_PICKER_ENABLED:"0"}),null);
 assert.equal(configuracaoMeetGoogle({...env,MEET_GOOGLE_API_KEY:"invalid"}),null);
 assert.equal(configuracaoMeetGoogle(env).appId,"1234567890");
 const h={"Content-Security-Policy":"default-src 'self'; script-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'"};
 cabecalhosMeetGoogle({get:k=>h[k],set:(k,v)=>h[k]=v});
 assert.match(h["Content-Security-Policy"],/https:\/\/accounts.google.com\/gsi\/client/);assert.match(h["Content-Security-Policy"],/frame-ancestors 'none'/);
 assert.doesNotMatch(h["Content-Security-Policy"],/unsafe-eval/);assert.equal(h["Cross-Origin-Opener-Policy"],"same-origin-allow-popups");
});
test("Google Picker: endpoints fixos e PDF limitado",async()=>{
 const ctx={window:{},Blob,File,Uint8Array};vm.runInNewContext(readFileSync("frontend/static/js/meet-google-picker.js","utf8"),ctx);const api=ctx.window.ZenMeetGooglePicker,id="abcdefghij1234";
 assert.equal(api.route(id,"application/vnd.google-apps.presentation"),"https://www.googleapis.com/drive/v3/files/"+id+"/export?mimeType=application%2Fpdf");
 assert.match(api.route(id,"application/pdf"),/alt=media/);
 assert.throws(()=>api.route("https://evil.example","application/pdf"));assert.throws(()=>api.route(id,"application/zip"));
 assert.equal(api.pdfName("Teste.pdf"),"Teste.pdf");
 const urls=[],file=await api.downloadSelected({id},"fake-token",undefined,async(u,o)=>{
  urls.push(u);assert.equal(o.headers.Authorization,"Bearer fake-token");assert.equal(o.credentials,"omit");assert.equal(o.redirect,"error");
  return urls.length===1?new Response(JSON.stringify({id,name:"Privado",mimeType:"application/vnd.google-apps.document",capabilities:{canDownload:true}})):new Response("%PDF-1.7",{headers:{"content-type":"application/pdf"}});
 });
 assert.equal(file.name,"Privado.pdf");assert.equal(urls.length,2);
 await assert.rejects(()=>api.readPdf(new Response("bad",{headers:{"content-type":"application/pdf"}})));
 await assert.rejects(()=>api.readPdf(new Response("%PDF-1.7",{headers:{"content-type":"application/pdf","content-length":"12000000"}})));
 await assert.rejects(()=>api.downloadSelected({id},"fake-token",undefined,async()=>new Response(JSON.stringify({id,mimeType:"application/pdf",capabilities:{canDownload:false}}))));
});

test("Office: números, porcentagens, datas e visibilidade de abas",()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-importar.js","utf8"),ctx);const api=ctx.window.ZenMeetImport;
 assert.equal(api.formatCell("1234.56",4),"1.234,56");assert.equal(api.formatCell("0.125",10),"12,50%");assert.equal(api.formatCell("0.5",20),"12:00");
 assert.equal(api.formatCell("60",14),"29/02/1900");assert.equal(api.formatCell("1",14,true),"02/01/1904");assert.equal(api.formatCell("1",14,false),"01/01/1900");
 assert.equal(api.formatCell("00123",0),"00123");assert.equal(api.formatCell("abc",4),"abc");
 assert.equal(api.visibleSheet("hidden"),false);assert.equal(api.visibleSheet("veryHidden"),false);assert.equal(api.visibleSheet("visible"),true);assert.equal(api.visibleSheet(null),true);
 assert.equal(api.xmlTrue("0",true),false);assert.equal(api.xmlTrue(null,true),true);assert.equal(api.xmlTrue("1"),true);
 assert.equal(api.fontSpec(24,true,true,"Liberation Sans"),'italic bold 24px "Liberation Sans", Arial');assert.equal(api.fontSpec(24,false,false,'bad";url(x)'),"24px Arial");
});
