// Cache transitório de páginas já apresentadas. Nunca publica arquivos originais.
const MAX_BYTES=4*1024*1024, MAX_DOCS=8;
export function biblioteca(r){return r.biblioteca??=new Map();}
export function guardarPagina(r,documento,a){
 const docs=biblioteca(r);let doc=docs.get(documento);
 if(doc&&(doc.nome!==a.nome||doc.total!==a.total))return false;
 if(!doc&&docs.size>=MAX_DOCS)return false;
 const old=doc?.paginas.get(a.indice);
 let bytes=0;for(const d of docs.values())for(const p of d.paginas.values())bytes+=p.bytes.length;
 let excess=bytes-(old?.bytes.length||0)+a.bytes.length-MAX_BYTES;
 if(excess>0){for(const [id,d] of docs){for(const [i,p] of d.paginas){if(id===documento&&i===a.indice)continue;d.paginas.delete(i);excess-=p.bytes.length;if(excess<=0)break;}if(excess<=0)break;}}
 if(excess>0)return false;
 if(!doc){doc={nome:a.nome,total:a.total,paginas:new Map(),anotacoes:new Map(),permissao:false,criado:Date.now()};docs.set(documento,doc);}
 doc.paginas.set(a.indice,a);return true;
}
export function trocarDocumento(r,id){
 if(r.anotDocumento===id)return;
 const docs=biblioteca(r),anterior=docs.get(r.anotDocumento);
 if(anterior){anterior.anotacoes=r.anotPaginas||new Map();anterior.permissao=!!r.anotPermissao;anterior.autorizados=r.anotAutorizados||new Set();}
 const atual=docs.get(id);
 r.anotDocumento=id;r.anotPaginas=atual?.anotacoes||new Map();r.anotPermissao=atual?.permissao||false;r.anotAutorizados=atual?.autorizados||new Set();r.anotLaser=null;r.anotVersao=(r.anotVersao||0)+1;
}
export function paginasDisponiveis(r){const d=biblioteca(r).get(r.anotDocumento);return d?[...d.paginas].map(([indice,p])=>({indice,id:p.id})).sort((a,b)=>a.indice-b.indice):[];}
export function paginaDisponivel(r,id,uid){
 if(r.apresentacao?.id===id)return r.apresentacao;
 if(!r.navegacaoLivre||uid<0||!r.apresentacao)return null;
 return [...(biblioteca(r).get(r.anotDocumento)?.paginas.values()||[])].find(p=>p.id===id)||null;
}
