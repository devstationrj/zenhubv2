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
 const $=s=>root.querySelector(s);let docMode="auto",docZoom=1;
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
function adjustDoc(mode,zoom){const v=$("[data-slide]");docMode=mode;docZoom=Math.max(.5,Math.min(3,zoom));fitDocument();if(mode==="auto"){v.scrollTop=0;v.scrollLeft=0;}}
for(const b of root.querySelectorAll("[data-doc-mode]"))b.onclick=()=>adjustDoc(b.dataset.docMode,1);
for(const b of root.querySelectorAll("[data-doc-zoom]"))b.onclick=()=>adjustDoc(docMode,Math.round((docZoom+Number(b.dataset.docZoom)*.25)*100)/100);
$("[data-doc-reset]").onclick=()=>adjustDoc("auto",1);
if(Observer)new Observer(scheduleFit).observe($("[data-slide]"));


 function cancelFit(){if(fitFrame!==null){caf(fitFrame);fitFrame=null;}}
 function reset(){cancelFit();docMode="auto";docZoom=1;}
 return Object.freeze({scheduleFit,fitDocument,adjustDoc,cancelFit,reset});
}
window.ZenMeetPresenterViewport=Object.freeze({create,geometry});
})();
