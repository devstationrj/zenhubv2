/* Whiteboard color palette: explicit tool dependency, local DOM only. */
(function(){
"use strict";
function boardHexHue(hex){
 const [r,g,b]=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255),max=Math.max(r,g,b),min=Math.min(r,g,b),d=max-min;
 if(!Number.isFinite(d)||d===0)return null;
 const h=max===r?(g-b)/d:max===g?(b-r)/d+2:(r-g)/d+4;
 return Math.round((h*60+360)%360)%360;
}
function boardHueHex(h){
 const hue=((Number(h)%360)+360)%360,s=.72,l=.48,a=s*Math.min(l,1-l);
 const channel=n=>{const k=(n+hue/30)%12;return Math.round(255*(l-a*Math.max(-1,Math.min(k-3,9-k,1)))).toString(16).padStart(2,"0");};
 return "#"+channel(0)+channel(8)+channel(4);
}
function boardUsesColor(t){return !["select","pan","erase"].includes(t);}
function create(root,getTool){
 const $=s=>root.querySelector(s);
const colorInput=$("[data-color]"),swatches=[...root.querySelectorAll("[data-board-color]")],boardHue=$("[data-board-hue]"),colorTools=$("[data-board-color-tools]");
function syncBoardColor(){const hex=colorInput.value.toLowerCase();for(const b of swatches)b.setAttribute("aria-pressed",String(b.dataset.boardColor.toLowerCase()===hex));const h=boardHexHue(hex);if(h!==null)boardHue.value=String(h);boardHue.setAttribute("aria-valuetext",boardHue.value+" graus, "+hex);}
function applyBoardColor(hex){colorInput.value=hex;syncBoardColor();const prop=$('[data-board-prop="cor"]');if(getTool()==="select"&&prop)prop.value=colorInput.value;}
function syncBoardColorAvailability(){const disabled=!boardUsesColor(getTool());if(colorTools.disabled!==disabled)colorTools.disabled=disabled;}
for(const b of swatches)b.addEventListener("click",()=>applyBoardColor(b.dataset.boardColor));
colorInput.addEventListener("input",()=>applyBoardColor(colorInput.value));colorInput.addEventListener("change",syncBoardColor);
boardHue.addEventListener("input",()=>{const h=boardHue.value;applyBoardColor(boardHueHex(h));boardHue.value=h;boardHue.setAttribute("aria-valuetext",h+" graus, "+colorInput.value);});syncBoardColor();
return Object.freeze({colorInput,syncBoardColor,syncBoardColorAvailability});
}
window.ZenMeetBoardColors=Object.freeze({create,boardHexHue,boardHueHex,boardUsesColor});
})();
