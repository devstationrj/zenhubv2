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
 assert.equal(validarPagina({...d,total:1000,indice:999}).indice,999);
 assert.equal(validarPagina({...d,total:1000,indice:1000}),null);
 const large=Buffer.alloc(4*1024*1024);large[0]=255;large[1]=216;large[2]=255;large[large.length-2]=255;large[large.length-1]=217;
 const accepted=validarPagina({...d,jpeg:large.toString("base64")});assert.ok(accepted,"JPEG no limite de 4 MiB deve ser aceito");assert.equal(accepted.bytes.length,large.length);
 assert.equal(validarPagina({...d,jpeg:large.toString("base64").replace("A","-")}),null);
 const oversized=Buffer.concat([large.subarray(0,-2),Buffer.from([0,255,217])]);assert.equal(validarPagina({...d,jpeg:oversized.toString("base64")}),null);
 for(const patch of [{total:1001},{indice:2},{indice:-1},{nome:""},{jpeg:"PHNjcmlwdD4="},{jpeg:"A".repeat(200000)}])assert.equal(validarPagina({...d,...patch}),null);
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

test("importador local aceita até 500 MiB e rejeita excedentes antes de ler o arquivo",async()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-importar.js","utf8"),ctx);const api=ctx.window.ZenMeetImport,limite=500*1024*1024;let reads=0;
 const file=size=>({name:"Grande.pdf",size,arrayBuffer:async()=>{reads++;throw Error("leitura iniciada");}});
 await assert.rejects(()=>api.carregar(file(20*1024*1024+1)),/leitura iniciada/);
 await assert.rejects(()=>api.carregar(file(limite)),/leitura iniciada/);
 await assert.rejects(()=>api.carregar(file(limite+1)),/500 MiB/);
 await assert.rejects(()=>api.carregar(file(0)),/500 MiB/);
 assert.equal(reads,2);
});

test("Office: aceita mídia incorporada grande sem liberar XML nem descompressão ilimitada",async()=>{
 const ctx={window:{JSZip:{loadAsync:async()=>{throw Error("ZIP autorizado");}}},TextDecoder};vm.runInNewContext(readFileSync("frontend/static/js/meet-importar.js","utf8"),ctx);const api=ctx.window.ZenMeetImport,mib=1024*1024;
 // Apenas metadados do diretório central: testa limites sem alocar centenas de MiB.
 function file(entries){
  const records=entries.map(([name,size,flags=0])=>{const n=Buffer.from(name),r=Buffer.alloc(46+n.length);r.writeUInt32LE(0x02014b50);r.writeUInt16LE(flags,8);r.writeUInt32LE(size,24);r.writeUInt16LE(n.length,28);n.copy(r,46);return r;});
  const directory=Buffer.concat(records),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);const b=Buffer.concat([directory,end]);
  return {name:"Grande.pptx",size:b.length,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
 }
 await assert.rejects(()=>api.carregar(file([["ppt/media/video.mp4",450*mib],["ppt/slides/slide1.xml",1024]])),/ZIP autorizado/);
 await assert.rejects(()=>api.carregar(file([["ppt/slides/slide1.xml",25*mib]])),/limites de segurança/);
 await assert.rejects(()=>api.carregar(file([["ppt/media/video.mp4",501*mib]])),/limites de segurança/);
 await assert.rejects(()=>api.carregar(file([["ppt/media/a.mp4",500*mib],["ppt/media/b.mp4",500*mib],["ppt/media/c.mp4",25*mib]])),/limites de segurança/);
 await assert.rejects(()=>api.carregar(file([["ppt/media/video.mp4",1,1]])),/limites de segurança/);
});

test("importação de texto: aceita 1.000 páginas e rejeita 1.001",async()=>{
 const g={fillRect(){},measureText(t){return {width:t.length};}};
 const ctx={window:{},TextDecoder,document:{createElement(){return {getContext(){return g;}};}}};
 vm.runInNewContext(readFileSync("frontend/static/js/meet-importar.js","utf8"),ctx);
 const api=ctx.window.ZenMeetImport;
 const file=n=>{const b=new TextEncoder().encode(Array(n*24).fill("Linha").join("\n"));return {name:"Grande.txt",size:b.byteLength,arrayBuffer:async()=>b.buffer};};
 const doc=await api.carregar(file(1000));assert.equal(doc.total,1000);
 await assert.rejects(()=>api.carregar(file(1001)),/limite de páginas/);
});

test("exportação PDF aceita 1.000 páginas, preservando limite de bytes",async()=>{
 const ctx={window:{},TextEncoder,Blob,Uint8Array};vm.runInNewContext(readFileSync("frontend/static/js/meet-exportar.js","utf8"),ctx);
 const api=ctx.window.ZenMeetExport;
 assert.throws(()=>api.pdfWriter(1001),/Quantidade de páginas inválida/);
 const writer=api.pdfWriter(1000),canvas={width:100,height:200,toBlob(fn){fn(new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"}));}};
 for(let i=0;i<1000;i++)await writer.page(canvas);
 assert.match(await writer.finish().text(),/\/Count 1000\b/);
});

test("página complexa mantém resolução e qualidade máxima quando cabe no novo limite",async()=>{
 const large=Buffer.alloc(450000);large[0]=255;large[1]=216;large[2]=255;large[large.length-2]=255;large[large.length-1]=217;
 const raw=large.toString("base64"),qualities=[];
 class Reader{readAsDataURL(){this.result="data:image/jpeg;base64,"+raw;this.onload();}}
 const ctx={window:{},FileReader:Reader};vm.runInNewContext(readFileSync("frontend/static/js/meet-importar.js","utf8"),ctx);
 const canvas={width:3000,height:4200,toBlob(fn,type,q){qualities.push(q);fn({});}};
 assert.equal(await ctx.window.ZenMeetImport.jpeg(canvas),raw);
 assert.deepEqual(qualities,[1]);assert.equal(canvas.width,3000);assert.equal(canvas.height,4200);
});
