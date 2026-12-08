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
window.ZenMeetPresenterOperations=Object.freeze({assertCurrent,renderPage,exportPdf,preview,releaseCanvas});
})();
