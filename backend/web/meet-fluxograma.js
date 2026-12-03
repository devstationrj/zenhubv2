import {randomUUID} from "node:crypto";
const shapes=new Set(["processo","decisao","inicio","dados","texto","postit"]),color=v=>typeof v==="string"&&/^#[0-9a-f]{6}$/i.test(v),num=v=>typeof v==="number"&&Number.isFinite(v),label=v=>typeof v==="string"&&v.length<=160;
const box=d=>[d.x,d.y,d.w,d.h].every(num)&&d.x>=0&&d.y>=0&&d.w>=.025&&d.h>=.035&&d.x+d.w<=1.000000001&&d.y+d.h<=1.000000001;
function propriedades(d,old={}){
 const p={corTexto:d.corTexto??old.corTexto??d.cor,preenchimento:d.preenchimento??old.preenchimento??"#ffffff",fonte:d.fonte??old.fonte??15,negrito:d.negrito??old.negrito??false,alinhamento:d.alinhamento??old.alinhamento??"center",borda:d.borda??old.borda??2.5,auto:d.auto??old.auto??true};
 if(!color(p.corTexto)||!color(p.preenchimento)||!num(p.fonte)||p.fonte<10||p.fonte>40||typeof p.negrito!=="boolean"||!["left","center","right"].includes(p.alinhamento)||!num(p.borda)||p.borda<1||p.borda>8||typeof p.auto!=="boolean")return null;
 return p;
}
export function alterarFluxo(r,uid,host,acao,d){
 const err=(erro,status=400)=>({erro,status});
 const get=id=>typeof id==="string"&&/^[0-9a-f-]{36}$/.test(id)?r.board.find(o=>o.id===id):null,node=id=>{const o=get(id);return o&&shapes.has(o.tipo)?o:null;};
 // Atomic edit of positions. All objects must still have the expected revision.
 if(acao==="fluxo_organizar"){
  if(!Array.isArray(d.itens)||!d.itens.length||d.itens.length>50||new Set(d.itens.map(x=>x?.id)).size!==d.itens.length)return err("Seleção inválida.");
  const changes=[];
  for(const v of d.itens){const o=v&&node(v.id);if(!o||o.rev!==v.rev)return err("Seleção desatualizada. Selecione novamente.",409);
   if(!host&&o.autor!==uid)return err("Você não pode mover todos os objetos selecionados.",403);
   if(!box({...o,x:v.x,y:v.y}))return err("Posição fora do quadro.");
   changes.push([o,v]);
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
   if(shapes.has(v.tipo)&&box(v))item={tipo:v.tipo,x:v.x,y:v.y,w:v.w,h:v.h};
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
  if(shapes.has(d.tipo)&&box(d))item={tipo:d.tipo,x:d.x,y:d.y,w:d.w,h:d.h};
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
  r.board=r.board.filter(v=>v.id!==o.id&&!(v.tipo==="conector"&&(v.de===o.id||v.para===o.id)));r.boardVer++;return null;
 }
 if(acao!=="fluxo_editar"||!color(d.cor)||!label(d.texto))return err("Edição inválida.");
 const props=propriedades(d,o);if(!props)return err("Propriedades inválidas.");
 if(shapes.has(o.tipo)){if(!box(d))return err("Posição inválida.");Object.assign(o,{x:d.x,y:d.y,w:d.w,h:d.h});}
 Object.assign(o,props,{cor:d.cor,texto:d.texto,rev:o.rev+1});r.boardVer++;return null;
}
