/* Coordinate space is normalized; the bitmap and CSS content box always share the same aspect ratio. */
(function(root){
 "use strict";
 const WIDTH=1000,HEIGHT=550,clamp=v=>Math.max(0,Math.min(1,v));
 function fit(w,h){
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0)return null;
  const scale=Math.min(w/WIDTH,h/HEIGHT);return {width:WIDTH*scale,height:HEIGHT*scale};
 }
 function point(rect,x,y){
  if(!rect||rect.width<=0||rect.height<=0||!Number.isFinite(x)||!Number.isFinite(y))return null;
  return [clamp((x-rect.left)/rect.width),clamp((y-rect.top)/rect.height)];
 }
 root.ZenWhiteboard={WIDTH,HEIGHT,fit,point};
})(typeof window!=="undefined"?window:globalThis);
