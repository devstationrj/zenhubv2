(function(){
"use strict";
window.ZenMeetAnnotations=function(root,{host,send,status}){
 const $=s=>root.querySelector(s),NS="http://www.w3.org/2000/svg";
 const bar=$("[data-annotation-bar]"),toolbar=$("[data-annotation-tools]"),buttons=[...root.querySelectorAll("[data-anot-tool]")],color=$("[data-anot-color]"),size=$("[data-anot-size]"),txt=$("[data-anot-text]"),permission=$("[data-anot-permission]");
 let tool="pan",page=null,version=-1,items=[],allowed=false,svg=null,layer=null,preview=null,laserLayer=null,img=null,gesture=null,busy=null,laserTimer=0,pending=null,raf=null,mask=null,maskPath=null,maskDot=null,hover=null,erasable=[],maskActive=false;
 const palette=$("[data-presenter-color-tools]"),hue=$("[data-anot-hue]"),eraser=$("[data-anot-radius]"),font=$("[data-anot-font]"),fontSize=$("[data-anot-font-size]"),bold=$("[data-anot-bold]");
 const board=()=>window.ZenWhiteboard,uid=Number(document.querySelector('meta[name="usuario-id"]')?.content),free=t=>t==="pen"||t==="highlight",editable=i=>host||i.autor===uid;
 const families={sans:"sans-serif",arial:"Arial, sans-serif",segoe:"Segoe UI, Arial, sans-serif",verdana:"Verdana, sans-serif",tahoma:"Tahoma, sans-serif",trebuchet:"Trebuchet MS, sans-serif",georgia:"Georgia, serif",times:"Times New Roman, serif",courier:"Courier New, monospace",mono:"monospace"};
 const colors=window.ZenMeetBoardColors,swatches=[...root.querySelectorAll("[data-anot-swatch]")];
 function syncColor(){if(!colors||!hue)return;const h=colors.boardHexHue(color.value);if(h!==null)hue.value=String(h);hue.setAttribute("aria-valuetext",hue.value+" graus, "+color.value);for(const b of swatches)b.setAttribute("aria-pressed",String(b.dataset.anotSwatch===color.value));}
 if(colors){color.addEventListener("input",syncColor);hue?.addEventListener("input",()=>{const h=hue.value;color.value=colors.boardHueHex(h);syncColor();hue.value=h;});for(const b of swatches)b.addEventListener("click",()=>{color.value=b.dataset.anotSwatch;syncColor();});syncColor();}
 eraser?.addEventListener("input",()=>{const out=$("[data-anot-radius-value]");if(out)out.textContent=String(Number(eraser.value)*2);});
 const create=(type,attrs={})=>{const e=(svg?.ownerDocument||root.ownerDocument).createElementNS(NS,type);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
 function select(t){hover=null;if(gesture)cancel();tool=t;if(palette)palette.disabled=["pan","erase","delete","laser"].includes(t);const e=$("[data-anot-eraser-tools]"),f=$("[data-anot-text-tools]");if(e)e.hidden=t!=="erase";if(f)f.hidden=!["text","note","comment"].includes(t);const label=$("[data-studio-tool-label]"),reset=$("[data-studio-tool-reset]");if(label)label.textContent=t==="pan"?"Anotar":(buttons.find(b=>b.dataset.anotTool===t&&!b.classList.contains("studio-quick-pen"))?.getAttribute("aria-label")||"Anotar");if(reset)reset.hidden=t==="pan";for(const b of buttons)b.setAttribute("aria-pressed",String(b.dataset.anotTool===t));txt.hidden=!["text","note","comment"].includes(t);if(svg){svg.dataset.tool=t;svg.style.pointerEvents=allowed&&t!=="pan"?"auto":"none";}if(svg)paint();if(["text","note","comment"].includes(t)&&allowed)txt.focus();}
 buttons.forEach(b=>b.onclick=()=>{
  const t=b.dataset.anotTool;select(t);
  const disclosure=$(".presenter-annotation-disclosure");
  if(disclosure)disclosure.open=false;
 });
 $("[data-studio-tool-reset]")?.addEventListener("click",()=>select("pan"));
 const dim=()=>({w:img?.naturalWidth||1000,h:img?.naturalHeight||1000});
 function draw(item,parent,dims=dim()){
  const {w,h}=dims,pts=item.pontos.map(([x,y])=>[x*w,y*h]),[a,b=a]=pts,sw=item.espessura*w/1000;
  const attrs={fill:"none",stroke:item.cor,"stroke-width":sw,"stroke-linecap":"round","stroke-linejoin":"round"};
  const g=create("g",item.id?{"data-anot-id":item.id}:{});
  let e;
  if(item.tipo==="pen"||item.tipo==="highlight")e=create("polyline",{...attrs,points:pts.map(p=>p.join(",")).join(" "),"stroke-width":item.tipo==="highlight"?Math.max(sw*3,12*w/1000):sw,opacity:item.tipo==="highlight"?.35:1});
  else if(item.tipo==="line"||item.tipo==="arrow"){
   e=create("line",{...attrs,x1:a[0],y1:a[1],x2:b[0],y2:b[1]});
   if(item.tipo==="arrow"){const angle=Math.atan2(b[1]-a[1],b[0]-a[0]),len=Math.min(Math.hypot(b[0]-a[0],b[1]-a[1])*.5,Math.max(sw*4,14*w/1000));g.append(create("polyline",{...attrs,points:[[b[0]-len*Math.cos(angle-.48),b[1]-len*Math.sin(angle-.48)],b,[b[0]-len*Math.cos(angle+.48),b[1]-len*Math.sin(angle+.48)]].map(p=>p.join(",")).join(" ")}));}
  }else if(item.tipo==="rect")e=create("rect",{...attrs,x:Math.min(a[0],b[0]),y:Math.min(a[1],b[1]),width:Math.abs(b[0]-a[0]),height:Math.abs(b[1]-a[1])});
  else if(item.tipo==="ellipse")e=create("ellipse",{...attrs,cx:(a[0]+b[0])/2,cy:(a[1]+b[1])/2,rx:Math.abs(a[0]-b[0])/2,ry:Math.abs(a[1]-b[1])/2});
  else if(["text","note","comment"].includes(item.tipo)){
   const family=Object.hasOwn(families,item.familiaFonte)?families[item.familiaFonte]:families.arial,weight=item.negrito===false?"400":"600",card=item.tipo!=="text";
   const measure=root.ownerDocument.createElement("canvas").getContext("2d");
   const pad=card?6*w/1000:0,limit=Math.max(1,w*(card?.4:.92)-2*pad);
   let fs=(item.fonte||22)*w/1000,lines=[];
   function wrap(){measure.font=weight+" "+fs+"px "+family;const result=[];let line="";
    for(const word of String(item.texto||"").split(/\s+/)){const next=line?line+" "+word:word;if(measure.measureText(next).width<=limit){line=next;continue;}if(line){result.push(line);line="";}for(const ch of word){if(line&&measure.measureText(line+ch).width>limit){result.push(line);line="";}line+=ch;}}
    if(line)result.push(line);return result;
   }
   lines=wrap();while(lines.length*fs*1.25+2*pad>h&&fs>6*w/1000){fs=Math.max(6*w/1000,fs-1*w/1000);lines=wrap();}
   const lh=fs*1.25,height=Math.min(h,lines.length*lh+2*pad),width=Math.min(w,Math.max(fs,...lines.map(t=>measure.measureText(t).width))+2*pad),x=Math.min(a[0],Math.max(0,w-width)),y=Math.min(a[1],Math.max(0,h-height));
   if(card)g.append(create("rect",{x,y,width,height,rx:4*w/1000,fill:item.tipo==="note"?"#fff0a3":"#e6f1ff",stroke:item.cor,"stroke-width":2*w/1000}));
   e=create("text",{x:x+pad,y:y+pad,fill:item.cor,"font-family":family,"font-size":fs,"font-weight":weight,"dominant-baseline":"hanging"});for(let i=0;i<lines.length&&i*lh<height-2*pad;i++){const span=create("tspan",{x:x+pad,y:y+pad+i*lh});span.textContent=lines[i];e.append(span);}
  }if(item.autorNome){const title=create("title");title.textContent=item.autorNome;g.append(title);}
  if(e)g.append(e);parent.append(g);
 }
 function render(){if(!svg||!img?.naturalWidth)return;const {w,h}=dim();svg.setAttribute("viewBox","0 0 "+w+" "+h);mask.setAttribute("width",w);mask.setAttribute("height",h);mask.firstChild.setAttribute("width",w);mask.firstChild.setAttribute("height",h);layer.replaceChildren();erasable=[];maskActive=false;for(const i of items){draw(i,layer);if(free(i.tipo)&&editable(i))erasable.push(layer.lastChild);}paint();}
 function paint(){
  if(!svg||!img?.naturalWidth)return;const g=gesture||pending,{w,h}=dim();preview.replaceChildren();
  const active=!!g&&g.pagina===page&&g.tipo==="erase"&&g.versao===version;if(active!==maskActive){for(const el of erasable){if(active)el.setAttribute("mask","url(#presenter-erase-mask)");else el.removeAttribute("mask");}maskActive=active;}
  maskPath.setAttribute("d","");maskDot.setAttribute("r","0");
  if(!g||g.pagina!==page){if(tool==="erase"&&hover){const radius=Number(eraser?.value||10)*w/1000;preview.append(create("circle",{cx:hover[0]*w,cy:hover[1]*h,r:radius,fill:"none",stroke:"#344054","stroke-width":1.5*w/1000}));}return;}
  if(g.tipo==="erase"){
   if(g.versao!==version)return;
   const radius=g.raio*w/1000,p=g.pontos;maskPath.setAttribute("stroke-width",2*radius);maskPath.setAttribute("d",p.map(([x,y],i)=>(i?"L":"M")+x*w+" "+y*h).join(" "));maskDot.setAttribute("cx",p[0][0]*w);maskDot.setAttribute("cy",p[0][1]*h);maskDot.setAttribute("r",radius);
   if(gesture){const last=p.at(-1);preview.append(create("circle",{cx:last[0]*w,cy:last[1]*h,r:radius,fill:"none",stroke:"#344054","stroke-width":1.5*w/1000}));}
  }else if(gesture||g.versao===version)draw(g,preview);
 }
 function schedule(){if(raf!==null)return;raf=requestAnimationFrame(()=>{raf=null;paint();});}
 function pos(e){const r=svg.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width))),Math.max(0,Math.min(1,(e.clientY-r.top)/Math.max(1,r.height)))];}
 function showLaser(p){clearTimeout(laserTimer);if(!laserLayer)return;laserLayer.replaceChildren();if(p&&img?.naturalWidth){const {w,h}=dim();laserLayer.append(create("circle",{cx:p[0]*w,cy:p[1]*h,r:8*w/1000,fill:"#ff3232",stroke:"#fff","stroke-width":2*w/1000}));laserTimer=setTimeout(()=>laserLayer?.replaceChildren(),1800);}}
 async function action(a,d={}){if(!page||busy)return false;const token={},pg=page;busy=token;try{return await send(a,{...d,pagina:pg});}catch(e){if(busy===token&&page===pg)status(e.message||"Falha ao sincronizar anotação.");return false;}finally{if(busy===token)busy=null;}}
 function cancel(){gesture=null;hover=null;if(raf!==null){cancelAnimationFrame(raf);raf=null;}if(svg)paint();}
 function attach(paper,image){
  cancel();svg=null;erasable=[];maskActive=false;img=image;svg=create("svg",{class:"meet-doc-overlay","aria-label":"Camada de anotações",preserveAspectRatio:"none"});layer=create("g");preview=create("g",{"pointer-events":"none"});laserLayer=create("g",{"pointer-events":"none"});const defs=create("defs");mask=create("mask",{id:"presenter-erase-mask",maskUnits:"userSpaceOnUse",maskContentUnits:"userSpaceOnUse",x:0,y:0});mask.append(create("rect",{x:0,y:0,fill:"white"}));maskPath=create("path",{fill:"none",stroke:"black","stroke-linecap":"round","stroke-linejoin":"round"});maskDot=create("circle",{fill:"black",r:0});mask.append(maskPath,maskDot);defs.append(mask);svg.append(defs,layer,preview,laserLayer);paper.append(svg);const attached=svg;select(tool);
  img.addEventListener("load",()=>{if(img===image)render();});render();
  svg.addEventListener("pointerdown",e=>{
   if(svg!==attached||!allowed||busy||tool==="pan"||e.button!==0||!page||!img.naturalWidth)return;
   e.preventDefault();const p=pos(e);
   if(tool==="delete"){const hit=e.target.closest?.("[data-anot-id]");if(hit)action("anot_apagar",{id:hit.getAttribute("data-anot-id")});return;}
   if(tool==="laser"){showLaser(p);action("anot_laser",{ponto:p});return;}
   if(["text","note","comment"].includes(tool)){const texto=txt.value.trim();if(!texto){status("Digite o texto da anotação antes de clicar no documento.");txt.focus();return;}action("anot_adicionar",{tipo:tool,cor:color.value,espessura:Number(size.value),pontos:[p],texto,familiaFonte:font?.value||"arial",fonte:Number(fontSize?.value||22),negrito:bold?.checked??true});return;}
   const frame=board().penCapture(svg.getBoundingClientRect());if(!frame)return;gesture={pointer:e.pointerId,pagina:page,tipo:tool,cor:color.value,espessura:Number(size.value),pontos:free(tool)||tool==="erase"?[p]:[p,p],frame,versao:version,raio:Number(eraser?.value||10),altura:1000*img.naturalHeight/img.naturalWidth};paint();
   try{svg.setPointerCapture(e.pointerId);}catch{}
  });
  function sample(e){
   const g=gesture;if(!g||g.interrupted)return;
   if(!g.frame.matches(svg.getBoundingClientRect())){g.interrupted=true;status("A área da página mudou. Solte a ferramenta para continuar.");return;}
   for(const s of board().pointerSamples(e)){const p=g.frame.point(s.clientX,s.clientY);if(!p)continue;
    if(free(g.tipo)||g.tipo==="erase"){board().appendStrokePoint(g.pontos,p);if(g.pontos.length>=board().MAX_STROKE_POINTS&&!g.limit){g.limit=true;status("Limite de 20.000 pontos. Continue em outro gesto.");}}
    else g.pontos[1]=p;
   }
  }
  svg.addEventListener("pointermove",e=>{if(svg!==attached)return;if(!gesture){if(allowed&&tool==="erase"){hover=pos(e);schedule();}return;}if(gesture.pointer!==e.pointerId)return;sample(e);schedule();});
  svg.addEventListener("pointerleave",()=>{if(svg===attached&&!gesture){hover=null;schedule();}});
  svg.addEventListener("pointerup",async e=>{
   if(svg!==attached||!gesture||gesture.pointer!==e.pointerId)return;sample(e);const g=gesture;gesture=null;if(raf!==null){cancelAnimationFrame(raf);raf=null;}
   if(g.pagina!==page||!allowed||g.tipo==="erase"&&g.versao!==version){paint();return;}
   if(free(g.tipo)&&g.pontos.length===1)g.pontos.push([...g.pontos[0]]);
   pending=g;paint();try{if(g.tipo==="erase")await action("anot_borracha",{caminho:g.pontos,raio:g.raio,altura:g.altura,versao:g.versao});else await action("anot_adicionar",{tipo:g.tipo,cor:g.cor,espessura:g.espessura,pontos:g.pontos});}finally{if(pending===g){pending=null;paint();}}
  });
  svg.addEventListener("pointercancel",()=>{if(svg===attached)cancel();});svg.addEventListener("lostpointercapture",()=>{if(svg===attached)cancel();});
 }
 function update(a){
  if(!a){page=null;items=[];version=-1;allowed=false;pending=null;busy=null;bar.hidden=true;const history=$("[data-presenter-history]");if(history)history.hidden=true;const disclosure=$(".presenter-annotation-disclosure");if(disclosure)disclosure.open=false;cancel();clearTimeout(laserTimer);svg=null;img=null;select("pan");return;}
  const s=a.anotacoes;if(!s){bar.hidden=true;toolbar.hidden=true;const history=$("[data-presenter-history]");if(history)history.hidden=true;allowed=false;pending=null;cancel();return;}
  if(page!==a.id){page=a.id;items=[];version=-1;pending=null;busy=null;cancel();}
  if(s.versao<version)return;
  const changed=version!==s.versao;
  if(s.itens)items=s.itens;
  version=s.versao;allowed=host||(root.dataset.external!=="1"&&(s.liberado||s.autorizados?.includes(Number(document.querySelector('meta[name="usuario-id"]')?.content))));bar.hidden=!allowed;toolbar.hidden=!allowed;const history=$("[data-presenter-history]");if(history)history.hidden=!allowed;
  if(permission)permission.checked=s.liberado;
  const ro=$("[data-anot-readonly]");if(ro)ro.hidden=allowed;
  if(!allowed){pending=null;cancel();const disclosure=$(".presenter-annotation-disclosure");if(disclosure)disclosure.open=false;if(tool!=="pan")select("pan");}
  if(svg){svg.dataset.tool=tool;svg.style.pointerEvents=allowed&&tool!=="pan"?"auto":"none";}
  if(changed)render();
  if(s.itens){const undo=$('[data-anot-command="anot_undo"]'),redo=$('[data-anot-command="anot_redo"]');if(undo)undo.disabled=!s.undo;if(redo)redo.disabled=!s.redo;}
  if(s.laser)showLaser(s.laser.ponto);else laserLayer?.replaceChildren();
 }
 permission?.addEventListener("change",async()=>{const wanted=permission.checked;if(!await action("anot_permissao",{valor:wanted}))permission.checked=!wanted;});
 for(const b of root.querySelectorAll("[data-anot-command]"))b.onclick=()=>{if(b.dataset.anotCommand==="anot_limpar"&&!confirm("Limpar as marcações desta página?"))return;action(b.dataset.anotCommand);};
 async function compor(canvas,itens){
  if(!host)throw Error("Exportação indisponível.");
  const doc=root.ownerDocument,w=canvas.width,h=canvas.height,overlay=doc.createElementNS(NS,"svg");
  overlay.setAttribute("xmlns",NS);overlay.setAttribute("width",w);overlay.setAttribute("height",h);overlay.setAttribute("viewBox","0 0 "+w+" "+h);
  for(const item of itens||[])draw(item,overlay,{w,h});
  const mark=new Image();mark.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(overlay));await mark.decode();canvas.getContext("2d").drawImage(mark,0,0,w,h);
  return canvas;
 }
 async function exportar(){
  if(!host||!img?.naturalWidth||!layer)throw Error("Nenhuma página disponível para exportação.");
  const image=img,pg=page,{w,h}=dim(),doc=root.ownerDocument,c=doc.createElement("canvas");c.width=w;c.height=h;const ctx=c.getContext("2d");ctx.drawImage(image,0,0,w,h);
  const overlay=doc.createElementNS(NS,"svg");overlay.setAttribute("xmlns",NS);overlay.setAttribute("width",w);overlay.setAttribute("height",h);overlay.setAttribute("viewBox","0 0 "+w+" "+h);for(const item of items)draw(item,overlay,{w,h});
  const mark=new Image();mark.src="data:image/svg+xml;charset=utf-8,"+encodeURIComponent(new XMLSerializer().serializeToString(overlay));await mark.decode();ctx.drawImage(mark,0,0,w,h);
  if(page!==pg)throw Error("A página mudou durante a exportação.");
  const blob=await new Promise(resolve=>c.toBlob(resolve,"image/png"));if(!blob)throw Error("Falha ao exportar.");
  const url=URL.createObjectURL(blob),a=doc.createElement("a");a.href=url;a.download="zen-presenter-pagina.png";a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
 }
 return {attach,update,compor,exportar,version:()=>version};
};
})();
/* Geometry of the object-fit:contain content, without the letterbox. */
(function(root){
 function fit(w,h,vw,vh){
  if(![w,h,vw,vh].every(n=>Number.isFinite(n)&&n>0))return null;
  const scale=Math.min(w/vw,h/vh),width=vw*scale,height=vh*scale;
  return {left:(w-width)/2,top:(h-height)/2,width,height};
 }
 function point(rect,x,y){
  if(!rect||rect.width<=0||rect.height<=0)return null;
  return [Math.max(0,Math.min(1,(x-rect.left)/rect.width)),Math.max(0,Math.min(1,(y-rect.top)/rect.height))];
 }
 root.ZenScreenAnnotation={fit,point};
})(typeof window!=="undefined"?window:globalThis);
