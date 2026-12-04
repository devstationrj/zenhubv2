/* Presenter document sizing, zoom, and frame scheduling. */
(function(){
"use strict";
function geometry(W,H,ratio,docMode="auto",docZoom=1){
 if(![W,H,ratio,docZoom].every(Number.isFinite)||W<=0||H<=0||ratio<=0||docZoom<=0)return null;
 const mode=docMode==="auto"?(ratio<1?"width":"page"):docMode;
 const base=mode==="width"?(docMode==="auto"&&ratio<1?Math.min(W,920):W):Math.min(W,H*ratio);
 const width=Math.max(1,Math.round(base*docZoom)),height=Math.max(1,Math.round(width/ratio));
 return {mode,width,height,mi:width>W?"0px":"auto",mb:width/ratio<H?"auto":"0px"};
}
function create({root,raf=requestAnimationFrame,caf=cancelAnimationFrame,Observer=typeof ResizeObserver==="undefined"?null:ResizeObserver}){
 const $=s=>root.querySelector(s),viewport=$("[data-slide]");let docMode="auto",docZoom=1,drag=null;
 // Same hand-tool behavior as Whiteboard; only the document viewport scrolls.
 // Native touch scrolling remains available, including to read-only participants.
 function stopPan(e){if(!drag||(e&&e.pointerId!==drag.id))return;const id=drag.id;drag=null;viewport.removeAttribute("data-doc-panning");if(viewport.hasPointerCapture?.(id))viewport.releasePointerCapture(id);}
 viewport.addEventListener("pointerdown",e=>{
  const paper=e.target.closest?.(".meet-doc-paper"),overlay=paper?.querySelector(".meet-doc-overlay");
  if(!paper||e.pointerType==="touch"||e.button!==0||drag||!overlay||overlay.dataset.tool!=="pan"||viewport.scrollWidth<=viewport.clientWidth&&viewport.scrollHeight<=viewport.clientHeight)return;
  e.preventDefault();drag={id:e.pointerId,paper,x:e.clientX,y:e.clientY,left:viewport.scrollLeft,top:viewport.scrollTop};
  viewport.setAttribute("data-doc-panning","");try{viewport.setPointerCapture(e.pointerId);}catch{stopPan();}
 });
 viewport.addEventListener("pointermove",e=>{
  if(!drag||e.pointerId!==drag.id)return;
  if(!drag.paper.isConnected||drag.paper.querySelector(".meet-doc-overlay")?.dataset.tool!=="pan"){stopPan(e);return;}
  viewport.scrollLeft=drag.left+drag.x-e.clientX;viewport.scrollTop=drag.top+drag.y-e.clientY;
 });
 for(const event of ["pointerup","pointercancel","lostpointercapture"])viewport.addEventListener(event,stopPan);
let fitFrame=null;
function scheduleFit(){if(fitFrame!==null)return;fitFrame=raf(()=>{fitFrame=null;fitDocument();});}
function fitDocument(){
 const viewport=$("[data-slide]"),img=viewport.querySelector("img"),paper=viewport.querySelector(".meet-doc-paper");
 if(!img?.naturalWidth||!paper||!viewport.clientWidth||!viewport.clientHeight)return;
 const css=viewport.ownerDocument.defaultView.getComputedStyle(viewport);const W=Math.max(1,viewport.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-2),H=Math.max(1,viewport.clientHeight-parseFloat(css.paddingTop)-parseFloat(css.paddingBottom)-2);
 const g=geometry(W,H,img.naturalWidth/img.naturalHeight,docMode,docZoom);if(!g)return;const {mode,width,height,mi,mb}=g;if(paper.style.width!==width+"px")paper.style.width=width+"px";if(paper.style.height!==height+"px")paper.style.height=height+"px";if(paper.style.marginInline!==mi)paper.style.marginInline=mi;if(paper.style.marginBlock!==mb)paper.style.marginBlock=mb;
 $("[data-doc-zoom-value]").textContent=Math.round(docZoom*100)+"%";
 for(const b of root.querySelectorAll("[data-doc-mode]"))b.setAttribute("aria-pressed",String(b.dataset.docMode===mode));
 for(const b of root.querySelectorAll("[data-doc-zoom]"))b.disabled=Number(b.dataset.docZoom)<0?docZoom<=.5:docZoom>=3;
}
function adjustDoc(mode,zoom,{resetPosition=false}={}){
 stopPan();const paper=viewport.querySelector(".meet-doc-paper"),before=paper?.getBoundingClientRect(),area=viewport.getBoundingClientRect();
 const center={x:area.left+viewport.clientLeft+viewport.clientWidth/2,y:area.top+viewport.clientTop+viewport.clientHeight/2};
 const clamp=n=>Math.max(0,Math.min(1,n));
 const anchor=before?.width&&before.height?{x:clamp((center.x-before.left)/before.width),y:clamp((center.y-before.top)/before.height)}:null;
 docMode=mode;docZoom=Math.max(.5,Math.min(3,zoom));fitDocument();
 if(resetPosition){viewport.scrollTop=0;viewport.scrollLeft=0;return;}
 const after=paper?.getBoundingClientRect();
 if(anchor&&after?.width&&after.height){
  viewport.scrollLeft+=after.left+anchor.x*after.width-center.x;
  viewport.scrollTop+=after.top+anchor.y*after.height-center.y;
 }
}
for(const b of root.querySelectorAll("[data-doc-mode]"))b.onclick=()=>adjustDoc(b.dataset.docMode,1);
for(const b of root.querySelectorAll("[data-doc-zoom]"))b.onclick=()=>adjustDoc(docMode,Math.round((docZoom+Number(b.dataset.docZoom)*.25)*100)/100);
$("[data-doc-reset]").onclick=()=>adjustDoc("auto",1,{resetPosition:true});
if(Observer)new Observer(scheduleFit).observe($("[data-slide]"));


 function cancelFit(){if(fitFrame!==null){caf(fitFrame);fitFrame=null;}}
 function reset(){stopPan();cancelFit();docMode="auto";docZoom=1;}
 return Object.freeze({scheduleFit,fitDocument,adjustDoc,cancelFit,reset});
}
window.ZenMeetPresenterViewport=Object.freeze({create,geometry});
})();
