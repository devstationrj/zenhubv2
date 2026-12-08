// Importação local: não executa macros, scripts nem fórmulas de Office.
(function(){
"use strict";
const MIB=1024*1024,MAX=500*MIB,PAGES=1000,VENDOR="/static/vendor/meet-presentations/";
const ext=n=>n.split(".").at(-1).toLowerCase();
const nodes=(x,n)=>[...x.getElementsByTagNameNS("*",n)];
const one=(x,n)=>nodes(x,n)[0];
const text=x=>nodes(x,"t").map(t=>t.textContent).join("");
const num=(x,k,d=0)=>Number(x?.getAttribute(k)||d);
const cnv=(w=1200,h=675)=>{const c=document.createElement("canvas");c.width=w;c.height=h;const g=c.getContext("2d");g.fillStyle="#fff";g.fillRect(0,0,w,h);return c;};
function wrap(g,str,w){const result=[];for(const paragraph of String(str).split("\n")){let line="";for(const word of paragraph.split(/\s+/)){const test=line?line+" "+word:word;if(g.measureText(test).width>w&&line){result.push(line);line=word;}else line=test;while(g.measureText(line).width>w&&line.length>1){let n=Math.max(1,Math.floor(line.length*w/g.measureText(line).width));result.push(line.slice(0,n));line=line.slice(n);}}result.push(line);}return result;}
function pagesText(name,paragraphs){
 const measure=cnv(1200,1600).getContext("2d");measure.font="25px Arial";const lines=[];for(const p of paragraphs){for(const l of wrap(measure,p,1060))lines.push(l);lines.push("");if(lines.length>PAGES*48)throw Error("Documento excede o limite de páginas.");}
 const count=Math.max(1,Math.ceil(lines.length/48));if(count>PAGES)throw Error("Documento excede 1.000 páginas.");
 return {nome:name,total:count,async render(i){const c=cnv(1200,1600),g=c.getContext("2d");g.fillStyle="#596575";g.font="19px Arial";g.fillText(name.slice(0,100),70,48,1060);g.strokeStyle="#d9dfe6";g.beginPath();g.moveTo(70,66);g.lineTo(1130,66);g.stroke();g.fillStyle="#17212e";g.font="25px Arial";lines.slice(i*48,(i+1)*48).forEach((l,j)=>g.fillText(l,70,105+j*29,1060));g.fillStyle="#687386";g.font="18px Arial";g.fillText((i+1)+" / "+count,70,1560);return c;}};
}
function checkZip(buf){
 // Verifica tamanhos do diretório central antes da descompressão; rejeita ZIP64 e entradas criptografadas.
 const v=new DataView(buf);let end=-1;for(let i=v.byteLength-22;i>=Math.max(0,v.byteLength-65557);i--){if(v.getUint32(i,true)===0x06054b50&&i+22+v.getUint16(i+20,true)===v.byteLength){end=i;break;}}
 if(end<0)throw Error("Arquivo Office inválido.");
 const count=v.getUint16(end+10,true),size=v.getUint32(end+12,true),start=v.getUint32(end+16,true);
 if(v.getUint16(end+4,true)||v.getUint16(end+6,true)||count>6000||start+size>end)throw Error("Arquivo Office muito complexo.");
 let at=start,total=0;
 for(let i=0;i<count;i++){if(at+46>end||v.getUint32(at,true)!==0x02014b50)throw Error("Arquivo Office inválido.");const flags=v.getUint16(at+8,true),len=v.getUint32(at+24,true),nameLen=v.getUint16(at+28,true),next=at+46+nameLen+v.getUint16(at+30,true)+v.getUint16(at+32,true);if(next>end)throw Error("Diretório ZIP inválido.");const name=new TextDecoder().decode(new Uint8Array(buf,at+46,nameLen));
 // Mídia audiovisual incorporada não é descomprimida nem executada pela prévia Office.
 const media=/^(?:ppt|word|xl)\/media\/[^/]+\.(?:mp4|m4v|mov|avi|wmv|webm|mp3|wav|m4a|aac|ogg|wma)$/i.test(name);total+=len;if(flags&1||len>(media?MAX:24*MIB)||total>1024*MIB)throw Error("Arquivo Office ultrapassa os limites de segurança.");at=next;}
 if(at!==start+size)throw Error("Diretório ZIP inválido.");
}
// Office-only dependency. PDF/image/text imports never request JSZip.
let officeLoading=null;
function officeLibrary(){
 if(window.JSZip)return Promise.resolve(window.JSZip);
 if(!officeLoading){
  officeLoading=new Promise((resolve,reject)=>{
   const script=document.createElement("script");script.src=VENDOR+"jszip.min.js";script.async=true;
   const finish=ok=>{script.onload=null;script.onerror=null;if(ok&&window.JSZip)resolve(window.JSZip);else{script.remove();reject(Error("Importador Office indisponível. Tente importar novamente."));}};
   script.onload=()=>finish(true);script.onerror=()=>finish(false);document.head.append(script);
  }).catch(e=>{officeLoading=null;throw e;});
 }
 return officeLoading;
}
async function zipOf(buf){checkZip(buf);const lib=await officeLibrary();return lib.loadAsync(buf);}
async function xml(z,p,optional=false){const f=z.file(p);if(!f){if(optional)return null;throw Error("Estrutura Office incompleta: "+p);}const s=await f.async("string");if(s.length>8*1024*1024||/<!DOCTYPE|<!ENTITY/i.test(s))throw Error("XML inválido ou muito grande.");const x=new DOMParser().parseFromString(s,"application/xml");if(x.querySelector("parsererror"))throw Error("XML Office inválido.");return x;}
function resolvePath(base,target){if(!target||/^[a-z]+:|\\/i.test(target))return null;const parts=target.startsWith("/")?[]:base.split("/").slice(0,-1);for(const p of target.split("/")){if(p===".."){if(!parts.length)return null;parts.pop();}else if(p&&p!==".")parts.push(p);}return parts.join("/");}
async function rels(z,p){const parts=p.split("/"),n=parts.pop(),x=await xml(z,parts.join("/")+"/_rels/"+n+".rels",true);return new Map(x?nodes(x,"Relationship").filter(r=>r.getAttribute("TargetMode")!=="External").map(r=>[r.getAttribute("Id"),resolvePath(p,r.getAttribute("Target"))]):[]);}
const rid=x=>x.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id")||x.getAttribute("r:id");
async function image(z,p){if(!p||!/\.(png|jpe?g|webp|gif)$/i.test(p)||!z.file(p))return null;try{const data=await z.file(p).async("uint8array");if(data.length>8*1024*1024)return null;return await createImageBitmap(new Blob([data]));}catch{return null;}}
async function pptx(z,name){
 const main=await xml(z,"ppt/presentation.xml"),links=await rels(z,"ppt/presentation.xml"),allPaths=nodes(main,"sldId").map(x=>links.get(rid(x))).filter(Boolean),size=one(main,"sldSz");
 if(!allPaths.length||allPaths.length>PAGES)throw Error("Apresentação vazia ou acima de 1.000 slides.");
 const paths=[];for(const p of allPaths){const slide=await xml(z,p);if(!xmlTrue(slide.documentElement.getAttribute("show"),true))continue;paths.push(p);}
 if(!paths.length)throw Error("Nenhum slide visível.");
 const sw=num(size,"cx",12192000),sh=num(size,"cy",6858000);if(sw<=0||sh<=0)throw Error("Tamanho inválido.");
 const scale=Math.min(1600/sw,1400/sh),w=Math.max(1,Math.round(sw*scale)),h=Math.max(1,Math.round(sh*scale));
 return {nome:name,total:paths.length,previaOffice:true,async render(i){
  const p=paths[i],x=await xml(z,p),ls=await rels(z,p),c=cnv(w,h),g=c.getContext("2d"),bg=one(x,"bg"),bgc=bg&&one(bg,"srgbClr");if(bgc&&/^[0-9a-f]{6}$/i.test(bgc.getAttribute("val"))){g.fillStyle="#"+bgc.getAttribute("val");g.fillRect(0,0,w,h);}
  const tree=one(x,"spTree");let fallback=35;
  for(const shape of [...(tree?.children||[])]){
   if(!["sp","pic","graphicFrame","cxnSp"].includes(shape.localName))continue;
   const xf=one(shape,"xfrm"),off=xf&&one(xf,"off"),ex=xf&&one(xf,"ext"),X=off?num(off,"x")*scale:36,Y=off?num(off,"y")*scale:fallback,W=ex?num(ex,"cx")*scale:w-72,H=ex?num(ex,"cy")*scale:Math.min(150,h-Y);
   if(![X,Y,W,H].every(Number.isFinite)||W<=0||H<=0)continue;g.save();
   const rotation=num(xf,"rot")/60000*Math.PI/180,flipH=xmlTrue(xf?.getAttribute("flipH")),flipV=xmlTrue(xf?.getAttribute("flipV"));
   if(rotation||flipH||flipV){g.translate(X+W/2,Y+H/2);g.rotate(rotation);g.scale(flipH?-1:1,flipV?-1:1);g.translate(-X-W/2,-Y-H/2);}
   g.beginPath();g.rect(X,Y,W,H);g.clip();
   if(shape.localName==="pic"){const blip=one(shape,"blip"),id=blip?.getAttribute("r:embed"),im=await image(z,ls.get(id));if(im){g.drawImage(im,X,Y,W,H);im.close();}}
   else{
    const sp=one(shape,"spPr"),fill=sp&&one(sp,"solidFill"),color=fill&&one(fill,"srgbClr");const geom=one(sp||shape,"prstGeom")?.getAttribute("prst"),line=one(sp||shape,"ln"),lineColor=one(line||shape,"srgbClr");
    g.beginPath();if(geom==="ellipse")g.ellipse(X+W/2,Y+H/2,W/2,H/2,0,0,Math.PI*2);else if(geom==="roundRect"&&g.roundRect)g.roundRect(X,Y,W,H,Math.min(W,H)*.12);else g.rect(X,Y,W,H);
    if(color&&/^[0-9a-f]{6}$/i.test(color.getAttribute("val"))){g.fillStyle="#"+color.getAttribute("val");g.fill();}
    if(line&&!one(line,"noFill")&&lineColor&&/^[0-9a-f]{6}$/i.test(lineColor.getAttribute("val"))){g.strokeStyle="#"+lineColor.getAttribute("val");g.lineWidth=Math.max(1,Math.min(12,num(line,"w",12700)*scale));g.stroke();}
    let yy=Y+8;
    for(const par of nodes(shape,"p")){
      const runs=nodes(par,"r"),str=text(par);if(!str)continue;const pp=one(par,"pPr"),prop=(runs[0]&&one(runs[0],"rPr"))||one(par,"defRPr"),pt=num(prop,"sz",2400)/100,fs=Math.max(10,Math.min(100,pt*12700*scale));const fc=prop&&one(prop,"srgbClr"),hex=fc?.getAttribute("val");g.fillStyle=/^[0-9a-f]{6}$/i.test(hex||"")?"#"+hex:"#202632";g.font=fontSpec(fs,xmlTrue(prop?.getAttribute("b")),xmlTrue(prop?.getAttribute("i")),one(prop||par,"latin")?.getAttribute("typeface"));
      const al=pp?.getAttribute("algn"),align=al==="ctr"?"center":al==="r"?"right":"left";g.textAlign=align;const tx=align==="center"?X+W/2:align==="right"?X+W-7:X+7;
      for(const line of wrap(g,str,Math.max(20,W-14))){yy+=fs*1.2;if(yy>Y+H)break;g.fillText(line,tx,yy,Math.max(1,W-14));}yy+=4;if(yy>Y+H)break;
    }
   }
   g.restore();if(!off)fallback+=H+8;
  }
  return c;
 }};
}
function xmlTrue(v,fallback=false){return v===null||v===undefined?fallback:["1","true","on"].includes(String(v).toLowerCase());}
function fontSpec(size,bold,italic,family){
 const safe=typeof family==="string"&&/^[\p{L}\p{N} ._-]{1,60}$/u.test(family)?'"'+family+'", Arial':"Arial";
 return (italic?"italic ":"")+(bold?"bold ":"")+Math.max(10,Math.min(100,Number(size)||25))+"px "+safe;
}
function wordRunText(p){
 const runs=nodes(p,"r");return runs.filter(r=>!one(r,"vanish")||!xmlTrue(one(r,"vanish").getAttribute("w:val")??one(r,"vanish").getAttribute("val"),true)).map(r=>[...r.children].map(x=>x.localName==="t"?x.textContent:x.localName==="tab"?"    ":x.localName==="br"?"\n":"").join("")).join("");
}
async function docx(z,name){
 const x=await xml(z,"word/document.xml"),body=one(x,"body"),paragraphs=[],styles=await xml(z,"word/styles.xml",true),byId=new Map((styles?nodes(styles,"style"):[]).map(s=>[s.getAttribute("w:styleId")||s.getAttribute("styleId"),s]));
 const attr=(el,key)=>el?.getAttribute("w:"+key)??el?.getAttribute(key);
 function para(p){
  const pp=one(p,"pPr"),styleId=attr(one(pp||p,"pStyle"),"val"),style=byId.get(styleId),rp=one(p,"rPr"),srp=style&&one(style,"rPr"),size=Number(attr(one(rp||p,"sz"),"val")||attr(srp&&one(srp,"sz"),"val")||22);
  const heading=/heading|t.tulo/i.test(styleId||"");
  return {text:wordRunText(p),size:Math.max(16,Math.min(55,heading?Math.max(34,size*1.12):size*1.12)),bold:heading||xmlTrue(attr(one(rp||p,"b"),"val"),!!one(rp||p,"b")),italic:xmlTrue(attr(one(rp||p,"i"),"val"),!!one(rp||p,"i")),align:attr(one(pp||p,"jc"),"val"),breakBefore:!!one(pp||p,"pageBreakBefore")&&xmlTrue(attr(one(pp||p,"pageBreakBefore"),"val"),true)};
 }
 for(const child of [...(body?.children||[])]){
  if(child.localName==="p")paragraphs.push(para(child));
  else if(child.localName==="tbl")for(const r of nodes(child,"tr"))paragraphs.push({text:nodes(r,"tc").map(c=>nodes(c,"p").map(wordRunText).join(" ")).join("  |  "),size:21,table:true});
 }
 const pages=[[]],g=cnv(1200,1600).getContext("2d");let y=100;
 const next=()=>{if(pages.length>=PAGES)throw Error("Documento excede 1.000 páginas.");pages.push([]);y=100;};
 for(const p of paragraphs){
  if(p.breakBefore&&pages.at(-1).length)next();
  const font=fontSpec(p.size,p.bold,p.italic);g.font=font;
  for(const line of wrap(g,p.text,1060)){
   if(y+p.size*1.35>1510)next();
   y+=p.size*1.35;pages.at(-1).push({...p,line,y,font});
  }
  y+=p.table?8:14;
 }
 return {nome:name,total:pages.length,previaOffice:true,async render(i){
  const c=cnv(1200,1600),g=c.getContext("2d");g.fillStyle="#596575";g.font="19px Arial";g.fillText(name.slice(0,100),70,48,1060);
  for(const p of pages[i]){g.font=p.font;g.fillStyle="#17212e";g.textAlign=p.align==="center"?"center":p.align==="right"?"right":"left";if(p.table){g.fillStyle="#eef3f8";g.fillRect(65,p.y-p.size,1070,p.size*1.3);g.fillStyle="#17212e";}g.fillText(p.line,g.textAlign==="center"?600:g.textAlign==="right"?1130:70,p.y,1060);}
  g.textAlign="left";g.font="18px Arial";g.fillStyle="#687386";g.fillText((i+1)+" / "+pages.length,70,1560);return c;
 }};
}
function colIndex(s){let n=0;for(const c of s)n=n*26+c.charCodeAt(0)-64;return n-1;}
function formatCell(raw,fmt,date1904=false){
 if(raw===""||typeof raw!=="string"||!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?$/i.test(raw))return raw;
 const v=Number(raw);if(!Number.isFinite(v))return raw;
 const local=(dec,group=false)=>new Intl.NumberFormat("pt-BR",{minimumFractionDigits:dec,maximumFractionDigits:dec,useGrouping:group}).format(v);
 if([1,2,3,4].includes(fmt))return local([2,4].includes(fmt)?2:0,[3,4].includes(fmt));
 if([9,10].includes(fmt))return new Intl.NumberFormat("pt-BR",{style:"percent",minimumFractionDigits:fmt===10?2:0,maximumFractionDigits:fmt===10?2:0}).format(v);
 if(fmt===11)return v.toExponential(2);
 if([14,15,16,17,22].includes(fmt)&&v>=0&&v<2958466){
  if(!date1904&&Math.floor(v)===60)return "29/02/1900"+(fmt===22?" 00:00":"");
  const base=Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:31),d=new Date(base+(v-(!date1904&&v>=60?1:0))*86400000);
  return new Intl.DateTimeFormat("pt-BR",{timeZone:"UTC",day:"2-digit",month:"2-digit",year:"numeric",...(fmt===22?{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}:{})}).format(d);
 }
 if([18,19,20,21].includes(fmt)&&v>=0){const seconds=Math.floor((v%1)*86400+1e-7);return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,...([19,21].includes(fmt)?[seconds%60]:[])].map(n=>String(n).padStart(2,"0")).join(":");}
 return raw;
}
function visibleSheet(state){return state!=="hidden"&&state!=="veryHidden";}
function gridDoc(name,tabs){
 const pages=[];for(const tab of tabs){const rows=tab.rows;let maxCol=1;for(const row of rows)maxCol=Math.max(maxCol,row?.length||0);if(maxCol>100||rows.length>2500)throw Error("Planilha muito grande para a prévia; apresente a tela.");for(let start=0;start<Math.max(1,rows.length);start+=17)for(let col=0;col<maxCol;col+=8){pages.push({tab,start,col});if(pages.length>PAGES)throw Error("Planilha excede 1.000 páginas de prévia.");}}
 if(!pages.length)throw Error("Planilha vazia.");
 return {nome:name,total:pages.length,previaOffice:tabs.some(t=>t.office),async render(i){const {tab,start,col}=pages[i],c=cnv(1440,860),g=c.getContext("2d"),cw=166,rh=41;
 g.fillStyle="#233d55";g.fillRect(0,0,1440,56);g.fillStyle="#fff";g.font="bold 23px Arial";g.fillText(tab.name+" · "+name,28,36,1380);
 g.font="19px Arial";g.fillStyle="#425368";g.fillText("Linhas "+(start+1)+"–"+Math.min(start+17,Math.max(1,tab.rows.length))+" · Colunas "+(col+1)+"–"+(col+8),28,88);
 for(let r=0;r<17;r++){const row=tab.rows[start+r]||[];for(let j=0;j<8;j++){const X=56+j*cw,Y=110+r*rh;g.fillStyle=r%2?"#f1f5f8":"#fff";g.fillRect(X,Y,cw,rh);g.strokeStyle="#c9d4df";g.strokeRect(X,Y,cw,rh);g.save();g.beginPath();g.rect(X+3,Y,cw-6,rh);g.clip();g.fillStyle="#233142";g.font="18px Arial";const cell=row[col+j],value=String(cell?.value??cell??"").slice(0,220);if(cell&&typeof cell==="object"){g.font=fontSpec(18,cell.bold,cell.italic);if(cell.color)g.fillStyle=cell.color;if(cell.number){g.textAlign="right";g.fillText(value,X+cw-7,Y+27);}else g.fillText(value,X+7,Y+27);}else g.fillText(value,X+7,Y+27);g.restore();}g.fillStyle="#687386";g.font="16px Arial";g.fillText(String(tab.rowNumbers?.[start+r]??(start+r+1)),9,110+r*rh+27);}
 return c;}};
}
async function xlsx(z,name){
 const x=await xml(z,"xl/workbook.xml"),ls=await rels(z,"xl/workbook.xml"),ss=await xml(z,"xl/sharedStrings.xml",true),strings=ss?nodes(ss,"si").map(text):[],tabs=[],styles=await xml(z,"xl/styles.xml",true);
 const xfs=styles?[...(one(styles,"cellXfs")?.children||[])]:[],fonts=styles?[...(one(styles,"fonts")?.children||[])]:[],date1904=xmlTrue(one(x,"workbookPr")?.getAttribute("date1904"));
 for(const sheet of nodes(x,"sheet")){
  if(!visibleSheet(sheet.getAttribute("state")))continue;
  const p=ls.get(rid(sheet));if(!p)continue;const data=await xml(z,p),rows=[],rowNumbers=[],hidden=new Set();
  for(const col of nodes(data,"col"))if(xmlTrue(col.getAttribute("hidden"))){const min=Math.max(1,num(col,"min",1)),max=Math.min(100,num(col,"max",0));for(let j=min-1;j<max;j++)hidden.add(j);}
  const cols=Array.from({length:100},(_,j)=>j).filter(j=>!hidden.has(j)),indices=new Map(cols.map((j,i)=>[j,i]));
  for(const rr of nodes(data,"row")){
   const idx=num(rr,"r",rows.length+1)-1;if(idx<0||idx>=2500)throw Error("Planilha muito grande.");
   if(xmlTrue(rr.getAttribute("hidden")))continue;
   const row=[];let nextCol=0;
   for(const cell of nodes(rr,"c")){
    const m=(cell.getAttribute("r")||"").match(/^([A-Z]+)\d+$/),j=m?colIndex(m[1]):nextCol;nextCol=j+1;if(j<0||j>=100)throw Error("Planilha com mais de 100 colunas.");if(hidden.has(j))continue;
    const pos=indices.get(j),v=one(cell,"v")?.textContent||"",type=cell.getAttribute("t"),style=xfs[num(cell,"s")],fmt=num(style,"numFmtId"),font=fonts[num(style,"fontId")],color=one(font||cell,"color")?.getAttribute("rgb"),number=(!type||type==="n")&&v!=="";
    const value=type==="s"?(strings[Number(v)]||""):type==="inlineStr"?text(cell):type==="b"?(v==="1"?"TRUE":"FALSE"):number?formatCell(v,fmt,date1904):v||((one(cell,"f")?.textContent)?"[Sem resultado salvo]":"");
    row[pos]={value,number,bold:!!one(font||cell,"b")&&xmlTrue(one(font||cell,"b").getAttribute("val"),true),italic:!!one(font||cell,"i")&&xmlTrue(one(font||cell,"i").getAttribute("val"),true),color:/^[0-9a-f]{8}$/i.test(color||"")?"#"+color.slice(2):null};
   }
   rows.push(row);rowNumbers.push(idx+1);
  }
  tabs.push({name:sheet.getAttribute("name")||"Planilha",rows,rowNumbers,office:true});
 }
 return gridDoc(name,tabs);
}
function parseCsv(s){
 const first=s.split(/\r?\n/,1)[0],sep=(first.match(/;/g)||[]).length>(first.match(/,/g)||[]).length?";":",";let field="",row=[],rows=[],quoted=false;
 for(let i=0;i<s.length;i++){const ch=s[i];if(ch==='"'){if(quoted&&s[i+1]==='"'){field+='"';i++;}else quoted=!quoted;}else if(!quoted&&ch===sep){row.push(field);field="";}else if(!quoted&&(ch==="\n"||ch==="\r")){if(ch==="\r"&&s[i+1]==="\n")i++;row.push(field);rows.push(row);row=[];field="";if(rows.length>2500)throw Error("CSV muito grande.");}else field+=ch;if(field.length>20000)throw Error("Célula muito longa.");}
 if(quoted)throw Error("CSV com aspas incompletas.");if(field||row.length){row.push(field);rows.push(row);}return rows;
}
// Each PDF has one rendering lane. Stale preview work never starts another page.
function pdfRenderer(p,name){
 let closed=false,active=null,tail=Promise.resolve(),destroying=null;
 const check=current=>{if(closed||!current())throw Error("Renderização cancelada.");};
 return {nome:name,total:p.numPages,pdf:true,
  dispose(){if(!destroying){closed=true;active?.cancel();destroying=Promise.resolve().then(()=>p.destroy());}return destroying;},
  render(i,{current=()=>true,previewWidth=0}={}){
   const work=tail.then(async()=>{
    check(current);if(!Number.isInteger(i)||i<0||i>=p.numPages)throw Error("Página inválida.");
    const page=await p.getPage(i+1);let c=null,success=false;
    try{
     check(current);const v=page.getViewport({scale:1});
     const full=Math.min((v.height>v.width?3000:3200)/v.width,(v.height>v.width?4200:2400)/v.height,5);
     const scale=[160,320].includes(previewWidth)?Math.min(full,previewWidth/v.width,previewWidth*1.5/v.height):full;
     const viewport=page.getViewport({scale});c=cnv(Math.ceil(viewport.width),Math.ceil(viewport.height));
     active=page.render({canvasContext:c.getContext("2d"),canvas:c,viewport});await active.promise;check(current);success=true;return c;
    }finally{active=null;if(!success&&c){c.width=0;c.height=0;}page.cleanup();}
   });
   tail=work.catch(()=>{});return work;
  }
 };
}
async function pdf(buf,name){const lib=await import(VENDOR+"pdf.mjs");lib.GlobalWorkerOptions.workerSrc=VENDOR+"pdf.worker.mjs";const task=lib.getDocument({data:new Uint8Array(buf),isEvalSupported:false,cMapUrl:VENDOR+"cmaps/",cMapPacked:true,standardFontDataUrl:VENDOR+"standard_fonts/",wasmUrl:VENDOR+"wasm/",useSystemFonts:true,disableFontFace:false,enableXfa:false,maxImageSize:64000000,canvasMaxAreaInBytes:64*MIB});let p;try{p=await task.promise;}catch(e){await task.destroy().catch(()=>{});throw e;}if(p.numPages>PAGES){await p.destroy();throw Error("PDF excede 1.000 páginas.");}return pdfRenderer(p,name);}

async function carregar(file){if(!file||!file.size||file.size>MAX)throw Error("Escolha um arquivo de até 500 MiB (aprox. 524 MB).");const nome=file.name.slice(0,160),e=ext(file.name);
 if(["png","jpg","jpeg","webp"].includes(e)){const im=await createImageBitmap(file);const scale=Math.min(1440/im.width,1250/im.height,1);return {nome,total:1,dispose:()=>im.close(),async render(){const c=cnv(Math.max(1,Math.round(im.width*scale)),Math.max(1,Math.round(im.height*scale)));c.getContext("2d").drawImage(im,0,0,c.width,c.height);return c;}};}
 if(!["pdf","pptx","docx","xlsx","txt","md","csv"].includes(e))throw Error("Formato não suportado. Exporte para PDF ou apresente a tela.");
 const buf=await file.arrayBuffer();
 if(e==="pdf")return pdf(buf,nome);
 if(["pptx","docx","xlsx"].includes(e)){const z=await zipOf(buf);return e==="pptx"?pptx(z,nome):e==="docx"?docx(z,nome):xlsx(z,nome);}
 if(e==="txt"||e==="md")return pagesText(nome,new TextDecoder().decode(buf).split(/\r?\n/));
 if(e==="csv")return gridDoc(nome,[{name:"CSV",rows:parseCsv(new TextDecoder().decode(buf))}]);
 throw Error("Formato não suportado. Exporte para PDF ou apresente a tela.");
}
function jpegBase64(c,q){return new Promise((resolve,reject)=>{c.toBlob(blob=>{if(!blob){reject(Error("Não foi possível codificar a página."));return;}const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(",")[1]);reader.onerror=()=>reject(Error("Não foi possível ler a página."));reader.readAsDataURL(blob);},"image/jpeg",q);});}
async function jpegCompact(c){for(let i=0;i<9;i++){const q=[.9,.78,.65,.55,.45,.4,.45,.4,.35][i];if(i===6){const next=cnv(Math.round(c.width*.75),Math.round(c.height*.75));next.getContext("2d").drawImage(c,0,0,next.width,next.height);c=next;}const raw=await jpegBase64(c,q);if(raw&&raw.length<=184000&&raw.length+2*(raw.match(/[+/=]/g)?.length||0)<=240000)return raw;}throw Error("Não foi possível salvar a cópia compacta na biblioteca corporativa. A apresentação ao vivo continua disponível.");}
// Apresentação ao vivo: mantém a resolução e tenta primeiro a qualidade máxima.
const LIVE_PAGE_BYTES=4*MIB;
async function jpeg(c){
 for(const q of [1,.98,.95,.92,.88,.84,.78,.7,.6,.5,.4,.3,.2,.1]){
  const raw=await jpegBase64(c,q);
  if(raw&&raw.length<=Math.ceil(LIVE_PAGE_BYTES/3)*4){
   const bytes=raw.length/4*3-(raw.endsWith("==")?2:raw.endsWith("=")?1:0);
   if(bytes<=LIVE_PAGE_BYTES)return raw;
  }
 }
 throw Error("Não foi possível codificar a página dentro de 4 MiB sem reduzir sua resolução.");
}
window.ZenMeetImport={carregar,jpeg,jpegCompact,formatCell,visibleSheet,fontSpec,xmlTrue,pdfRenderer,officeLibrary};
})();