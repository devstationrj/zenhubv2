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
 // Snapshot the coordinate transform once, rather than mixing coordinate systems
 // when the meeting layout changes between pointer events.
 function penCapture(rect){
  if(!rect||rect.width<=0||rect.height<=0)return null;
  const frame={left:rect.left,top:rect.top,width:rect.width,height:rect.height};
  return Object.freeze({point:(x,y)=>point(frame,x,y),matches:r=>Math.abs(r.left-frame.left)<.5&&Math.abs(r.top-frame.top)<.5&&Math.abs(r.width-frame.width)<.5&&Math.abs(r.height-frame.height)<.5});
 }
 function pointerSamples(event){
  const samples=event.getCoalescedEvents?.()||[];
  // Some implementations omit the parent event; duplicate positions are harmless.
  return [...samples,event];
 }
 const MAX_STROKE_POINTS=20000;
 function appendStrokePoint(points,p){
  if(!p)return false;
  const next=p.map(v=>Math.round(clamp(v)*1e6)/1e6),last=points.at(-1);
  if(last&&last[0]===next[0]&&last[1]===next[1])return false;
  if(points.length>=MAX_STROKE_POINTS)return false;
  points.push(next);return true;
 }
 // Raster preview only. The server computes authoritative vector cuts on release.
 const MAX_ERASER_POINTS=20000,inkPaths=new WeakMap();
 function paintInk(ctx,s,cache=false){
  const pts=s.pontos;if(!pts?.length)return;
  ctx.strokeStyle=s.cor;ctx.fillStyle=s.cor;ctx.lineWidth=3;ctx.lineCap="round";ctx.lineJoin="round";
  let path=cache&&typeof Path2D!=="undefined"?inkPaths.get(pts):null;
  if(!path&&cache&&typeof Path2D!=="undefined"){path=new Path2D();pts.forEach(([x,y],i)=>i?path.lineTo(x*WIDTH,y*HEIGHT):path.moveTo(x*WIDTH,y*HEIGHT));inkPaths.set(pts,path);}
  if(path)ctx.stroke(path);else{ctx.beginPath();pts.forEach(([x,y],i)=>i?ctx.lineTo(x*WIDTH,y*HEIGHT):ctx.moveTo(x*WIDTH,y*HEIGHT));ctx.stroke();}
  if(pts.every(([x,y])=>x===pts[0][0]&&y===pts[0][1])){ctx.beginPath();ctx.arc(pts[0][0]*WIDTH,pts[0][1]*HEIGHT,1.5,0,Math.PI*2);ctx.fill();}
 }
 function eraseMask(ctx,path,radius){
  if(!path.length)return;ctx.save();ctx.globalCompositeOperation="destination-out";ctx.strokeStyle="#000";ctx.fillStyle="#000";ctx.lineWidth=radius*2;ctx.lineCap="round";ctx.lineJoin="round";
  ctx.beginPath();path.forEach(([x,y],i)=>i?ctx.lineTo(x*WIDTH,y*HEIGHT):ctx.moveTo(x*WIDTH,y*HEIGHT));ctx.stroke();
  ctx.beginPath();ctx.arc(path[0][0]*WIDTH,path[0][1]*HEIGHT,radius,0,Math.PI*2);ctx.fill();ctx.restore();
 }
 function activeEraser(gesture,pending,version){return gesture?.version===version?gesture:pending?.version===version?pending:null;}
 function drawInk(ctx,strokes,eraser,editable,scratch){
  if(!eraser?.path.length||!scratch){for(const s of strokes)paintInk(ctx,s,true);return;}
  // Render contiguous editable runs into a reusable transparent layer so protected
  // ink and shapes retain their original z-order and are never erased.
  const w=ctx.canvas.width,h=ctx.canvas.height;if(scratch.width!==w)scratch.width=w;if(scratch.height!==h)scratch.height=h;
  const layer=scratch.getContext("2d");let run=false;
  function flush(){if(!run)return;eraseMask(layer,eraser.path,eraser.radius);ctx.drawImage(scratch,0,0,WIDTH,HEIGHT);run=false;}
  for(const s of strokes){
   if(!editable(s)){flush();paintInk(ctx,s,true);continue;}
   if(!run){layer.setTransform(w/WIDTH,0,0,h/HEIGHT,0,0);layer.clearRect(0,0,WIDTH,HEIGHT);run=true;}
   paintInk(layer,s,true);
  }
  flush();
 }
 function bounds(a,b){
  let w=Math.max(.08,Math.abs(b[0]-a[0])),h=Math.max(.07,Math.abs(b[1]-a[1]));
  return {x:Math.min(Math.min(a[0],b[0]),1-w),y:Math.min(Math.min(a[1],b[1]),1-h),w,h};
 }
 const isNode=o=>["processo","decisao","inicio","dados","texto","postit","imagem"].includes(o.tipo);
 function hit(items,p){return [...items].reverse().find(o=>isNode(o)&&p[0]>=o.x&&p[0]<=o.x+o.w&&p[1]>=o.y&&p[1]<=o.y+o.h)||null;}
 function resizeHandles(o){return ["nw","ne","sw","se"].map(key=>({key,x:o.x+(key.includes("e")?o.w:0),y:o.y+(key.includes("s")?o.h:0)}));}
 function resizeHit(o,p,rect,radius=9){if(!o||!rect?.width||!rect?.height)return null;return resizeHandles(o).find(h=>Math.abs(p[0]-h.x)*rect.width<=radius&&Math.abs(p[1]-h.y)*rect.height<=radius)?.key||null;}
 function resizeNode(o,key,delta,proportional=o.tipo==="imagem"){
  if(!["nw","ne","sw","se"].includes(key)||!delta.every(Number.isFinite))return {...o};
  const east=key.includes("e"),south=key.includes("s"),ax=east?o.x:o.x+o.w,ay=south?o.y:o.y+o.h,maxW=east?1-ax:ax,maxH=south?1-ay:ay;
  let w=o.w+(east?delta[0]:-delta[0]),h=o.h+(south?delta[1]:-delta[1]);
  if(proportional){const sx=w/o.w,sy=h/o.h,scale=Math.max(Math.max(.025/o.w,.035/o.h),Math.min(Math.min(maxW/o.w,maxH/o.h),Math.abs(sx-1)>=Math.abs(sy-1)?sx:sy));w=o.w*scale;h=o.h*scale;}
  else{w=Math.min(maxW,Math.max(.025,w));h=Math.min(maxH,Math.max(.035,h));}
  return {...o,x:Math.max(0,east?ax:ax-w),y:Math.max(0,south?ay:ay-h),w,h,auto:false,...(o.tipo!=="imagem"?{fonte:scaleFont(o,w,h)}:{})};
 }
 function copySelection(items,ids){
  const set=new Set(ids),nodes=new Set(items.filter(o=>set.has(o.id)&&isNode(o)).map(o=>o.id));
  return toArchive(items.filter(o=>o.tipo==="conector"?nodes.has(o.de)&&nodes.has(o.para):set.has(o.id)));
 }
 function offsetArchive(archive){
  const items=archive.itens,coords=items.flatMap(o=>o.tipo==="traco"?o.pontos:isNode(o)?[[o.x,o.y],[o.x+o.w,o.y+o.h]]:[]);
  if(!coords.length)return archive;
  const minX=Math.min(...coords.map(p=>p[0])),maxX=Math.max(...coords.map(p=>p[0])),minY=Math.min(...coords.map(p=>p[1])),maxY=Math.max(...coords.map(p=>p[1]));
  const dx=maxX<=.97?.03:minX>=.03?-.03:0,dy=maxY<=.97?.03:minY>=.03?-.03:0;
  return {...archive,itens:items.map(o=>o.tipo==="traco"?{...o,pontos:o.pontos.map(([x,y])=>[clamp(x+dx),clamp(y+dy)])}:isNode(o)?{...o,x:clamp(o.x+dx),y:clamp(o.y+dy)}:o)};
 }
 function anchor(o,target){
  const cx=o.x+o.w/2,cy=o.y+o.h/2,dx=target.x+target.w/2-cx,dy=target.y+target.h/2-cy;
  const scale=o.tipo==="decisao"?1/(Math.abs(dx)/(o.w/2)+Math.abs(dy)/(o.h/2)||1):Math.min(dx?o.w/2/Math.abs(dx):Infinity,dy?o.h/2/Math.abs(dy):Infinity);
  return Number.isFinite(scale)?[(cx+dx*scale)*WIDTH,(cy+dy*scale)*HEIGHT]:[cx*WIDTH,cy*HEIGHT];
 }
 const fontFamilies=Object.freeze({"sans":"sans-serif","arial":"Arial, Helvetica, sans-serif","segoe":"'Segoe UI', Arial, sans-serif","verdana":"Verdana, Geneva, sans-serif","tahoma":"Tahoma, Geneva, sans-serif","trebuchet":"'Trebuchet MS', Arial, sans-serif","georgia":"Georgia, 'Times New Roman', serif","times":"'Times New Roman', Times, serif","courier":"'Courier New', Courier, monospace","mono":"monospace"});
 function fontFamily(o){return Object.hasOwn(fontFamilies,o.familiaFonte)?fontFamilies[o.familiaFonte]:fontFamilies.sans;}
 function font(o,size=o.fonte||15){return (o.negrito?"700":"500")+" "+size+"px "+fontFamily(o);}
 function scaleFont(o,w,h,size=o.fonte||15){
  if(!isNode(o)||o.tipo==="imagem"||o.fonteAuto===false)return size;
  if(!o.w||!o.h||!Number.isFinite(w)||!Number.isFinite(h))return size;
  return Math.max(6,Math.min(96,Math.round(size*Math.sqrt(w/o.w*h/o.h))));
 }
 function textLayout(ctx,o,w,h){
  const usable=Math.max(1,w*(o.tipo==="decisao"?.5:.82)),height=Math.max(1,h*(o.tipo==="decisao"?.5:.78));
  let size=Math.max(6,Math.min(96,Math.round(o.fonte||15))),lines;
  const measure=n=>{ctx.font=font(o,n);const rows=linesFor(ctx,o.texto,usable);return {rows,fits:rows.length*n*1.25<=height&&rows.every(t=>ctx.measureText(t).width<=usable)};};
  let result=measure(size);
  if(o.fonteAuto!==false&&!result.fits){let lo=6,hi=size-1,best=6;while(lo<=hi){const mid=Math.floor((lo+hi)/2);if(measure(mid).fits){best=mid;lo=mid+1;}else hi=mid-1;}size=best;result=measure(size);}
  lines=result.rows;const lh=size*1.25,max=Math.max(1,Math.floor(height/lh)),visible=lines.slice(0,max);
  if(lines.length>max){let last=visible[max-1];while(last&&ctx.measureText(last+"…").width>usable)last=last.slice(0,-1);visible[max-1]=last+"…";}
  return {size,lh,usable,visible};
 }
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
  if(!isNode(o)||o.tipo==="imagem"||o.auto===false)return o;
  ctx.save();ctx.font=font(o);const size=o.fonte||15,fx=o.tipo==="decisao"?.5:.82,fy=o.tipo==="decisao"?.5:.78;
  const required=Math.max(80,Math.min(760,(ctx.measureText(o.texto||"").width+24)/fx)),w=Math.min(1,Math.max(o.w,required/WIDTH)),lines=linesFor(ctx,o.texto,w*WIDTH*fx);
  const h=Math.min(1,Math.max(o.h,(lines.length*size*1.25+16)/fy/HEIGHT));ctx.restore();
  return {...o,w,h,x:Math.max(0,Math.min(o.x,1-w)),y:Math.max(0,Math.min(o.y,1-h))};
 }
 function selectRect(items,a,b){
  const l=Math.min(a[0],b[0]),r=Math.max(a[0],b[0]),t=Math.min(a[1],b[1]),d=Math.max(a[1],b[1]);
  return items.filter(o=>isNode(o)&&o.x>=l&&o.y>=t&&o.x+o.w<=r&&o.y+o.h<=d);
 }
 function moveGroup(items,dx,dy,snap=false){
  if(!items.length)return [];
  const minX=Math.min(...items.map(o=>o.x)),minY=Math.min(...items.map(o=>o.y));
  const maxX=Math.max(...items.map(o=>o.x+o.w)),maxY=Math.max(...items.map(o=>o.y+o.h));
  if(snap){dx=Math.round((minX+dx)*50)/50-minX;dy=Math.round((minY+dy)*25)/25-minY;}
  dx=Math.max(-minX,Math.min(1-maxX,dx));dy=Math.max(-minY,Math.min(1-maxY,dy));
  return items.map(o=>({...o,x:o.x+dx,y:o.y+dy}));
 }
 function align(items,mode){
  if(items.length<2)return [];
  const left=Math.min(...items.map(o=>o.x)),top=Math.min(...items.map(o=>o.y)),right=Math.max(...items.map(o=>o.x+o.w)),bottom=Math.max(...items.map(o=>o.y+o.h));
  const ordered=[...items].sort((a,b)=>mode==="distribute-x"?a.x-b.x:a.y-b.y);
  if(mode==="distribute-x"||mode==="distribute-y"){
   const x=mode==="distribute-x",total=ordered.reduce((s,o)=>s+(x?o.w:o.h),0),gap=((x?right-left:bottom-top)-total)/(ordered.length-1);
   if(gap<0)return [];let pos=x?left:top;return ordered.map(o=>{const v={...o,[x?"x":"y"]:pos};pos+=(x?o.w:o.h)+gap;return v;});
  }
  return items.map(o=>({...o,x:mode==="left"?left:mode==="center"?(left+right-o.w)/2:mode==="right"?right-o.w:o.x,y:mode==="top"?top:mode==="middle"?(top+bottom-o.h)/2:mode==="bottom"?bottom-o.h:o.y}));
 }
 function model(name){
  const node=(tipo,x,y,w,h,texto,preenchimento="#ffffff")=>({tipo,x,y,w,h,texto,preenchimento,cor:"#345fc9",corTexto:"#18212e",fonte:17,negrito:false,borda:2,auto:true});
  const link=(de,para,texto="")=>({tipo:"conector",de,para,texto,cor:"#345fc9"});
  if(name==="process")return [node("inicio",.05,.39,.15,.15,"Início"),node("processo",.27,.36,.18,.2,"Executar atividade"),node("decisao",.53,.32,.2,.28,"Aprovado?"),node("inicio",.8,.39,.15,.15,"Fim"),node("processo",.53,.73,.2,.17,"Revisar"),link(0,1),link(1,2),link(2,3,"Sim"),link(2,4,"Não")];
  if(name==="brainstorm")return [node("postit",.06,.08,.27,.3,"Ideias","#fff1b8"),node("postit",.365,.08,.27,.3,"Oportunidades","#d9edff"),node("postit",.67,.08,.27,.3,"Desafios","#fce0e4"),node("postit",.06,.56,.27,.3,"Próximos passos","#dcf2e4"),node("postit",.365,.56,.27,.3,"Responsáveis","#fff1b8"),node("postit",.67,.56,.27,.3,"Prazos","#d9edff")];
  if(name==="mindmap")return [node("processo",.37,.36,.26,.25,"Tema central","#d9edff"),node("processo",.04,.07,.24,.18,"Ramo 1"),node("processo",.72,.07,.24,.18,"Ramo 2"),node("processo",.04,.75,.24,.18,"Ramo 3"),node("processo",.72,.75,.24,.18,"Ramo 4"),link(0,1),link(0,2),link(0,3),link(0,4)];
  return [];
 }
 function draw(ctx,items,selected,resolveImage=()=>null){
  for(const o of items.filter(o=>o.tipo==="conector")){
   const a=items.find(n=>n.id===o.de),b=items.find(n=>n.id===o.para);if(!a||!b)continue;
   const [x,y]=anchor(a,b),[u,v]=anchor(b,a),angle=Math.atan2(v-y,u-x);if(Math.hypot(u-x,v-y)<2)continue;
   ctx.save();ctx.strokeStyle=o.cor;ctx.fillStyle=o.cor;ctx.lineWidth=o.borda||2.5;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.stroke();ctx.beginPath();ctx.moveTo(u,v);ctx.lineTo(u-12*Math.cos(angle-.5),v-12*Math.sin(angle-.5));ctx.lineTo(u-12*Math.cos(angle+.5),v-12*Math.sin(angle+.5));ctx.closePath();ctx.fill();
   if(o.texto){ctx.font=font(o);ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillStyle=o.preenchimento||"#fff";const w=Math.min(WIDTH,ctx.measureText(o.texto).width+10),h=(o.fonte||15)*1.3;ctx.fillRect((x+u)/2-w/2,(y+v)/2-h/2,w,h);ctx.fillStyle=o.corTexto||o.cor;ctx.fillText(o.texto,(x+u)/2,(y+v)/2,w-10);}
   if(o.id&&(selected instanceof Set?selected.has(o.id):o.id===selected)){ctx.strokeStyle="#345fc9";ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.strokeRect(Math.min(x,u)-5,Math.min(y,v)-5,Math.abs(u-x)+10,Math.abs(v-y)+10);}ctx.restore();
  }
  for(const o of items.filter(isNode)){
   const x=o.x*WIDTH,y=o.y*HEIGHT,w=o.w*WIDTH,h=o.h*HEIGHT;
   if(o.tipo==="imagem"){const img=resolveImage(o);ctx.save();if(img?.naturalWidth&&img.naturalHeight){const r=o.rotacao||0,quarter=r===90||r===270,scale=Math.min((quarter?h:w)/img.naturalWidth,(quarter?w:h)/img.naturalHeight),iw=img.naturalWidth*scale,ih=img.naturalHeight*scale;ctx.save();ctx.translate(x+w/2,y+h/2);ctx.rotate(r*Math.PI/180);ctx.drawImage(img,-iw/2,-ih/2,iw,ih);ctx.restore();}else{ctx.fillStyle="#e7ebee";ctx.fillRect(x,y,w,h);ctx.fillStyle="#4c5d65";ctx.font="12px sans-serif";ctx.fillText("Imagem",x+6,y+16,w-12);}if(o.id&&(selected instanceof Set?selected.has(o.id):o.id===selected)){ctx.strokeStyle="#345fc9";ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.strokeRect(x-4,y-4,w+8,h+8);}ctx.restore();continue;}
   ctx.save();ctx.strokeStyle=o.cor;ctx.fillStyle=o.preenchimento||"#ffffff";ctx.lineWidth=o.borda||2.5;ctx.beginPath();
   if(o.tipo==="decisao"){ctx.moveTo(x+w/2,y);ctx.lineTo(x+w,y+h/2);ctx.lineTo(x+w/2,y+h);ctx.lineTo(x,y+h/2);ctx.closePath();}
   else if(o.tipo==="dados"){const s=Math.min(w*.15,18);ctx.moveTo(x+s,y);ctx.lineTo(x+w,y);ctx.lineTo(x+w-s,y+h);ctx.lineTo(x,y+h);ctx.closePath();}
   else if(o.tipo==="inicio"){if(ctx.roundRect)ctx.roundRect(x,y,w,h,Math.min(w,h)/2);else ctx.ellipse(x+w/2,y+h/2,w/2,h/2,0,0,Math.PI*2);}
   else ctx.rect(x,y,w,h);
   if(o.tipo!=="texto"){ctx.fill();ctx.stroke();}
   ctx.clip();ctx.fillStyle=o.corTexto||o.cor;ctx.textAlign=o.alinhamento||"center";ctx.textBaseline="middle";ctx.font=font(o);
   const {size,lh,usable,visible}=textLayout(ctx,o,w,h);
   const tx=ctx.textAlign==="left"?x+(w-usable)/2:ctx.textAlign==="right"?x+(w+usable)/2:x+w/2;
   visible.forEach((t,i)=>ctx.fillText(t,tx,y+h/2+(i-(visible.length-1)/2)*lh,usable));ctx.restore();
   if(o.id&&(selected instanceof Set?selected.has(o.id):o.id===selected)){ctx.save();ctx.strokeStyle="#345fc9";ctx.lineWidth=1.5;ctx.setLineDash([5,4]);ctx.strokeRect(x-4,y-4,w+8,h+8);ctx.restore();}
  }
 }

 function segmentDistance(p,a,b){
  const [x,y]=p,[u,v]=a,[w,z]=b,dx=w-u,dy=z-v,t=Math.max(0,Math.min(1,((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1)));
  return Math.hypot(x-u-t*dx,y-v-t*dy);
 }
function eraseStroke(points,path,radius){
 const W=1000,H=550,eps=1e-9,R=radius+1.5,xy=p=>[p[0]*W,p[1]*H],brush=path.map(xy),segments=[];
 for(let i=0;i<brush.length;i++){const a=brush[Math.max(0,i-1)],b=brush[i];segments.push({a,b,x0:Math.min(a[0],b[0])-R,x1:Math.max(a[0],b[0])+R,y0:Math.min(a[1],b[1])-R,y1:Math.max(a[1],b[1])+R});}
 const pieces=[];let run=[],changed=false;
 const same=(a,b)=>Math.abs(a[0]-b[0])<eps&&Math.abs(a[1]-b[1])<eps;
 const flush=()=>{if(run.length>=2){for(let i=0;i<run.length-1;i+=19999)pieces.push(run.slice(i,i+20000));}run=[];};
 for(let i=1;i<points.length;i++){
  const a=xy(points[i-1]),b=xy(points[i]),dx=b[0]-a[0],dy=b[1]-a[1],dd=dx*dx+dy*dy,intervals=[];
  const add=(lo,hi)=>{lo=Math.max(0,lo);hi=Math.min(1,hi);if(hi-lo>eps)intervals.push([lo,hi]);};
  for(const s of segments){
   if(Math.max(a[0],b[0])<s.x0||Math.min(a[0],b[0])>s.x1||Math.max(a[1],b[1])<s.y0||Math.min(a[1],b[1])>s.y1)continue;
   for(const p of [s.a,s.b]){
    const x=a[0]-p[0],y=a[1]-p[1],C=x*x+y*y-R*R;
    if(dd<eps){if(C<=0)add(0,1);continue;}
    const B=x*dx+y*dy,D=B*B-dd*C;if(D>0){const root=Math.sqrt(D);add((-B-root)/dd,(-B+root)/dd);}
   }
   const ux=s.b[0]-s.a[0],uy=s.b[1]-s.a[1],len=Math.hypot(ux,uy);if(len<eps)continue;
   const x=a[0]-s.a[0],y=a[1]-s.a[1],limits=[[ (x*ux+y*uy)/len,(dx*ux+dy*uy)/len,0,len],[(x*uy-y*ux)/len,(dx*uy-dy*ux)/len,-R,R]];
   let lo=0,hi=1;
   for(const [v,d,min,max] of limits){if(Math.abs(d)<eps){if(v<min||v>max){hi=-1;break;}}else{const t0=(min-v)/d,t1=(max-v)/d;lo=Math.max(lo,Math.min(t0,t1));hi=Math.min(hi,Math.max(t0,t1));}}
   add(lo,hi);
  }
  const point=t=>[Math.max(0,Math.min(1,(a[0]+dx*t)/W)),Math.max(0,Math.min(1,(a[1]+dy*t)/H))];
  const keep=(lo,hi)=>{if(hi-lo<=eps)return;const first=point(lo),last=point(hi);if(run.length&&!same(run.at(-1),first))flush();if(!run.length)run.push(first);run.push(last);};
  if(!intervals.length){keep(0,1);continue;}
  changed=true;intervals.sort((x,y)=>x[0]-y[0]);let end=0;for(const [lo,hi] of intervals){if(lo>end+eps)keep(end,lo);if(hi>end){flush();end=hi;}}if(end<1-eps)keep(end,1);
 }
 flush();return changed?pieces:null;
}
 function eraseHit(items,p){
  const q=[p[0]*WIDTH,p[1]*HEIGHT];
  for(const o of [...items].reverse().filter(o=>o.id&&Array.isArray(o.pontos))){const pts=o.pontos.map(([x,y])=>[x*WIDTH,y*HEIGHT]);if(pts.some((v,i)=>i>0&&segmentDistance(q,pts[i-1],v)<=8))return o;}
  const n=hit(items,p);if(n)return n;
  for(const o of [...items].reverse().filter(o=>o.tipo==="conector")){
   const a=items.find(v=>v.id===o.de),b=items.find(v=>v.id===o.para);
   if(a&&b&&segmentDistance(q,anchor(a,b),anchor(b,a))<=8)return o;
  }
  return null;
 }
 function toSVG(items,ctx){
  const esc=s=>String(s??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[ch])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,"");
  const col=(v,f="#345fc9")=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v)?v:f;
  const fmt=n=>Number(n.toFixed(3)),out=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 550" width="1000" height="550"><rect width="1000" height="550" fill="#ffffff"/>'];
  const txt=(s,x,y,o,align="middle")=>'<text x="'+fmt(x)+'" y="'+fmt(y)+'" text-anchor="'+align+'" dominant-baseline="central" font-family="'+esc(fontFamily(o))+'" font-size="'+(o.fonte||15)+'" font-weight="'+(o.negrito?700:500)+'" fill="'+col(o.corTexto,col(o.cor))+'">'+esc(s)+'</text>';
  for(const o of items.filter(v=>v.tipo==="conector")){
   const a=items.find(v=>v.id===o.de),b=items.find(v=>v.id===o.para);if(!a||!b)continue;
   const [x,y]=anchor(a,b),[u,v]=anchor(b,a),angle=Math.atan2(v-y,u-x);if(Math.hypot(u-x,v-y)<2)continue;
   const color=col(o.cor);out.push('<line x1="'+fmt(x)+'" y1="'+fmt(y)+'" x2="'+fmt(u)+'" y2="'+fmt(v)+'" stroke="'+color+'" stroke-width="'+(o.borda||2.5)+'"/>');
   out.push('<polygon points="'+[[u,v],[u-12*Math.cos(angle-.5),v-12*Math.sin(angle-.5)],[u-12*Math.cos(angle+.5),v-12*Math.sin(angle+.5)]].map(p=>p.map(fmt).join(",")).join(" ")+'" fill="'+color+'"/>');
   if(o.texto){ctx.save();ctx.font=font(o);const w=Math.min(WIDTH,ctx.measureText(o.texto).width+10),h=(o.fonte||15)*1.3;ctx.restore();out.push('<rect x="'+fmt((x+u)/2-w/2)+'" y="'+fmt((y+v)/2-h/2)+'" width="'+fmt(w)+'" height="'+fmt(h)+'" fill="'+col(o.preenchimento,"#ffffff")+'"/>',txt(o.texto,(x+u)/2,(y+v)/2,o));}
  }
  let index=0;
  for(const o of items.filter(isNode)){
   const x=o.x*WIDTH,y=o.y*HEIGHT,w=o.w*WIDTH,h=o.h*HEIGHT,st=Math.min(w*.15,18);
   if(o.tipo==="imagem"){if(typeof o.jpeg!=="string"||o.jpeg.length>48000||!/^[A-Za-z0-9+/]+={0,2}$/.test(o.jpeg))throw Error("Imagem inválida.");const r=[0,90,180,270].includes(o.rotacao)?o.rotacao:0,quarter=r===90||r===270,iw=quarter?h:w,ih=quarter?w:h;out.push('<image x="'+fmt(-iw/2)+'" y="'+fmt(-ih/2)+'" width="'+fmt(iw)+'" height="'+fmt(ih)+'" transform="translate('+fmt(x+w/2)+' '+fmt(y+h/2)+') rotate('+r+')" preserveAspectRatio="xMidYMid meet" href="data:image/jpeg;base64,'+o.jpeg+'"/>');continue;}
   const rect='<rect x="'+fmt(x)+'" y="'+fmt(y)+'" width="'+fmt(w)+'" height="'+fmt(h)+'"'+(o.tipo==="inicio"?' rx="'+fmt(Math.min(w,h)/2)+'"':'');
   const poly=o.tipo==="decisao"?[[x+w/2,y],[x+w,y+h/2],[x+w/2,y+h],[x,y+h/2]]:o.tipo==="dados"?[[x+st,y],[x+w,y],[x+w-st,y+h],[x,y+h]]:null;
   const shape=poly?'<polygon points="'+poly.map(p=>p.map(fmt).join(",")).join(" ")+'"':rect;
   if(o.tipo!=="texto")out.push(shape+' fill="'+col(o.preenchimento,"#ffffff")+'" stroke="'+col(o.cor)+'" stroke-width="'+(o.borda||2.5)+'"/>');
   const id="clip"+(++index);out.push('<defs><clipPath id="'+id+'">'+shape+'/></clipPath></defs><g clip-path="url(#'+id+')">');
   ctx.save();const {size,lh,usable,visible}=textLayout(ctx,o,w,h);ctx.restore();
   const al=o.alinhamento==="left"?"start":o.alinhamento==="right"?"end":"middle",tx=al==="start"?x+(w-usable)/2:al==="end"?x+(w+usable)/2:x+w/2;
   visible.forEach((s,i)=>out.push(txt(s,tx,y+h/2+(i-(visible.length-1)/2)*lh,{...o,fonte:size},al)));out.push('</g>');
  }
  for(const o of items.filter(v=>Array.isArray(v.pontos)&&v.pontos.length)){
   const points=o.pontos.map(([x,y])=>fmt(x*WIDTH)+","+fmt(y*HEIGHT)).join(" ");
   out.push('<polyline points="'+points+'" fill="none" stroke="'+col(o.cor)+'" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>');
   if(o.pontos.every(([x,y])=>x===o.pontos[0][0]&&y===o.pontos[0][1]))out.push('<circle cx="'+fmt(o.pontos[0][0]*WIDTH)+'" cy="'+fmt(o.pontos[0][1]*HEIGHT)+'" r="1.5" fill="'+col(o.cor)+'"/>');
  }
  return out.join("")+"</svg>";
 }

 function toArchive(items){
  const ids=new Map(items.map((o,i)=>[o.id,i])),groups=new Map();
  return {format:"zen-whiteboard",version:1,itens:items.map(o=>{
   if(Array.isArray(o.pontos))return {tipo:"traco",cor:o.cor,pontos:o.pontos.map(p=>[...p])};
   const v={tipo:o.tipo,cor:o.cor,texto:o.texto||""};if(o.tipo==="imagem"){v.jpeg=o.jpeg;v.rotacao=o.rotacao??0;}
   for(const k of ["corTexto","preenchimento","fonte","familiaFonte","fonteAuto","negrito","alinhamento","borda","auto"])if(o[k]!==undefined)v[k]=o[k];
   if(o.tipo==="conector"){v.de=ids.get(o.de);v.para=ids.get(o.para);}
   else{Object.assign(v,{x:o.x,y:o.y,w:o.w,h:o.h});if(o.grupo){if(!groups.has(o.grupo))groups.set(o.grupo,groups.size);v.grupo=groups.get(o.grupo);}}
   return v;
  })};
 }
 root.ZenWhiteboard={WIDTH,HEIGHT,MAX_STROKE_POINTS,MAX_ERASER_POINTS,paintInk,activeEraser,drawInk,appendStrokePoint,penCapture,pointerSamples,fit,point,bounds,isNode,hit,resizeHandles,resizeHit,resizeNode,scaleFont,fontFamily,textLayout,copySelection,offsetArchive,draw,fitText,selectRect,moveGroup,align,model,eraseHit,eraseStroke,toSVG,toArchive};
})(typeof window!=="undefined"?window:globalThis);
