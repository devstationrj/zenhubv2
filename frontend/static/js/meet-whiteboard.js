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
 function bounds(a,b){
  let w=Math.max(.08,Math.abs(b[0]-a[0])),h=Math.max(.07,Math.abs(b[1]-a[1]));
  return {x:Math.min(Math.min(a[0],b[0]),1-w),y:Math.min(Math.min(a[1],b[1]),1-h),w,h};
 }
 const isNode=o=>["processo","decisao","inicio","dados","texto"].includes(o.tipo);
 function hit(items,p){return [...items].reverse().find(o=>isNode(o)&&p[0]>=o.x&&p[0]<=o.x+o.w&&p[1]>=o.y&&p[1]<=o.y+o.h)||null;}
 function anchor(o,target){
  const cx=o.x+o.w/2,cy=o.y+o.h/2,dx=target.x+target.w/2-cx,dy=target.y+target.h/2-cy;
  const scale=o.tipo==="decisao"?1/(Math.abs(dx)/(o.w/2)+Math.abs(dy)/(o.h/2)||1):Math.min(dx?o.w/2/Math.abs(dx):Infinity,dy?o.h/2/Math.abs(dy):Infinity);
  return Number.isFinite(scale)?[(cx+dx*scale)*WIDTH,(cy+dy*scale)*HEIGHT]:[cx*WIDTH,cy*HEIGHT];
 }
 function font(o){return (o.negrito?"700":"500")+" "+(o.fonte||15)+"px sans-serif";}
 function linesFor(ctx,txt,max){
  const lines=[];for(const paragraph of String(txt||"").split("\n")){let line="";
   for(const word of paragraph.split(/\s+/).filter(Boolean)){const candidate=line?line+" "+word:word;
    if(ctx.measureText(candidate).width<=max){line=candidate;continue;}
    if(line){lines.push(line);line="";}
    for(const ch of word){if(line&&ctx.measureText(line+ch).width>max){lines.push(line);line=ch;}else line+=ch;}
   }
   lines.push(line);
  }return lines;
 }
 function fitText(ctx,o){
  if(!isNode(o)||o.auto===false)return o;
  ctx.save();ctx.font=font(o);const size=o.fonte||15,fx=o.tipo==="decisao"?.5:.82,fy=o.tipo==="decisao"?.5:.78;
  const required=Math.max(80,Math.min(760,(ctx.measureText(o.texto||"").width+24)/fx)),w=Math.min(1,Math.max(o.w,required/WIDTH)),lines=linesFor(ctx,o.texto,w*WIDTH*fx);
  const h=Math.min(1,Math.max(o.h,(lines.length*size*1.25+16)/fy/HEIGHT));ctx.restore();
  return {...o,w,h,x:Math.max(0,Math.min(o.x,1-w)),y:Math.max(0,Math.min(o.y,1-h))};
 }
 function draw(ctx,items,selected){
  for(const o of items.filter(o=>o.tipo==="conector")){
   const a=items.find(n=>n.id===o.de),b=items.find(n=>n.id===o.para);if(!a||!b)continue;
   const [x,y]=anchor(a,b),[u,v]=anchor(b,a),angle=Math.atan2(v-y,u-x);if(Math.hypot(u-x,v-y)<2)continue;
   ctx.save();ctx.strokeStyle=o.cor;ctx.fillStyle=o.cor;ctx.lineWidth=o.borda||2.5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(u-12*Math.cos(angle-.5),v-12*Math.sin(angle-.5));ctx.lineTo(u-12*Math.cos(angle+.5),v-12*Math.sin(angle+.5));ctx.closePath();ctx.fill();
   if(o.texto){ctx.font=font(o);ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=o.preenchimento||"#fff";const w=Math.min(WIDTH,ctx.measureText(o.texto).width+10),h=(o.fonte||15)*1.3;ctx.fillRect((x+u)/2-w/2,(y+v)/2-h/2,w,h);ctx.fillStyle=o.corTexto||o.cor;ctx.fillText(o.texto,(x+u)/2,(y+v)/2,w-10);}
   ctx.restore();
  }
  for(const o of items.filter(isNode)){
   const x=o.x*WIDTH,y=o.y*HEIGHT,w=o.w*WIDTH,h=o.h*HEIGHT;
   ctx.save();ctx.strokeStyle=o.cor;ctx.fillStyle=o.preenchimento||"#ffffff";ctx.lineWidth=o.borda||2.5;ctx.beginPath();
   if(o.tipo==="decisao"){ctx.moveTo(x+w/2,y);ctx.lineTo(x+w,y+h/2);ctx.lineTo(x+w/2,y+h);ctx.lineTo(x,y+h/2);ctx.closePath();}
   else if(o.tipo==="dados"){const s=Math.min(w*.15,18);ctx.moveTo(x+s,y);ctx.lineTo(x+w,y);ctx.lineTo(x+w-s,y+h);ctx.lineTo(x,y+h);ctx.closePath();}
   else if(o.tipo==="inicio"){if(ctx.roundRect)ctx.roundRect(x,y,w,h,Math.min(w,h)/2);else ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);}
   else ctx.rect(x,y,w,h);
   if(o.tipo!=="texto"){ctx.fill();ctx.stroke();}
   ctx.clip();ctx.fillStyle=o.corTexto||o.cor;ctx.textAlign=o.alinhamento||"center";ctx.textBaseline="middle";ctx.font=font(o);
   const size=o.fonte||15,lh=size*1.25,usable=Math.max(12,w*(o.tipo==="decisao"?.5:.82)),lines=linesFor(ctx,o.texto,usable),max=Math.max(1,Math.floor(h*(o.tipo==="decisao"?.5:.78)/lh)),visible=lines.slice(0,max);if(lines.length>max)visible[max-1]+="…";
   const tx=ctx.textAlign==="left"?x+(w-usable)/2:ctx.textAlign==="right"?x+(w+usable)/2:x+w/2;
   visible.forEach((t,i)=>ctx.fillText(t,tx,y+h/2+(i-(visible.length-1)/2)*lh,usable));ctx.restore();
   if(o.id&&o.id===selected){ctx.save();ctx.strokeStyle="#345fc9";ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.strokeRect(x-4,y-4,w+8,h+8);ctx.restore();}
  }
 }
 root.ZenWhiteboard={WIDTH,HEIGHT,fit,point,bounds,isNode,hit,draw,fitText};
})(typeof window!=="undefined"?window:globalThis);
