// Somente a imagem rasterizada da página atual fica na memória da sala.
const MAX_PAGINA=4*1024*1024;
export function validarPagina(d){
 if(!d||typeof d!=="object"||typeof d.nome!=="string"||!d.nome.trim()||d.nome.length>160||!Number.isInteger(d.total)||d.total<1||d.total>1000||!Number.isInteger(d.indice)||d.indice<0||d.indice>=d.total||typeof d.jpeg!=="string"||d.jpeg.length>Math.ceil(MAX_PAGINA/3)*4||d.jpeg.length%4!==0)return null;
 const bytes=Buffer.from(d.jpeg,"base64");
 // A recodificação canônica valida Base64 sem regex de vários megabytes.
 if(bytes.length<4||bytes.length>MAX_PAGINA||bytes.toString("base64")!==d.jpeg||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)return null;
 return {nome:d.nome.trim(),indice:d.indice,total:d.total,bytes};
}
export function urlGoogleSlides(raw){
 try{
  const u=new URL(raw);
  if(u.protocol!=="https:"||u.hostname!=="docs.google.com"||u.port||u.username||u.password)return null;
  const m=u.pathname.match(/^\/(presentation|document|spreadsheets)\/d\/([A-Za-z0-9_-]{10,180})(?:\/|$)/);
  if(!m)return null;
  return "https://docs.google.com/"+m[1]+"/d/"+m[2]+(m[1]==="presentation"?"/export/pdf":m[1]==="document"?"/export?format=pdf":"/export?format=pdf");
 }catch{return null;}
}
export async function importarGoogleSlides(raw,{fetcher=fetch}={}){
 let url=urlGoogleSlides(raw);if(!url)throw Error("Cole um link válido do Google Slides, Docs ou Sheets.");
 const signal=AbortSignal.timeout(18000),limite=10*1024*1024;
 for(let i=0;i<5;i++){
  const res=await fetcher(url,{redirect:"manual",signal,headers:{"Accept":"application/pdf"}});
  if([301,302,303,307,308].includes(res.status)){
   const next=new URL(res.headers.get("location")||"",url);
   await res.body?.cancel().catch(()=>{});
   if(next.protocol!=="https:"||next.username||next.password||next.port||!(next.hostname==="docs.google.com"||next.hostname.endsWith(".googleusercontent.com")))throw Error("O arquivo requer acesso privado. Exporte para PDF na sua conta Google ou apresente a aba.");
   url=next.href;continue;
  }
  if(!res.ok||!/^application\/pdf(?:;|$)/i.test(res.headers.get("content-type")||"")||Number(res.headers.get("content-length"))>limite||!res.body){await res.body?.cancel().catch(()=>{});throw Error("Não foi possível exportar o Slides. Verifique a permissão de leitura ou importe um PDF local de até 10 MB.");}
  const chunks=[];let size=0;const reader=res.body.getReader();
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limite){await reader.cancel();throw Error("O PDF exportado ultrapassa 10 MB.");}chunks.push(Buffer.from(value));}}finally{reader.releaseLock();}
  const b=Buffer.concat(chunks,size);if(b.subarray(0,5).toString()!=="%PDF-")throw Error("A exportação não retornou um PDF.");
  return b;
 }
 throw Error("Redirecionamentos excessivos na exportação.");
}
