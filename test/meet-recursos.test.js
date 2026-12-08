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
