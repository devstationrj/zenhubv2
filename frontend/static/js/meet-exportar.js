/* Minimal raster PDF writer, local export only; no document or annotation data leaves the browser. */
(function(){
"use strict";
const enc=new TextEncoder();
function pdfWriter(total){
 if(!Number.isInteger(total)||total<1||total>1000)throw Error("Quantidade de páginas inválida.");
 const parts=[],offsets=[0],limit=32*1024*1024;let size=0,n=0;
 function append(x){const a=typeof x==="string"?enc.encode(x):x;size+=a.byteLength;if(size>limit)throw Error("PDF acima de 32 MB.");parts.push(a);}
 function object(id,data){offsets[id]=size;append(id+" 0 obj\n");for(const d of data)append(d);append("\nendobj\n");}
 append("%PDF-1.4\n");object(1,["<< /Type /Catalog /Pages 2 0 R >>"]);
 object(2,["<< /Type /Pages /Count "+total+" /Kids ["+Array.from({length:total},(_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>"]);
 return {
 async page(canvas){
  if(n>=total)throw Error("Páginas excedidas.");
  const blob=await new Promise(r=>canvas.toBlob(r,"image/jpeg",.84));if(!blob)throw Error("Não foi possível codificar a página.");
  const image=new Uint8Array(await blob.arrayBuffer()),id=3+n*3,w=canvas.width,h=canvas.height,scale=Math.min(1,842/Math.max(w,h)),pw=Math.max(1,Math.round(w*scale)),ph=Math.max(1,Math.round(h*scale));
  const ops="q\n"+pw+" 0 0 "+ph+" 0 0 cm\n/Im0 Do\nQ\n";
  object(id,["<< /Type /Page /Parent 2 0 R /MediaBox [0 0 "+pw+" "+ph+"] /Resources << /XObject << /Im0 "+(id+1)+" 0 R >> >> /Contents "+(id+2)+" 0 R >>"]);
  object(id+1,["<< /Type /XObject /Subtype /Image /Width "+w+" /Height "+h+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length "+image.length+" >>\nstream\n",image,"\nendstream"]);
  object(id+2,["<< /Length "+enc.encode(ops).length+" >>\nstream\n",ops,"endstream"]);n++;
 },
 finish(){
  if(n!==total)throw Error("PDF incompleto.");
  const start=size,count=3+total*3;
  append("xref\n0 "+count+"\n0000000000 65535 f \n");
  for(let i=1;i<count;i++)append(String(offsets[i]).padStart(10,"0")+" 00000 n \n");
  append("trailer\n<< /Size "+count+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n");
  return new Blob(parts,{type:"application/pdf"});
 }};
}
window.ZenMeetExport={pdfWriter};
})();
