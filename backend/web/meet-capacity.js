// Conservative per-process pilot budgets, not proven service capacity.
export function criarCapacidadeMeet(salas,{sfu=false,maxSalas,maxPresentes}={}){
 const bounded=(value,fallback)=>Number.isInteger(value)&&value>=1&&value<=fallback?value:fallback;
 const limites={salas:bounded(maxSalas,12),presentes:bounded(maxPresentes,sfu?80:36),porOrganizador:3};
 const reservas=new Map();
 const total=()=>{let n=0;for(const r of salas.values())n+=r.presentes.size;return n;};
 const vagasSala=()=>salas.size+reservas.size<limites.salas;
 const reservar=(id,host)=>{
  if(!vagasSala()||reservas.has(id)||salas.has(id))return false;
  let n=0;for(const r of salas.values())if(r.host===host&&!r.encerrada&&r.tipo!=="particular"&&r.inicio<=Date.now())n++;
  for(const h of reservas.values())if(h===host)n++;
  if(n>=limites.porOrganizador)return false;
  reservas.set(id,host);return true;
 };
 return {limites,reservar,liberar:id=>reservas.delete(id),vagasSala,vagaPresenca:()=>total()<limites.presentes,estado(){
  let ativos=0,cacheBytes=0,draftBytes=0,sinais=0,signalBytes=0,quadros=0;
  for(const r of salas.values()){
   if(r.presentes.size)ativos++;
   for(const doc of r.biblioteca?.values()||[])for(const p of doc.paginas.values())cacheBytes+=p.bytes.length;
   // The current page can outlive eviction from the cache.
   if(r.apresentacao&&!r.biblioteca?.get(r.anotDocumento)?.paginas?.has(r.apresentacao.indice))cacheBytes+=r.apresentacao.bytes.length;
   draftBytes+=r.deckDraft?.bytes||0;quadros+=r.board?.length||0;
   for(const p of r.presentes.values()){sinais+=p.fila.length;signalBytes+=p.filaBytes??p.fila.reduce((n,x)=>n+JSON.stringify(x).length*2,0);}
  }
  return {limites,residentes:salas.size,reservadas:reservas.size,ativas:ativos,presentes:total(),cacheBytes,draftBytes,sinais,signalBytes,objetosQuadro:quadros};
 }};
}
