import test from "node:test";
import assert from "node:assert/strict";
import { validarPagina,urlGoogleSlides,importarGoogleSlides } from "../backend/web/meet-apresentacoes.js";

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
