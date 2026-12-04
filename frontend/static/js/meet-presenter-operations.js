/* Session-scoped presenter operations: no delayed rendering can publish into a new room. */
(function(){
"use strict";
function assertCurrent(current,message="A reunião foi encerrada."){
 if(!current())throw Error(message);
}
async function renderPage({doc,index,encode,current}){
 assertCurrent(current);const canvas=await doc.render(index);assertCurrent(current);
 const jpeg=await encode(canvas);assertCurrent(current);return jpeg;
}
async function exportPdf({doc,request,writerFactory,compose,current,progress}){
 const check=()=>assertCurrent(current,"Exportação interrompida.");
 check();const snapshot=await request("presenter_exportar",{documento:doc.documento});check();
 if(snapshot.total!==doc.total)throw Error("Documento divergente.");
 const pages=new Map(snapshot.paginas.map(p=>[p.indice,p.itens])),writer=writerFactory(doc.total);
 for(let i=0;i<doc.total;i++){
  check();progress(i,doc.total);const canvas=await doc.render(i);check();
  if(pages.has(i)){await compose(canvas,pages.get(i));check();}
  await writer.page(canvas);check();
 }
 const blob=await writer.finish();check();return blob;
}
window.ZenMeetPresenterOperations=Object.freeze({assertCurrent,renderPage,exportPdf});
})();
