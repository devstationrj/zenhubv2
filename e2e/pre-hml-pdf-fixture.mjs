// Generates a valid 1000-page PDF with distinct uncompressed RGB image streams.
// No padding or private files; bounded disk size and one page buffer at a time.
import {open,rm} from "node:fs/promises";
export async function makeRasterPdf(file,mib){
 if(![100,250,500].includes(mib))throw Error("Use 100, 250 ou 500 MiB.");
 const count=1000,edge=Math.floor(Math.sqrt((mib-2)*1024*1024/(3*count))),image=Buffer.alloc(edge*edge*3);
 const f=await open(file,"wx",0o600);let offset=0;const offsets=[0];
 const write=async value=>{const buf=Buffer.isBuffer(value)?value:Buffer.from(value);let n=0;while(n<buf.length){const r=await f.write(buf,n,buf.length-n,offset);if(!r.bytesWritten)throw Error("Falha de escrita");n+=r.bytesWritten;offset+=r.bytesWritten;}};
 const object=async(id,...parts)=>{offsets[id]=offset;await write(id+" 0 obj\n");for(const part of parts)await write(part);await write("\nendobj\n");};
 try{
  await write("%PDF-1.4\n");await object(1,"<< /Type /Catalog /Pages 2 0 R >>");
  await object(2,"<< /Type /Pages /Count "+count+" /Kids ["+Array.from({length:count},(_,i)=>(3+i*3)+" 0 R").join(" ")+"] >>");
  for(let i=0;i<count;i++){
   const id=3+i*3,stream="q 160 0 0 160 20 70 cm /Im0 Do Q\n0.2 0.4 0.6 rg 20 20 "+(30+i%140)+" 20 re f\n";
   for(let y=0;y<edge;y++)for(let x=0;x<edge;x++){const j=(y*edge+x)*3;image[j]=(x+i*13)%256;image[j+1]=(y*2+i*7)%256;image[j+2]=((x>>4)^(y>>4)^i)*23%256;}
   await object(id,"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] /Resources << /XObject << /Im0 "+(id+2)+" 0 R >> >> /Contents "+(id+1)+" 0 R >>");
   await object(id+1,"<< /Length "+Buffer.byteLength(stream)+" >>\nstream\n",stream,"endstream");
   await object(id+2,"<< /Type /XObject /Subtype /Image /Width "+edge+" /Height "+edge+" /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length "+image.length+" >>\nstream\n",image,"\nendstream");
  }
  const xref=offset;await write("xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n");
  if(offset>mib*1024*1024)throw Error("Fixture acima do limite.");
 }catch(err){await f.close();await rm(file,{force:true});throw err;}
 await f.close();return offset;
}
