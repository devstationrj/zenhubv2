import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
function load(){
 const document={createElement(){return {width:0,height:0,getContext(){return {fillRect(){},drawImage(){}};},toDataURL(){return "data:preview";}};}};
 const ctx={window:{},document};for(const name of ["meet-importar","meet-presenter-operations"])vm.runInNewContext(readFileSync("frontend/static/js/"+name+".js","utf8"),ctx);
 return {api:ctx.window.ZenMeetImport,ops:ctx.window.ZenMeetPresenterOperations,document};
}
test("05.6.2: PDF preserva resolução ao vivo e usa canvas reduzido somente na prévia",async()=>{
 const {api,ops,document}=load();let running=0,max=0,cleanups=0;
 const p={numPages:1000,async getPage(){return {getViewport:({scale})=>({width:800*scale,height:1000*scale}),render(){running++;max=Math.max(max,running);return {promise:Promise.resolve().then(()=>{running--;}),cancel(){}};},cleanup(){cleanups++;}};},async destroy(){}};
 const doc=api.pdfRenderer(p,"Longo.pdf");
 const [full,thumb]=await Promise.all([doc.render(999),doc.render(0,{previewWidth:160})]);
 assert.equal(full.width,3000);assert.equal(full.height,3750);assert.equal(thumb.width,160);assert.equal(thumb.height,200);assert.equal(max,1);assert.equal(cleanups,2);
 ops.releaseCanvas(full);ops.releaseCanvas(thumb);assert.equal(full.width,0);assert.equal(thumb.height,0);
 assert.equal(await ops.preview({doc,index:9,width:320,current:()=>true,createCanvas:()=>document.createElement("canvas")}),"data:preview");await doc.dispose();
 await assert.rejects(doc.render(0),/cancelada/);
});
test("05.6.2: cancelamento da renderização ativa e descarte de tarefas obsoletas",async()=>{
 const {api}=load();let started,resolveStarted;const ready=new Promise(r=>resolveStarted=r);let cancels=0,destructions=0,reads=0;
 const p={numPages:2,async getPage(){reads++;return {getViewport:({scale})=>({width:800*scale,height:1000*scale}),render(){let reject;const promise=new Promise((_r,j)=>reject=j);started=true;resolveStarted();return {promise,cancel(){cancels++;reject(Error("cancelado"));}};},cleanup(){}};},async destroy(){destructions++;}};
 const doc=api.pdfRenderer(p,"Teste.pdf"),active=doc.render(0);await ready;assert.equal(started,true);
 const queued=doc.render(1,{current:()=>false});const errors=Promise.all([assert.rejects(active,/cancelado/),assert.rejects(queued,/cancelada/)]);
 await doc.dispose();await doc.dispose();await errors;assert.equal(reads,1);assert.equal(cancels,1);assert.equal(destructions,1);
});
test("05.6.2: canvas liberado inclusive se a codificação falhar",async()=>{
 const {ops}=load(),canvas={width:100,height:100},doc={async render(){return canvas;}};
 await assert.rejects(ops.renderPage({doc,index:0,current:()=>true,encode:async()=>{throw Error("falha");}}),/falha/);
 assert.equal(canvas.width,0);assert.equal(canvas.height,0);
});


test("05.6.3: cache de páginas em qualidade de transmissão, compartilhamento da tarefa e LRU",async()=>{
 const {ops}=load();const cache=ops.createPageCache({maxBytes:12,maxEntries:2});let renders=0;
 const doc={pdf:true,documento:"a",total:1000,async render(i){renders++;return {width:100,height:100,i};}};
 const get=index=>cache.get({doc,index,current:()=>true,encode:async c=>"p"+c.i});
 const both=await Promise.all([get(0),get(0)]);assert.equal(both.join(","),"p0,p0");assert.equal(renders,1);
 await get(1);await get(0);await get(2);assert.equal(cache.has(doc,1),false);assert.equal(cache.has(doc,0),true);assert.equal(cache.stats().entries,2);assert.equal(cache.stats().bytes,8);
 await get(0);assert.equal(renders,3);assert.equal(await get(999),"p999");assert.ok(cache.stats().bytes<=12);
 assert.equal(ops.neighborPages(0,1000).join(","),"1,2");assert.equal(ops.neighborPages(999,1000).join(","),"998");assert.equal(ops.neighborPages(10,1000).join(","),"11,12,9");
 cache.reset();assert.equal(cache.stats().entries,0);assert.equal(cache.stats().bytes,0);
});
test("05.6.3: tarefa antiga não contamina cache de nova sessão e falhas podem ser repetidas",async()=>{
 const {ops}=load(),cache=ops.createPageCache();let release,started;const ready=new Promise(r=>started=r);
 const doc={pdf:true,documento:"same",async render(){started();return new Promise(r=>release=r);}};
 const old=cache.get({doc,index:0,current:()=>true,encode:async()=>"old"});await ready;const rejection=assert.rejects(old,/encerrada/);
 cache.reset();const fresh={pdf:true,documento:"same",async render(){return {width:1,height:1};}};
 const args={doc:fresh,index:0,current:()=>true,encode:async()=>"new"};
 assert.equal(await cache.get(args),"new");release({width:1,height:1});await rejection;assert.equal(await cache.get(args),"new");assert.equal(cache.stats().pending,0);
 await assert.rejects(cache.get({...args,index:1,encode:async()=>{throw Error("falha");}}),/falha/);assert.equal(await cache.get({...args,index:1}),"new");
});


test("05.6.4: Office carregado somente quando necessário, compartilhamento e nova tentativa",async()=>{
 const scripts=[],window={},document={createElement(){return {remove(){this.removed=true;}};},head:{append(s){scripts.push(s);}}};
 const ctx={window,document};vm.runInNewContext(readFileSync("frontend/static/js/meet-importar.js","utf8"),ctx);
 const api=window.ZenMeetImport;assert.equal(scripts.length,0);
 const a=api.officeLibrary(),b=api.officeLibrary();assert.equal(scripts.length,1);assert.equal(a,b);assert.match(scripts[0].src,/jszip.min.js$/);
 const rejected=Promise.all([assert.rejects(a,/indisponível/),assert.rejects(b,/indisponível/)]);scripts[0].onerror();await rejected;assert.equal(scripts[0].removed,true);
 const again=api.officeLibrary();assert.equal(scripts.length,2);window.JSZip={loadAsync(){}};scripts[1].onload();assert.equal(await again,window.JSZip);assert.equal(await api.officeLibrary(),window.JSZip);assert.equal(scripts.length,2);
});
