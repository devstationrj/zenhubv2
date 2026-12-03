(function(){
"use strict";
window.ZenMeetAnnotations=function(root,{host,send,status}){
 const $=s=>root.querySelector(s),NS="http://www.w3.org/2000/svg";
 const bar=$("[data-annotation-bar]"),toolbar=$("[data-annotation-tools]"),buttons=[...root.querySelectorAll("[data-anot-tool]")],color=$("[data-anot-color]"),size=$("[data-anot-size]"),txt=$("[data-anot-text]"),permission=$("[data-anot-permission]");
 let tool="pan",page=null,version=-1,items=[],allowed=false,svg=null,layer=null,preview=null,laserLayer=null,img=null,gesture=null,busy=false,laserTimer=0;
 const create=(type,attrs={})=>{const e=(svg?.ownerDocument||root.ownerDocument).createElementNS(NS,type);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));return e;};
 function select(t){tool=t;const label=$("[data-studio-tool-label]"),reset=$("[data-studio-tool-reset]");if(label)label.textContent=t==="pan"?"Anotar":(buttons.find(b=>b.dataset.anotTool===t&&!b.classList.contains("studio-quick-pen"))?.getAttribute("aria-label")||"Anotar");if(reset)reset.hidden=t==="pan";for(const b of buttons)b.setAttribute("aria-pressed",String(b.dataset.anotTool===t));txt.hidden=!["text","note","comment"].includes(t);if(svg){svg.dataset.tool=t;svg.style.pointerEvents=allowed&&t!=="pan"?"auto":"none";}if(["text","note","comment"].includes(t)&&allowed)txt.focus();}
 buttons.forEach(b=>b.onclick=()=>{
  const t=b.dataset.anotTool;select(t);
  const disclosure=$(".presenter-annotation-disclosure");
  if(disclosure&&!["text","note","comment"].includes(t))disclosure.open=false;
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
  else if(["text","note","comment"].includes(item.tipo)){if(item.tipo!=="text")g.append(create("rect",{x:a[0],y:a[1],width:Math.min(w-a[0],Math.max(100,Math.min(360,item.texto.length*9)*w/1000)),height:32*w/1000,rx:4*w/1000,fill:item.tipo==="note"?"#fff0a3":"#e6f1ff",stroke:item.cor,"stroke-width":2*w/1000}));e=create("text",{x:a[0],y:a[1],fill:item.cor,"font-family":"Arial,sans-serif","font-size":Math.max(16,22*w/1000),"font-weight":"600","dominant-baseline":"hanging"});e.textContent=item.texto;}if(item.autorNome){const title=create("title");title.textContent=item.autorNome;g.append(title);}
  if(e)g.append(e);parent.append(g);
 }
 function render(){if(!svg||!img?.naturalWidth)return;const {w,h}=dim();svg.setAttribute("viewBox","0 0 "+w+" "+h);layer.replaceChildren();for(const i of items)draw(i,layer);}
 function pos(e){const r=svg.getBoundingClientRect();return [Math.max(0,Math.min(1,(e.clientX-r.left)/Math.max(1,r.width))),Math.max(0,Math.min(1,(e.clientY-r.top)/Math.max(1,r.height)))];}
 function showLaser(p){clearTimeout(laserTimer);if(!laserLayer)return;laserLayer.replaceChildren();if(p&&img?.naturalWidth){const {w,h}=dim();laserLayer.append(create("circle",{cx:p[0]*w,cy:p[1]*h,r:8*w/1000,fill:"#ff3232",stroke:"#fff","stroke-width":2*w/1000}));laserTimer=setTimeout(()=>laserLayer?.replaceChildren(),1800);}}
 async function action(a,d={}){if(!page||busy)return false;busy=true;try{return await send(a,{...d,pagina:page});}catch(e){status(e.message||"Falha ao sincronizar anotação.");return false;}finally{busy=false;}}
 function cancel(){gesture=null;preview?.replaceChildren();}
 function attach(paper,image){
  cancel();svg=null;img=image;svg=create("svg",{class:"meet-doc-overlay","aria-label":"Camada de anotações",preserveAspectRatio:"none"});layer=create("g");preview=create("g",{"pointer-events":"none"});laserLayer=create("g",{"pointer-events":"none"});svg.append(layer,preview,laserLayer);paper.append(svg);select(tool);
  img.addEventListener("load",()=>{if(img===image)render();});render();
  svg.addEventListener("pointerdown",e=>{
   if(!allowed||busy||tool==="pan"||e.button!==0||!page||!img.naturalWidth)return;
   e.preventDefault();const p=pos(e);
   if(tool==="erase"){const hit=e.target.closest?.("[data-anot-id]");if(hit)action("anot_apagar",{id:hit.getAttribute("data-anot-id")});return;}
   if(tool==="laser"){showLaser(p);action("anot_laser",{ponto:p});return;}
   if(["text","note","comment"].includes(tool)){const texto=txt.value.trim();if(!texto){status("Digite o texto da anotação antes de clicar no documento.");txt.focus();return;}action("anot_adicionar",{tipo:tool,cor:color.value,espessura:Number(size.value),pontos:[p],texto});return;}
   gesture={pointer:e.pointerId,pagina:page,tipo:tool,cor:color.value,espessura:Number(size.value),pontos:[p,p]};
   try{svg.setPointerCapture(e.pointerId);}catch{}
  });
  svg.addEventListener("pointermove",e=>{
   if(!gesture||gesture.pointer!==e.pointerId)return;
   const p=pos(e),pts=gesture.pontos,free=gesture.tipo==="pen"||gesture.tipo==="highlight";
   if(free){const last=pts.at(-1);if(Math.hypot(last[0]-p[0],last[1]-p[1])>.0015){if(pts.length>=99)gesture.pontos=pts.filter((_,i)=>i%2===0);gesture.pontos.push(p);}}else pts[1]=p;
   preview.replaceChildren();draw(gesture,preview);
  });
  svg.addEventListener("pointerup",e=>{
   if(!gesture||gesture.pointer!==e.pointerId)return;
   const g=gesture,p=pos(e);if(g.tipo==="pen"||g.tipo==="highlight"){if(g.pontos.length<100)g.pontos.push(p);else g.pontos[g.pontos.length-1]=p;}else g.pontos[1]=p;
   cancel();if(g.pagina===page)action("anot_adicionar",g);
  });
  svg.addEventListener("pointercancel",cancel);svg.addEventListener("lostpointercapture",cancel);
 }
 function update(a){
  if(!a){page=null;items=[];version=-1;allowed=false;bar.hidden=true;const disclosure=$(".presenter-annotation-disclosure");if(disclosure)disclosure.open=false;cancel();clearTimeout(laserTimer);svg=null;img=null;select("pan");return;}
  const s=a.anotacoes;if(!s){bar.hidden=true;allowed=false;cancel();return;}
  if(page!==a.id){page=a.id;items=[];version=-1;cancel();}
  if(s.versao<version)return;
  const changed=version!==s.versao;
  if(s.itens)items=s.itens;
  version=s.versao;allowed=host||(root.dataset.external!=="1"&&(s.liberado||s.autorizados?.includes(Number(document.querySelector('meta[name="usuario-id"]')?.content))));bar.hidden=!allowed;toolbar.hidden=!allowed;
  if(permission)permission.checked=s.liberado;
  const ro=$("[data-anot-readonly]");if(ro)ro.hidden=allowed;
  if(!allowed){cancel();const disclosure=$(".presenter-annotation-disclosure");if(disclosure)disclosure.open=false;if(tool!=="pan")select("pan");}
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
  const overlay=doc.createElementNS(NS,"svg");overlay.setAttribute("xmlns",NS);overlay.setAttribute("width",w);overlay.setAttribute("height",h);overlay.setAttribute("viewBox","0 0 "+w+" "+h);overlay.append(layer.cloneNode(true));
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
