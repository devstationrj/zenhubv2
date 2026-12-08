/* Session-scoped presenter operations: no delayed rendering can publish into a new room. */
(function(){
"use strict";
function assertCurrent(current,message="A reunião foi encerrada."){
 if(!current())throw Error(message);
}
function releaseCanvas(canvas){if(canvas){canvas.width=0;canvas.height=0;}}
async function renderPage({doc,index,encode,current}){
 assertCurrent(current);const canvas=await doc.render(index,{current});
 try{assertCurrent(current);const jpeg=await encode(canvas);assertCurrent(current);return jpeg;}finally{releaseCanvas(canvas);}
}
// Bounded, session-local cache of the SAME high-fidelity JPEG used on air.
// Count UTF-16 bytes conservatively; never keep decoded canvases here.
function createPageCache({maxBytes=32*1024*1024,maxEntries=8}={}){
 const entries=new Map(),pending=new Map();let bytes=0,generation=0;
 const key=(doc,index)=>doc.documento+":"+index;
 function drop(k){const e=entries.get(k);if(e){bytes-=e.bytes;entries.delete(k);}}
 function has(doc,index){return entries.has(key(doc,index));}
 async function get({doc,index,encode,current}){
  assertCurrent(current);
  if(!doc.pdf||!doc.documento)return renderPage({doc,index,encode,current});
  const k=key(doc,index),hit=entries.get(k);
  if(hit){entries.delete(k);entries.set(k,hit);return hit.jpeg;}
  const g=generation;let job=pending.get(k);
  if(!job){
   job=renderPage({doc,index,encode,current:()=>generation===g}).then(jpeg=>{
    if(generation!==g)throw Error("A reunião foi encerrada.");
    const cost=jpeg.length*2;
    if(cost<=maxBytes&&maxEntries>0){
     drop(k);while(entries.size&&(entries.size>=maxEntries||bytes+cost>maxBytes))drop(entries.keys().next().value);
     entries.set(k,{jpeg,bytes:cost});bytes+=cost;
    }
    return jpeg;
   }).finally(()=>{if(pending.get(k)===job)pending.delete(k);});
   pending.set(k,job);
  }
  const jpeg=await job;assertCurrent(()=>generation===g&&current());return jpeg;
 }
 function reset(){generation++;entries.clear();pending.clear();bytes=0;}
 return Object.freeze({get,has,reset,stats:()=>({entries:entries.size,bytes,pending:pending.size})});
}
function neighborPages(index,total){return [index+1,index+2,index-1].filter(i=>i>=0&&i<total);}
async function preview({doc,index,width,current,createCanvas}){
 assertCurrent(current);const canvas=await doc.render(index,{current,previewWidth:width});let small=null;
 try{
  assertCurrent(current);small=createCanvas();const scale=Math.min(width/canvas.width,width*1.5/canvas.height,1);
  small.width=Math.max(1,Math.round(canvas.width*scale));small.height=Math.max(1,Math.round(canvas.height*scale));
  small.getContext("2d").drawImage(canvas,0,0,small.width,small.height);return small.toDataURL("image/jpeg",width===160?.75:.8);
 }finally{releaseCanvas(canvas);releaseCanvas(small);}
}
async function exportPdf({doc,request,writerFactory,compose,current,progress}){
 const check=()=>assertCurrent(current,"Exportação interrompida.");
 check();const snapshot=await request("presenter_exportar",{documento:doc.documento});check();
 if(snapshot.total!==doc.total)throw Error("Documento divergente.");
 const pages=new Map(snapshot.paginas.map(p=>[p.indice,p.itens])),writer=writerFactory(doc.total);
 for(let i=0;i<doc.total;i++){
  check();progress(i,doc.total);const canvas=await doc.render(i,{current});
  try{check();if(pages.has(i)){await compose(canvas,pages.get(i));check();}
  await writer.page(canvas);check();}finally{releaseCanvas(canvas);}
 }
 const blob=await writer.finish();check();return blob;
}
window.ZenMeetPresenterOperations=Object.freeze({assertCurrent,renderPage,exportPdf,preview,releaseCanvas,createPageCache,neighborPages});
})();
