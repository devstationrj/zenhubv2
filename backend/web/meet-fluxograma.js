import {acessosIndividuais,combinarBiblioteca} from "./meet-library-acl.js";
import {randomUUID} from "node:crypto";
import {perfilCorporativo,setorValido} from "../dominio/corporativo.js";
const shapes=new Set(["processo","decisao","inicio","dados","texto","postit","imagem"]),color=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v),num=v=>typeof v==="number"&&Number.isFinite(v),label=v=>typeof v==="string"&&v.length<=160;
const box=d=>[d.x,d.y,d.w,d.h].every(num)&&d.x>=0&&d.y>=0&&d.w>=.025&&d.h>=.035&&d.x+d.w<=1.000000001&&d.y+d.h<=1.000000001;
const MAX_IMAGE_BASE64=48000,MAX_BOARD_IMAGES=6,MAX_IMAGE_TOTAL=144000;
export function validarImagemQuadro(jpeg){
 if(typeof jpeg!=="string"||jpeg.length>MAX_IMAGE_BASE64||jpeg.length%4||!/^[A-Za-z0-9+/]+={0,2}$/.test(jpeg))return null;
 const b=Buffer.from(jpeg,"base64");if(b.toString("base64")!==jpeg||b.length<16||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return null;
 let dimensions=null;
 for(let p=2;p+3<b.length;){
  if(b[p++]!==255)return null;while(b[p]===255)p++;const m=b[p++];if(p+2>b.length)return null;
  const len=b.readUInt16BE(p);if(len<2||p+len>b.length)return null;
  if(m===0xc0||m===0xc2){if(len<8||dimensions||b[p+2]!==8)return null;const h=b.readUInt16BE(p+3),w=b.readUInt16BE(p+5);if(!w||!h||w>1280||h>1280||w*h>1280*1280)return null;dimensions={w,h};}
  if(m===0xda)return dimensions&&p+len<b.length-2?dimensions:null;
  if(m===0xd9)return null;p+=len;
 }
 return null;
}
const rotation=v=>[0,90,180,270].includes(v);const imageBudget=items=>{const imgs=items.filter(o=>o.tipo==="imagem");return imgs.length<=MAX_BOARD_IMAGES&&imgs.reduce((n,o)=>n+(o.jpeg?.length||0),0)<=MAX_IMAGE_TOTAL;};
const fontFamilies=new Set(["sans","arial","segoe","verdana","tahoma","trebuchet","georgia","times","courier","mono"]);
function propriedades(d,old={}){
 const p={corTexto:d.corTexto??old.corTexto??d.cor,preenchimento:d.preenchimento??old.preenchimento??"#ffffff",fonte:d.fonte??old.fonte??15,familiaFonte:d.familiaFonte??old.familiaFonte??"sans",fonteAuto:d.fonteAuto??old.fonteAuto??true,negrito:d.negrito??old.negrito??false,alinhamento:d.alinhamento??old.alinhamento??"center",borda:d.borda??old.borda??2.5,auto:d.auto??old.auto??true};
 if(!color(p.corTexto)||!color(p.preenchimento)||!num(p.fonte)||p.fonte<6||p.fonte>96||!fontFamilies.has(p.familiaFonte)||typeof p.fonteAuto!=="boolean"||typeof p.negrito!=="boolean"||!["left","center","right"].includes(p.alinhamento)||!num(p.borda)||p.borda<1||p.borda>8||typeof p.auto!=="boolean")return null;
 return p;
}
export function alterarFluxo(r,uid,host,acao,d){
 const err=(erro,status=400)=>({erro,status});
 const get=id=>typeof id==="string"&&/^[0-9a-f-]{36}$/.test(id)?r.board.find(o=>o.id===id):null,node=id=>{const o=get(id);return o&&shapes.has(o.tipo)?o:null;};
 // Structural commands use an exact board revision and complete groups.
 if(acao==="fluxo_estrutura"){
  if(d.boardVer!==r.boardVer)return err("Quadro atualizado. Selecione novamente.",409);
  if(!["group","ungroup","front","back","duplicate"].includes(d.op)||!Array.isArray(d.itens)||!d.itens.length||d.itens.length>50||new Set(d.itens.map(v=>v?.id)).size!==d.itens.length)return err("Seleção inválida.");
  const selected=[];
  for(const v of d.itens){const o=v&&node(v.id);if(!o||o.rev!==v.rev)return err("Seleção desatualizada.",409);if(!host&&o.autor!==uid)return err("Sem permissão para editar a seleção.",403);selected.push(o);}
  const ids=new Set(selected.map(o=>o.id)),groups=new Set(selected.map(o=>o.grupo).filter(Boolean));
  if(r.board.some(o=>o.grupo&&groups.has(o.grupo)&&!ids.has(o.id)))return err("Selecione todos os membros do grupo.",409);
  if(d.op==="group"){
   if(selected.length<2||groups.size)return err("Selecione dois ou mais blocos sem grupo.");
   const grupo=randomUUID();for(const o of selected){o.grupo=grupo;o.rev++;}
  }else if(d.op==="ungroup"){
   if(!groups.size)return err("Nenhum grupo selecionado.");
   for(const o of selected)if(o.grupo){delete o.grupo;o.rev++;}
  }else if(d.op==="front"||d.op==="back"){
   const nodes=r.board.filter(o=>shapes.has(o.tipo)),a=nodes.filter(o=>ids.has(o.id)),b=nodes.filter(o=>!ids.has(o.id));
   const ordered=d.op==="front"?[...b,...a]:[...a,...b];let i=0;
   r.board=r.board.map(o=>shapes.has(o.tipo)?ordered[i++]:o);
   for(const o of selected)o.rev++;
  }else{
   const links=r.board.filter(o=>o.tipo==="conector"&&ids.has(o.de)&&ids.has(o.para));
   if(links.some(o=>!host&&o.autor!==uid))return err("Uma conexão interna pertence a outro participante.",403);
   if(r.board.length+selected.length+links.length>250||selected.length+links.length>50)return err("Limite de duplicação atingido.",409);
   const minX=Math.min(...selected.map(o=>o.x)),minY=Math.min(...selected.map(o=>o.y)),maxX=Math.max(...selected.map(o=>o.x+o.w)),maxY=Math.max(...selected.map(o=>o.y+o.h));
   const offset=(min,max)=>max<=.97?.03:min>=.03?-.03:0,dx=offset(minX,maxX),dy=offset(minY,maxY);
   if(!dx&&!dy)return err("Sem espaço para deslocar a cópia.");
   const copies=new Map(selected.map(o=>[o.id,randomUUID()])),groupIds=new Map([...groups].map(g=>[g,randomUUID()]));
   const cloned=r.board.filter(o=>ids.has(o.id)).map(o=>{const v={...o,id:copies.get(o.id),autor:uid,rev:1,x:o.x+dx,y:o.y+dy};if(o.grupo)v.grupo=groupIds.get(o.grupo);return v;});
   if(cloned.some(o=>!box(o)))return err("Cópia fora do quadro.");if(!imageBudget([...r.board,...cloned]))return err("Limite de imagens do quadro atingido.",413);
   r.board.push(...cloned,...links.map(o=>({...o,id:randomUUID(),autor:uid,rev:1,de:copies.get(o.de),para:copies.get(o.para)})));
  }
  r.boardVer++;return null;
 }
 // Atomic edit of positions. All objects must still have the expected revision.
 if(acao==="fluxo_organizar"){
  if(!Array.isArray(d.itens)||!d.itens.length||d.itens.length>50||new Set(d.itens.map(x=>x?.id)).size!==d.itens.length)return err("Seleção inválida.");
  const changes=[];
  for(const v of d.itens){const o=v&&node(v.id);if(!o||o.rev!==v.rev)return err("Seleção desatualizada. Selecione novamente.",409);
   if(!host&&o.autor!==uid)return err("Você não pode mover todos os objetos selecionados.",403);
   if(!box({...o,x:v.x,y:v.y}))return err("Posição fora do quadro.");
   changes.push([o,v]);
  }
  const byId=new Map(changes.map(([o,v])=>[o.id,v]));
  for(const [o,v] of changes)if(o.grupo){
   const dx=v.x-o.x,dy=v.y-o.y;
   if(r.board.some(n=>n.grupo===o.grupo&&(!byId.has(n.id)||Math.abs(byId.get(n.id).x-n.x-dx)>1e-8||Math.abs(byId.get(n.id).y-n.y-dy)>1e-8)))return err("Mova o grupo completo sem alterar sua geometria.",409);
  }
  for(const [o,v] of changes){o.x=v.x;o.y=v.y;o.rev++;}
  r.boardVer++;return null;
 }
 // Template insertion is all-or-nothing. The server allocates IDs and validates
 // local indices, so connectors can only reference nodes in the new template.
 if(acao==="fluxo_modelo"){
  const itens=d.itens;if(!Array.isArray(itens)||!itens.length||itens.length>50)return err("Modelo inválido.");
  if(r.board.length+itens.length>250)return err("Quadro cheio.",409);
  const ids=itens.map(()=>randomUUID()),created=[];
  for(let i=0;i<itens.length;i++){
   const v=itens[i];if(!v||!color(v.cor)||!label(v.texto))return err("Modelo inválido.");
   let item;
   if(shapes.has(v.tipo)&&v.tipo!=="imagem"&&box(v))item={tipo:v.tipo,x:v.x,y:v.y,w:v.w,h:v.h};
   else if(v.tipo==="conector"&&Number.isInteger(v.de)&&Number.isInteger(v.para)&&v.de!==v.para&&shapes.has(itens[v.de]?.tipo)&&shapes.has(itens[v.para]?.tipo))item={tipo:v.tipo,de:ids[v.de],para:ids[v.para]};
   else return err("Forma ou conexão inválida.");
   const props=propriedades(v);if(!props)return err("Propriedades inválidas.");
   created.push({...item,...props,id:ids[i],rev:1,autor:uid,cor:v.cor,texto:v.texto});
  }
  r.board.push(...created);r.boardVer++;return null;
 }
 if(acao==="fluxo_criar"){
  if(r.board.length>=250)return err("Quadro cheio.",409);
  if(!color(d.cor)||!label(d.texto))return err("Cor ou texto inválido.");
  let item;
  if(shapes.has(d.tipo)&&box(d)){item={tipo:d.tipo,x:d.x,y:d.y,w:d.w,h:d.h};if(d.tipo==="imagem"){if(!validarImagemQuadro(d.jpeg))return err("Imagem inválida ou acima do limite.",422);if(!rotation(d.rotacao??0))return err("Rotação inválida.");item.rotacao=d.rotacao??0;item.jpeg=d.jpeg;if(!imageBudget([...r.board,item]))return err("Limite de imagens do quadro atingido.",413);}}
  else if(d.tipo==="conector"&&d.de!==d.para&&node(d.de)&&node(d.para))item={tipo:d.tipo,de:d.de,para:d.para};
  else return err("Forma ou conexão inválida.");
  const props=propriedades(d);if(!props)return err("Propriedades inválidas.");
  r.board.push({...item,...props,id:randomUUID(),rev:1,autor:uid,cor:d.cor,texto:d.texto});r.boardVer++;return null;
 }
 const o=get(d.id);
 if(!o)return err("Objeto não encontrado.",409);
 if(!host&&o.autor!==uid)return err("Apenas o autor ou organizador pode editar.",403);
 if(d.rev!==o.rev)return err("Objeto atualizado por outro participante. Selecione novamente.",409);
 if(acao==="fluxo_excluir"){
  if(o.grupo)return err("Desagrupe os blocos antes de excluir.",409);
  if(!host&&r.board.some(v=>v.tipo==="conector"&&(v.de===o.id||v.para===o.id)&&v.autor!==uid))return err("Uma conexão pertence a outro participante.",403);
  r.board=r.board.filter(v=>v.id!==o.id&&!(v.tipo==="conector"&&(v.de===o.id||v.para===o.id)));r.boardVer++;return null;
 }
 if(acao!=="fluxo_editar"||(!shapes.has(o.tipo)&&o.tipo!=="conector")||!color(d.cor)||!label(d.texto))return err("Edição inválida.");
 if(o.grupo&&shapes.has(o.tipo)&&(d.x!==o.x||d.y!==o.y||d.w!==o.w||d.h!==o.h))return err("Desagrupe ou mova o grupo completo antes de alterar a geometria.",409);
 const props=propriedades(d,o);if(!props)return err("Propriedades inválidas.");if(o.tipo==="imagem"&&!rotation(d.rotacao??o.rotacao??0))return err("Rotação inválida.");
 if(shapes.has(o.tipo)){if(!box(d))return err("Posição inválida.");Object.assign(o,{x:d.x,y:d.y,w:d.w,h:d.h});}
 if(o.tipo==="imagem")o.rotacao=d.rotacao??o.rotacao??0;Object.assign(o,props,{cor:d.cor,texto:d.texto,rev:o.rev+1});r.boardVer++;return null;
}

export function estadoCompartilhamentoQuadro(r){return {uid:r.boardShareUid??null,versao:r.boardShareVersion||0};}
export function alterarCompartilhamentoQuadro(r,uid,host,acao){
 const current=r.boardShareUid??null;
 if(acao==="quadro_compartilhar"){if(current!==null&&current!==uid)return {erro:"Outro participante já está compartilhando o quadro.",status:409};if(current===uid)return null;r.boardShareUid=uid;}
 else if(acao==="quadro_parar_compartilhamento"){if(current===null)return null;if(current!==uid&&!host)return {erro:"Somente quem compartilha ou o organizador pode parar.",status:403};r.boardShareUid=null;}
 else return {erro:"Ação inválida.",status:400};
 r.boardShareVersion=(r.boardShareVersion||0)+1;return null;
}
// Index capsule bounds once per gesture, not once per ink stroke.
export function prepareEraser(path,radius,H=550,padding=1.5){
 const W=1000,R=radius+padding,brush=path.map(p=>[p[0]*W,p[1]*H]),segments=[],seen=new Set();
 for(let i=0;i<brush.length;i++){
  const a=brush[Math.max(0,i-1)],b=brush[i],ak=a.join(","),bk=b.join(","),key=ak<bk?ak+";"+bk:bk+";"+ak;
  if(seen.has(key))continue;seen.add(key);
  segments.push({a,b,x0:Math.min(a[0],b[0])-R,x1:Math.max(a[0],b[0])+R,y0:Math.min(a[1],b[1])-R,y1:Math.max(a[1],b[1])+R});
 }
 function build(items){
  if(!items.length)return null;
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
  for(const s of items){x0=Math.min(x0,s.x0);y0=Math.min(y0,s.y0);x1=Math.max(x1,s.x1);y1=Math.max(y1,s.y1);}
  const node={x0,y0,x1,y1};
  if(items.length<=8){node.items=items;return node;}
  const axis=x1-x0>=y1-y0?"x":"y";
  items.sort((a,b)=>a[axis+"0"]+a[axis+"1"]-b[axis+"0"]-b[axis+"1"]);
  const mid=items.length>>1;node.left=build(items.slice(0,mid));node.right=build(items.slice(mid));return node;
 }
 return build(segments);
}
export function eraseStroke(points,path,radius,index=prepareEraser(path,radius),H=550,padding=1.5){
 const W=1000,eps=1e-9,R=radius+padding,xy=p=>[p[0]*W,p[1]*H];
 const overlaps=(s,x0,y0,x1,y1)=>s&&x1>=s.x0&&x0<=s.x1&&y1>=s.y0&&y0<=s.y1;
 const strokeBounds=points.reduce((b,p)=>[Math.min(b[0],p[0]*W),Math.min(b[1],p[1]*H),Math.max(b[2],p[0]*W),Math.max(b[3],p[1]*H)],[Infinity,Infinity,-Infinity,-Infinity]);
 if(!overlaps(index,...strokeBounds))return null;
 const pieces=[];let run=[],changed=false;
 const same=(a,b)=>Math.abs(a[0]-b[0])<eps&&Math.abs(a[1]-b[1])<eps;
 const flush=()=>{if(run.length>=2){for(let i=0;i<run.length-1;i+=19999)pieces.push(run.slice(i,i+20000));}run=[];};
 for(let i=1;i<points.length;i++){
  const a=xy(points[i-1]),b=xy(points[i]),dx=b[0]-a[0],dy=b[1]-a[1],dd=dx*dx+dy*dy,intervals=[];
  const add=(lo,hi)=>{lo=Math.max(0,lo);hi=Math.min(1,hi);if(hi-lo>eps)intervals.push([lo,hi]);};
  const x0=Math.min(a[0],b[0]),y0=Math.min(a[1],b[1]),x1=Math.max(a[0],b[0]),y1=Math.max(a[1],b[1]),stack=[index];
  let fullyCovered=false;
  while(stack.length&&!fullyCovered){
   const node=stack.pop();if(!overlaps(node,x0,y0,x1,y1))continue;
   if(!node.items){stack.push(node.left,node.right);continue;}
   for(const s of node.items){
   if(!overlaps(s,x0,y0,x1,y1))continue;
   // A capsule is convex: when both endpoints are inside, the entire
   // segment is erased. Avoid visiting other coincident brush segments.
   const ux0=s.b[0]-s.a[0],uy0=s.b[1]-s.a[1],length2=ux0*ux0+uy0*uy0;
   const inside=p=>{const t=Math.max(0,Math.min(1,((p[0]-s.a[0])*ux0+(p[1]-s.a[1])*uy0)/(length2||1)));return (p[0]-s.a[0]-t*ux0)**2+(p[1]-s.a[1]-t*uy0)**2<R*R;};
   if(inside(a)&&inside(b)){intervals.length=0;intervals.push([0,1]);fullyCovered=true;break;}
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
  }
  const point=t=>[Math.max(0,Math.min(1,(a[0]+dx*t)/W)),Math.max(0,Math.min(1,(a[1]+dy*t)/H))];
  const keep=(lo,hi)=>{if(hi-lo<=eps)return;const first=point(lo),last=point(hi);if(run.length&&!same(run.at(-1),first))flush();if(!run.length)run.push(first);run.push(last);};
  if(!intervals.length){keep(0,1);continue;}
  changed=true;intervals.sort((x,y)=>x[0]-y[0]);let end=0;for(const [lo,hi] of intervals){if(lo>end+eps)keep(end,lo);if(hi>end){flush();end=hi;}}if(end<1-eps)keep(end,1);
 }
 flush();return changed?pieces:null;
}
export const boardActions=new Set(["fluxo_criar","fluxo_editar","fluxo_excluir","fluxo_organizar","fluxo_modelo","fluxo_estrutura","desenhar","limpar_quadro","quadro_apagar","quadro_borracha","quadro_undo","quadro_redo","quadro_importar","quadro_colar","quadro_excluir_selecao"]);
const MAX_HISTORY_BYTES=4*1024*1024,MAX_HISTORY_STEPS=20,MAX_STROKE_POINTS=20000,MAX_ERASER_POINTS=20000,MAX_BOARD_POINTS=50000;
const pointCount=items=>items.reduce((n,o)=>n+(o.tipo==="traco"?o.pontos.length:0),0);
export function boardHistoryState(r){return {undo:r.boardUndo?.at(-1)?.uid??null,redo:r.boardRedo?.at(-1)?.uid??null};}
function trimHistory(r){
 const stacks=[r.boardUndo,r.boardRedo];
 for(const s of stacks)while(s.length>MAX_HISTORY_STEPS)s.shift();
 let size=stacks.flat().reduce((n,e)=>n+e.snapshot.length*2,0);
 while(size>MAX_HISTORY_BYTES){const s=r.boardUndo.length?r.boardUndo:r.boardRedo;size-=s.shift().snapshot.length*2;}
}
export function alterarQuadro(r,uid,host,acao,d){
 const err=(erro,status=400)=>({erro,status});
 r.boardUndo??=[];r.boardRedo??=[];
 if(acao==="quadro_undo"||acao==="quadro_redo"){
  if(d.boardVer!==r.boardVer)return err("Quadro atualizado. Tente novamente.",409);
  const from=acao==="quadro_undo"?r.boardUndo:r.boardRedo,to=acao==="quadro_undo"?r.boardRedo:r.boardUndo,last=from.at(-1);
  if(!last||last.uid!==uid)return err("Somente o autor da alteração mais recente pode desfazê-la ou refazê-la.",409);
  const current=JSON.stringify(r.board),restored=JSON.parse(last.snapshot);
  from.pop();to.push({uid,snapshot:current});
  r.boardVer++;r.board=restored.map(o=>o.id?{...o,rev:r.boardVer}:o);trimHistory(r);return null;
 }
 if(!boardActions.has(acao))return err("Ação inválida.");
 const before=JSON.stringify(r.board),version=r.boardVer;
 if(acao==="desenhar"){
  const pts=d.pontos;
  if(!Array.isArray(pts)||pts.length<2||pts.length>MAX_STROKE_POINTS||pts.some(v=>!Array.isArray(v)||v.length!==2||v.some(n=>!num(n)||n<0||n>1))||!color(d.cor)||r.board.length>=250)return err("Traço inválido ou quadro cheio.");
  if(pointCount(r.board)+pts.length>MAX_BOARD_POINTS)return err("Limite de pontos do quadro atingido.",409);
  r.board.push({id:randomUUID(),autor:uid,rev:1,tipo:"traco",pontos:pts.map(p=>[...p]),cor:d.cor});r.boardVer++;
 }else if(acao==="limpar_quadro"){
  if(!host)return err("Somente o organizador limpa o quadro.",403);
  if(r.board.length){r.board=[];r.boardVer++;}
 }else if(acao==="quadro_excluir_selecao"){
  if(d.boardVer!==r.boardVer)return err("Quadro atualizado. Tente novamente.",409);
  if(!Array.isArray(d.itens)||!d.itens.length||d.itens.length>250||new Set(d.itens.map(v=>v?.id)).size!==d.itens.length)return err("Seleção inválida.");
  const ids=new Set();for(const v of d.itens){const o=v&&r.board.find(o=>o.id===v.id&&o.rev===v.rev);if(!o)return err("Seleção desatualizada.",409);if(!host&&o.autor!==uid)return err("Apenas o autor ou organizador pode excluir.",403);ids.add(o.id);}
  const groups=new Set(r.board.filter(o=>ids.has(o.id)&&o.grupo).map(o=>o.grupo));if(r.board.some(o=>o.grupo&&groups.has(o.grupo)&&!ids.has(o.id)))return err("Selecione todo o grupo.",409);
  for(const o of r.board)if(o.tipo==="conector"&&(ids.has(o.de)||ids.has(o.para))){if(!host&&o.autor!==uid)return err("Uma conexão pertence a outro participante.",403);ids.add(o.id);}
  r.board=r.board.filter(o=>!ids.has(o.id));r.boardVer++;
 }else if(acao==="quadro_importar"||acao==="quadro_colar"){
  if(acao==="quadro_importar"&&!host)return err("Somente o organizador importa quadros.",403);
  if(d.boardVer!==r.boardVer)return err("Quadro atualizado. Tente novamente.",409);
  const archive=d.arquivo,itens=archive?.itens;
  if(archive?.format!=="zen-whiteboard"||archive.version!==1||!Array.isArray(itens)||!itens.length||itens.length>(acao==="quadro_colar"?50:250)||JSON.stringify(archive).length>1024*1024)return err("Arquivo de quadro inválido ou muito grande.");
  if(r.board.length+itens.length>250)return err("Quadro cheio. Libere espaço antes de importar.",409);
  const ids=itens.map(()=>randomUUID()),groups=new Map(),created=[];
  for(let i=0;i<itens.length;i++){
   const v=itens[i];if(!v||!color(v.cor))return err("Cor inválida no arquivo.");
   let item={id:ids[i],autor:uid,rev:1,tipo:v.tipo,cor:v.cor};
   if(v.tipo==="traco"){
    const pts=v.pontos;if(!Array.isArray(pts)||pts.length<2||pts.length>MAX_STROKE_POINTS||pts.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!num(n)||n<0||n>1)))return err("Traço inválido no arquivo.");
    item.pontos=pts.map(p=>[...p]);
   }else{
    const props=propriedades(v);if(!props||!label(v.texto))return err("Propriedades inválidas no arquivo.");
    Object.assign(item,props,{texto:v.texto});
    if(shapes.has(v.tipo)&&box(v)){
     Object.assign(item,{x:v.x,y:v.y,w:v.w,h:v.h});if(v.tipo==="imagem"){if(!validarImagemQuadro(v.jpeg))return err("Imagem inválida no arquivo.");if(!rotation(v.rotacao??0))return err("Rotação inválida no arquivo.");item.rotacao=v.rotacao??0;item.jpeg=v.jpeg;}
     if(v.grupo!==undefined){
      if(!Number.isInteger(v.grupo)||v.grupo<0||v.grupo>=250)return err("Grupo inválido.");
      if(!groups.has(v.grupo))groups.set(v.grupo,{id:randomUUID(),count:0});
      const g=groups.get(v.grupo);g.count++;item.grupo=g.id;
     }
    }else if(v.tipo==="conector"&&Number.isInteger(v.de)&&Number.isInteger(v.para)&&v.de!==v.para&&shapes.has(itens[v.de]?.tipo)&&shapes.has(itens[v.para]?.tipo)&&v.grupo===undefined){item.de=ids[v.de];item.para=ids[v.para];}
    else return err("Forma ou conexão inválida no arquivo.");
   }
   created.push(item);
  }
  if([...groups.values()].some(g=>g.count<2))return err("Grupo incompleto.");if(!imageBudget([...r.board,...created]))return err("Limite de imagens do quadro atingido.",413);
  if(pointCount(r.board)+pointCount(created)>MAX_BOARD_POINTS)return err("Limite de pontos do quadro atingido.",409);
  r.board.push(...created);r.boardVer++;
 }else if(acao==="quadro_borracha"){
  if(d.boardVer!==r.boardVer)return err("Quadro atualizado. Tente novamente.",409);
  const path=d.caminho,radius=d.raio;
  if(!Array.isArray(path)||!path.length||path.length>MAX_ERASER_POINTS||path.some(p=>!Array.isArray(p)||p.length!==2||p.some(n=>!num(n)||n<0||n>1))||!num(radius)||radius<4||radius>40)return err("Borracha inválida.");
  const index=prepareEraser(path,radius),next=[];let changed=false;
  for(const o of r.board){
   if(o.tipo!=="traco"||(!host&&o.autor!==uid)){next.push(o);continue;}
   const parts=eraseStroke(o.pontos,path,radius,index);if(parts===null){next.push(o);continue;}
   changed=true;if(next.length+parts.length>250)return err("Limite de elementos atingido. Libere espaço no quadro.",409);for(let i=0;i<parts.length;i++)next.push({...o,id:i===0?o.id:randomUUID(),rev:i===0?o.rev+1:1,pontos:parts[i]});
  }
  if(next.length>250)return err("Limite de elementos atingido. Apague traços completos ou libere espaço.",409);
  if(pointCount(next)>MAX_BOARD_POINTS)return err("Limite de pontos do quadro atingido.",409);
  if(changed){r.board=next;r.boardVer++;}
 }else if(acao==="quadro_apagar"){
  if(d.boardVer!==r.boardVer)return err("Quadro atualizado. Tente novamente.",409);
  const o=r.board.find(v=>v.id===d.id&&v.rev===d.rev);
  if(!o)return err("Objeto atualizado ou inexistente.",409);
  if(!host&&o.autor!==uid)return err("Apenas o autor ou organizador pode apagar.",403);
  if(o.grupo)return err("Desagrupe os blocos antes de apagar.",409);
  if(!host&&r.board.some(v=>v.tipo==="conector"&&(v.de===o.id||v.para===o.id)&&v.autor!==uid))return err("Uma conexão pertence a outro participante.",403);
  r.board=r.board.filter(v=>v.id!==o.id&&!(v.tipo==="conector"&&(v.de===o.id||v.para===o.id)));r.boardVer++;
 }else{
  const error=alterarFluxo(r,uid,host,acao,d);if(error)return error;
 }
 if(r.boardVer!==version){r.boardRedo.length=0;r.boardUndo.push({uid,snapshot:before});trimHistory(r);}
 return null;
}

export function arquivarQuadro(board){
 const ids=new Map(board.map((o,i)=>[o.id,i])),groups=new Map();
 return {format:"zen-whiteboard",version:1,itens:board.map(o=>{
  if(Array.isArray(o.pontos))return {tipo:"traco",cor:o.cor,pontos:o.pontos.map(p=>[...p])};
  const v={tipo:o.tipo,cor:o.cor,texto:o.texto||""};if(o.tipo==="imagem"){v.jpeg=o.jpeg;v.rotacao=o.rotacao??0;}
  for(const k of ["corTexto","preenchimento","fonte","familiaFonte","fonteAuto","negrito","alinhamento","borda","auto"])if(o[k]!==undefined)v[k]=o[k];
  if(o.tipo==="conector"){v.de=ids.get(o.de);v.para=ids.get(o.para);}
  else{Object.assign(v,{x:o.x,y:o.y,w:o.w,h:o.h});if(o.grupo){if(!groups.has(o.grupo))groups.set(o.grupo,groups.size);v.grupo=groups.get(o.grupo);}}
  return v;
 })};
}
export const acoesBibliotecaQuadro=new Set(["quadro_bib_listar","quadro_bib_salvar","quadro_bib_abrir","quadro_bib_excluir","quadro_bib_acesso"]);
export async function bibliotecaQuadro(banco,r,uid,host,acao,d,ativo=()=>true){
 const err=(erro,status=400)=>({erro,status});
 if(!host)return err("Somente o organizador utiliza a biblioteca nesta reunião.",403);
 const perfil=await perfilCorporativo(banco,uid),setor=setorValido(perfil?.setor)?perfil.setor:null;
 if(!ativo())return err("Sua presença na reunião expirou.",409);
 const metadata=row=>({id:row.id,titulo:row.titulo,setor:row.setor??null,proprio:Number(row.owner_id)===uid,objetos:Number(row.objetos),tamanho:Number(row.tamanho),criado:Number(row.criado)});
 if(acao==="quadro_bib_listar"){
  const own=await banco.consultar("SELECT id,owner_id,titulo,setor,objetos,tamanho,criado FROM core_meet_quadro_salvo WHERE owner_id=? ORDER BY criado DESC",[uid]);
  const shared=setor?await banco.consultar("SELECT id,owner_id,titulo,setor,objetos,tamanho,criado FROM core_meet_quadro_salvo WHERE setor=? AND owner_id<>? ORDER BY criado DESC LIMIT 100",[setor,uid]):[];
  const direct=await acessosIndividuais(banco,"quadro",uid);
  return {registros:combinarBiblioteca(own,shared,direct).map(x=>({...metadata(x),individual:!!x.individual,porSetor:!!x.porSetor})),setor,limite:20};
 }
 if(acao==="quadro_bib_salvar"){
  const titulo=typeof d.titulo==="string"?d.titulo.trim():"";
  if(!titulo||titulo.length>100||!["privado","setor"].includes(d.acesso))return err("Nome ou acesso inválido.");
  if(d.acesso==="setor"&&!setor)return err("Seu perfil não possui setor válido.",403);
  if(d.boardVer!==r.boardVer)return err("Quadro atualizado. Confira e tente novamente.",409);
  if(!r.board.length||r.board.length>250)return err("Quadro vazio ou acima do limite.");
  const archive=arquivarQuadro(r.board),conteudo=JSON.stringify(archive),tamanho=Buffer.byteLength(conteudo,"utf8");
  if(tamanho>262144)return err("Quadro acima de 256 KiB.",413);
  const id=randomUUID(),criado=Date.now(),visibility=d.acesso==="setor"?setor:null;
  for(let i=0;i<3;i++){
   const rows=await banco.consultar("SELECT slot FROM core_meet_quadro_salvo WHERE owner_id=?",[uid]),used=new Set(rows.map(x=>Number(x.slot)));
   const slot=Array.from({length:20},(_,j)=>j+1).find(j=>!used.has(j));
   if(!slot)return err("Limite de 20 quadros salvos. Exclua uma cópia antes de salvar.",409);
   if(!ativo())return err("Sua presença na reunião expirou.",409);
   const result=await banco.executar("INSERT INTO core_meet_quadro_salvo(id,owner_id,slot,titulo,setor,conteudo,tamanho,objetos,criado) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,slot) DO NOTHING",[id,uid,slot,titulo,visibility,conteudo,tamanho,archive.itens.length,criado]);
   if(result.alterados===1)return {id};
  }
  return err("Biblioteca ocupada. Tente novamente.",409);
 }
 if(typeof d.id!=="string"||!/^[0-9a-f-]{36}$/.test(d.id))return err("Quadro indisponível.",404);
 const row=await banco.um("SELECT a.id,a.owner_id,a.setor,a.conteudo FROM core_meet_quadro_salvo a JOIN auth_user u ON u.id=? AND u.is_active=1 AND u.senha_provisoria=0 WHERE a.id=? AND (a.owner_id=? OR (a.setor=? AND EXISTS (SELECT 1 FROM core_corp_perfil p WHERE p.usuario_id=u.id AND p.setor=a.setor)) OR EXISTS (SELECT 1 FROM core_meet_quadro_acesso g WHERE g.item_id=a.id AND g.usuario_id=u.id))",[uid,d.id,uid,setor]);
 if(!row)return err("Quadro indisponível.",404);
 if(!ativo())return err("Sua presença na reunião expirou.",409);
 if(acao==="quadro_bib_abrir"){
  if(d.confirmar!==true)return err("Confirme a publicação de uma cópia para a reunião.",400);
  let arquivo;try{arquivo=JSON.parse(row.conteudo);}catch{return err("Arquivo salvo inválido.",409);}
  const error=alterarQuadro(r,uid,host,"quadro_importar",{arquivo,boardVer:d.boardVer});
  return error||{aberto:true};
 }
 if(Number(row.owner_id)!==uid)return err("Somente o proprietário modifica o acesso ou exclui.",403);
 if(acao==="quadro_bib_excluir"){
  const result=await banco.executar("DELETE FROM core_meet_quadro_salvo WHERE id=? AND owner_id=?",[d.id,uid]);return result.alterados===1?{excluido:true}:err("Quadro indisponível.",404);
 }
 if(acao==="quadro_bib_acesso"){
  if(!["privado","setor"].includes(d.acesso))return err("Acesso inválido.");
  if(d.acesso==="setor"&&!setor)return err("Seu perfil não possui setor válido.",403);
  const result=await banco.executar("UPDATE core_meet_quadro_salvo SET setor=? WHERE id=? AND owner_id=?",[d.acesso==="setor"?setor:null,d.id,uid]);return result.alterados===1?{atualizado:true}:err("Quadro indisponível.",404);
 }
 return err("Ação inválida.");
}
