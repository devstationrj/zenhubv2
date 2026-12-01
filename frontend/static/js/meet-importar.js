// Importação local: não executa macros, scripts nem fórmulas de Office.
(function(){
"use strict";
const MAX=20*1024*1024,PAGES=150,VENDOR="/static/vendor/meet-presentations/";
const ext=n=>n.split(".").at(-1).toLowerCase();
const nodes=(x,n)=>[...x.getElementsByTagNameNS("*",n)];
const one=(x,n)=>nodes(x,n)[0];
const text=x=>nodes(x,"t").map(t=>t.textContent).join("");
const num=(x,k,d=0)=>Number(x?.getAttribute(k)||d);
const cnv=(w=1200,h=675)=>{const c=document.createElement("canvas");c.width=w;c.height=h;const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,w,h);return c;};
function wrap(g,str,w){const result=[];for(const paragraph of String(str).split("\n")){let line="";for(const word of paragraph.split(/\s+/)){const test=line?line+" "+word:word;if(g.measureText(test).width>w&&line){result.push(line);line=word;}else line=test;while(g.measureText(line).width>w&&line.length>1){let n=Math.max(1,Math.floor(line.length*w/g.measureText(line).width));result.push(line.slice(0,n));line=line.slice(n);}}result.push(line);}return result;}
function pagesText(name,paragraphs){
 const measure=cnv(1200,1600).getContext("2d");measure.font="25px Arial";const lines=[];for(const p of paragraphs){for(const l of wrap(measure,p,1060))lines.push(l);lines.push("");if(lines.length>4650)throw Error("Documento excede o limite de páginas.");}
 const count=Math.max(1,Math.ceil(lines.length/48));if(count>PAGES)throw Error("Documento excede 150 páginas.");
 return {nome:name,total:count,async render(i){const c=cnv(1200,1600),g=c.getContext("2d");g.fillStyle="#596575";g.font="19px Arial";g.fillText(name.slice(0,100),70,48,1060);g.strokeStyle="#d9dfe6";g.beginPath();g.moveTo(70,66);g.lineTo(1130,66);g.stroke();g.fillStyle="#17212e";g.font="25px Arial";lines.slice(i*48,(i+1)*48).forEach((l,j)=>g.fillText(l,70,105+j*29,1060));g.fillStyle="#687386";g.font="18px Arial";g.fillText((i+1)+" / "+count,70,1560);return c;}};
}
function checkZip(buf){
 // Verifica tamanhos do diretório central antes da descompressão; rejeita ZIP64 e entradas criptografadas.
 const v=new DataView(buf);let end=-1;for(let i=v.byteLength-22;i>=Math.max(0,v.byteLength-65557);i--){if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===v.byteLength){end=i;break;}}
 if(end<0)throw Error("Arquivo Office inválido.");
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),start=v.getUint32(end+16,true);
 if(v.getUint16(end+4,true)||v.getUint16(end+6,true)||count>2500||start+size>end)throw Error("Arquivo Office muito complexo.");
 let at=start,total=0;
 for(let i=0;i<count;i++){if(at+46>end||v.getUint32(at,true)!==0x02014b50)throw Error("Arquivo Office inválido.");const flags=v.getUint16(at+8,true),len=v.getUint32(at+24,true);total+=len;if(flags&1||len>24*1024*1024||total>100*1024*1024)throw Error("Arquivo Office ultrapassa os limites de segurança.");at+=46+v.getUint16(at+28,true)+v.getUint16(at+30,true)+v.getUint16(at+32,true);}
 if(at!==start+size)throw Error("Diretório ZIP inválido.");
}
async function zipOf(buf){if(!window.JSZip)throw Error("Importador Office indisponível. Atualize o deploy.");checkZip(buf);return window.JSZip.loadAsync(buf);}
async function xml(z,p,optional=false){const f=z.file(p);if(!f){if(optional)return null;throw Error("Estrutura Office incompleta: "+p);}const s=await f.async("string");if(s.length>8*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(s))throw Error("XML inválido ou muito grande.");const x=new DOMParser().parseFromString(s,"application/xml");if(x.querySelector("parsererror"))throw Error("XML Office inválido.");return x;}
function resolvePath(base,target){if(!target||/^[a-z]+:|\\/i.test(target))return null;const parts=target.startsWith("/")?[]:base.split("/").slice(0,-1);for(const p of target.split("/")){if(p===".."){if(!parts.length)return null;parts.pop();}else if(p&&p!==".")parts.push(p);}return parts.join("/");}
async function rels(z,p){const parts=p.split("/"),n=parts.pop(),x=await xml(z,parts.join("/")+"/_rels/"+n+".rels",true);return new Map(x?nodes(x,"Relationship").filter(r=>r.getAttribute("TargetMode")!=="External").map(r=>[r.getAttribute("Id"),resolvePath(p,r.getAttribute("Target"))]):[]);}
const rid=x=>x.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id")||x.getAttribute("r:id");
async function image(z,p){if(!p||!/\.(png|jpe?g|webp|gif)$/i.test(p)||!z.file(p))return null;try{const data=await z.file(p).async("uint8array");if(data.length>8*1024*1024)return null;return await createImageBitmap(new Blob([data]));}catch{return null;}}
async function pptx(z,name){
 const main=await xml(z,"ppt/presentation.xml"),links=await rels(z,"ppt/presentation.xml"),paths=nodes(main,"sldId").map(x=>links.get(rid(x))).filter(Boolean),size=one(main,"sldSz");
 if(!paths.length||paths.length>PAGES)throw Error("Apresentação vazia ou acima de 150 slides.");
 const sw=num(size,"cx",12192000),sh=num(size,"cy",6858000);if(sw<=0||sh<=0)throw Error("Tamanho inválido.");
 const scale=Math.min(1440/sw,1100/sh),w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
 return {nome:name,total:paths.length,async render(i){
  const p=paths[i],x=await xml(z,p),ls=await rels(z,p),c=cnv(w,h),g=c.getContext("2d"),bg=one(x,"bg"),bgc=bg&&one(bg,"srgbClr");if(bgc&&/^[0-9a-f]{6}$/i.test(bgc.getAttribute("val"))){g.fillStyle="#"+bgc.getAttribute("val");g.fillRect(0,0,w,h);}
  const tree=one(x,"spTree");let fallback=35;
  for(const shape of [...(tree?.children||[])]){
   if(!["sp","pic","graphicFrame","cxnSp"].includes(shape.localName))continue;
   const xf=one(shape,"xfrm"),off=xf&&one(xf,"off"),ex=xf&&one(xf,"ext"),X=off?num(off,"x")*scale:36,Y=off?num(off,"y")*scale:fallback,W=ex?num(ex,"cx")*scale:w-72,H=ex?num(ex,"cy")*scale:Math.min(150,h-Y);
   if(W<=0||H<=0)continue;g.save();g.beginPath();g.rect(X,Y,W,H);g.clip();
   if(shape.localName==="pic"){const blip=one(shape,"blip"),id=blip?.getAttribute("r:embed"),im=await image(z,ls.get(id));if(im){g.drawImage(im,X,Y,W,H);im.close();}}
   else{
    const sp=one(shape,"spPr"),fill=sp&&one(sp,"solidFill"),color=fill&&one(fill,"srgbClr");if(color&&/^[0-9a-f]{6}$/i.test(color.getAttribute("val"))){g.fillStyle="#"+color.getAttribute("val");g.fillRect(X,Y,W,H);}
    let yy=Y+8;
    for(const par of nodes(shape,"p")){
      const runs=nodes(par,"r"),str=text(par);if(!str)continue;const prop=runs[0]&&one(runs[0],"rPr"),pt=num(prop,"sz",2400)/100,fs=Math.max(10,Math.min(80,pt*12700*scale));const fc=prop&&one(prop,"srgbClr"),hex=fc?.getAttribute("val");g.fillStyle=/^[0-9a-f]{6}$/i.test(hex||"")?"#"+hex:"#202632";g.font=(prop?.getAttribute("b")==="1"?"bold ":"")+fs+"px Arial";for(const line of wrap(g,str,Math.max(20,W-14))){yy+=fs*1.2;if(yy>Y+H)break;g.fillText(line,X+7,yy,Math.max(1,W-14));}yy+=4;if(yy>Y+H)break;
    }
   }
   g.restore();if(!off)fallback+=H+8;
  }
  return c;
 }};
}
async function docx(z,name){const x=await xml(z,"word/document.xml"),body=one(x,"body");const paragraphs=[];for(const child of [...(body?.children||[])]){if(child.localName==="p")paragraphs.push(text(child));else if(child.localName==="tbl")for(const r of nodes(child,"tr"))paragraphs.push(nodes(r,"tc").map(c=>nodes(c,"p").map(text).join(" ")).join("  |  "));}return pagesText(name,paragraphs);}
function colIndex(s){let n=0;for(const c of s)n=n*26+c.charCodeAt(0)-64;return n-1;}
function gridDoc(name,tabs){
 const pages=[];for(const tab of tabs){const rows=tab.rows;let maxCol=1;for(const row of rows)maxCol=Math.max(maxCol,row?.length||0);if(maxCol>100||rows.length>2500)throw Error("Planilha muito grande para a prévia; apresente a tela.");for(let start=0;start<Math.max(1,rows.length);start+=17)for(let col=0;col<maxCol;col+=8){pages.push({tab,start,col});if(pages.length>PAGES)throw Error("Planilha excede 150 páginas de prévia.");}}
 if(!pages.length)throw Error("Planilha vazia.");
 return {nome:name,total:pages.length,async render(i){const {tab,start,col}=pages[i],c=cnv(1440,860),g=c.getContext("2d"),cw=166,rh=41;
 g.fillStyle="#233d55";g.fillRect(0,0,1440,56);g.fillStyle="#fff";g.font="bold 23px Arial";g.fillText(tab.name+" · "+name,28,36,1380);
 g.font="19px Arial";g.fillStyle="#425368";g.fillText("Linhas "+(start+1)+"–"+Math.min(start+17,Math.max(1,tab.rows.length))+" · Colunas "+(col+1)+"–"+(col+8),28,88);
 for(let r=0;r<17;r++){const row=tab.rows[start+r]||[];for(let j=0;j<8;j++){const X=56+j*cw,Y=110+r*rh;g.fillStyle=r%2?"#f1f5f8":"#fff";g.fillRect(X,Y,cw,rh);g.strokeStyle="#c9d4df";g.strokeRect(X,Y,cw,rh);g.save();g.beginPath();g.rect(X+3,Y,cw-6,rh);g.clip();g.fillStyle="#233142";g.font="18px Arial";g.fillText(String(row[col+j]??"").slice(0,220),X+7,Y+27);g.restore();}g.fillStyle="#687386";g.font="16px Arial";g.fillText(String(start+r+1),9,110+r*rh+27);}
 return c;}};
}
async function xlsx(z,name){
 const x=await xml(z,"xl/workbook.xml"),ls=await rels(z,"xl/workbook.xml"),ss=await xml(z,"xl/sharedStrings.xml",true),strings=ss?nodes(ss,"si").map(text):[],tabs=[];
 for(const sheet of nodes(x,"sheet")){const p=ls.get(rid(sheet));if(!p)continue;const data=await xml(z,p),rows=[];for(const rr of nodes(data,"row")){const idx=num(rr,"r",rows.length+1)-1;if(idx<0||idx>=2500)throw Error("Planilha muito grande.");const row=[];for(const c of nodes(rr,"c")){const m=(c.getAttribute("r")||"").match(/^([A-Z]+)\d+$/),j=m?colIndex(m[1]):row.length;if(j<0||j>=100)throw Error("Planilha com mais de 100 colunas.");const v=one(c,"v")?.textContent||"",type=c.getAttribute("t");row[j]=type==="s"?(strings[Number(v)]||""):type==="inlineStr"?text(c):type==="b"?(v==="1"?"TRUE":"FALSE"):v||((one(c,"f")?.textContent)?"="+one(c,"f").textContent:"");}rows[idx]=row;}tabs.push({name:sheet.getAttribute("name")||"Planilha",rows});}
 return gridDoc(name,tabs);
}
function parseCsv(s){
 const first=s.split(/\r?\n/,1)[0],sep=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?";":",";let field="",row=[],rows=[],quoted=false;
 for(let i=0;i<s.length;i++){const ch=s[i];if(ch==='"'){if(quoted&&s[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&ch===sep){row.push(field);field="";}else if(!quoted&&(ch==="\n"||ch==="\r")){if(ch==="\r"&&s[i+1]==="\n")i++;row.push(field);rows.push(row);row=[];field="";if(rows.length>2500)throw Error("CSV muito grande.");}else field+=ch;if(field.length>20000)throw Error("Célula muito longa.");}
 if(quoted)throw Error("CSV com aspas incompletas.");if(field||row.length){row.push(field);rows.push(row);}return rows;
}
async function pdf(buf,name){const lib=await import(VENDOR+"pdf.mjs");lib.GlobalWorkerOptions.workerSrc=VENDOR+"pdf.worker.mjs";const task=lib.getDocument({data:new Uint8Array(buf),isEvalSupported:false,cMapUrl:VENDOR+"cmaps/",cMapPacked:true,standardFontDataUrl:VENDOR+"standard_fonts/",wasmUrl:VENDOR+"wasm/",useSystemFonts:true,disableFontFace:false,enableXfa:false,maxImageSize:16000000});const p=await task.promise;if(p.numPages>PAGES){await p.destroy();throw Error("PDF excede 150 páginas.");}return {nome:name,total:p.numPages,dispose:()=>p.destroy(),async render(i){const page=await p.getPage(i+1),v=page.getViewport({scale:1}),scale=Math.min((v.height>v.width?1500:1600)/v.width,(v.height>v.width?2100:1250)/v.height,3),viewport=page.getViewport({scale}),c=cnv(Math.ceil(viewport.width),Math.ceil(viewport.height));await page.render({canvasContext:c.getContext("2d"),canvas:c,viewport}).promise;page.cleanup();return c;}};}
async function carregar(file){if(!file||!file.size||file.size>MAX)throw Error("Escolha um arquivo de até 20 MB.");const nome=file.name.slice(0,160),e=ext(file.name),buf=await file.arrayBuffer();
 if(e==="pdf")return pdf(buf,nome);
 if(["pptx","docx","xlsx"].includes(e)){const z=await zipOf(buf);return e==="pptx"?pptx(z,nome):e==="docx"?docx(z,nome):xlsx(z,nome);}
 if(e==="txt"||e==="md")return pagesText(nome,new TextDecoder().decode(buf).split(/\r?\n/));
 if(e==="csv")return gridDoc(nome,[{name:"CSV",rows:parseCsv(new TextDecoder().decode(buf))}]);
 if(["png","jpg","jpeg","webp"].includes(e)){const im=await createImageBitmap(file);const scale=Math.min(1440/im.width,1250/im.height,1);return {nome,total:1,dispose:()=>im.close(),async render(){const c=cnv(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)));c.getContext("2d").drawImage(im,0,0,c.width,c.height);return c;}};}
 throw Error("Formato não suportado. Exporte para PDF ou apresente a tela.");
}
async function jpeg(c){for(let i=0;i<9;i++){const q=[.9,.78,.65,.55,.45,.4,.45,.4,.35][i];if(i===6){const next=cnv(Math.round(c.width*.75),Math.round(c.height*.75));next.getContext("2d").drawImage(c,0,0,next.width,next.height);c=next;}const raw=c.toDataURL("image/jpeg",q).split(",")[1];if(raw&&raw.length<=184000&&encodeURIComponent(raw).length<=240000)return raw;}throw Error("Página complexa demais para o limite de transmissão. Use compartilhamento de tela.");}
window.ZenMeetImport={carregar,jpeg};
})();