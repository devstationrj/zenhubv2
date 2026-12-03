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

/* Delegation is tied to presence, not just the account. */
export function presenterControl(r){
 const lease=r.presenterLease,p=lease&&r.presentes.get(lease.uid);
 if(lease&&(!p||p.externo||p.instancia!==lease.instancia)){
  r.presenterLease=null;bumpPresenter(r);
 }
 const pending=r.presenterPending,owner=r.presentes.get(r.host);
 if(pending&&(pending.expira<=Date.now()||!owner||owner.instancia!==pending.hostInstancia||!r.presenterLease||r.presenterLease.uid!==pending.uid||r.anotDocumento!==pending.documento||r.apresentacao?.id!==pending.pagina)){
  bumpPresenter(r);r.presenterNotice="Solicitação de página expirou ou ficou indisponível.";
 }
 return {uid:r.presenterLease?.uid??r.host,versao:r.presenterVer||0,pendente:r.presenterPending?{id:r.presenterPending.id,indice:r.presenterPending.indice,documento:r.presenterPending.documento,uid:r.presenterPending.uid,expira:r.presenterPending.expira}:null,aviso:r.presenterNotice||null};
}
export function bumpPresenter(r){r.presenterVer=(r.presenterVer||0)+1;r.presenterPending=null;r.presenterNotice=null;}
export function resetPresenterControl(r){r.presenterLease=null;bumpPresenter(r);}
export function alterarControlePresenter(r,uid,host,acao,d,uuid){
 const err=(erro,status=400)=>({erro,status}),control=presenterControl(r);
 if(d.versao!==control.versao)return err("Controle atualizado. Tente novamente.",409);
 if(acao==="presenter_controle"){
  if(!host&&!(control.uid===uid&&d.usuario===r.host))return err("Somente o organizador delega o controle.",403);
  if(d.usuario===r.host){resetPresenterControl(r);return null;}
  if(!r.apresentacao&&!r.slides?.length)return err("Inicie uma apresentação primeiro.",409);
  const p=r.presentes.get(d.usuario);
  if(!Number.isSafeInteger(d.usuario)||d.usuario<=0||!p||p.externo)return err("Participante interno indisponível.",403);
  r.presenterLease={uid:p.id,instancia:p.instancia};bumpPresenter(r);return null;
 }
 if(acao!=="presenter_pagina_cache"||control.uid!==uid)return err("Você não controla a apresentação.",403);
 if(r.apresentacao){
  if(d.documento!==r.anotDocumento||d.pagina!==r.apresentacao.id)return err("A página mudou. Tente novamente.",409);
  const page=biblioteca(r).get(r.anotDocumento)?.paginas.get(d.indice);
  if(!Number.isInteger(d.indice)||!page)return err("Página não disponível no cache.",409);
  const nova={...page,id:uuid()};biblioteca(r).get(r.anotDocumento).paginas.set(d.indice,nova);
  r.apresentacao=nova;r.anotVersao=(r.anotVersao||0)+1;r.anotLaser=null;
 }else{
  if(d.documento!==null||d.pagina!==r.slide||!Number.isInteger(d.indice)||d.indice<0||d.indice>=r.slides.length)return err("Slide atualizado ou indisponível.",409);
  r.slide=d.indice;
 }
 bumpPresenter(r);return null;
}

export function alterarPaginaSobDemanda(r,uid,host,acao,d,uuid,validarPagina){
 const err=(erro,status=400)=>({erro,status}),control=presenterControl(r),a=r.apresentacao;
 if(d.versao!==control.versao)return err("Controle atualizado. Tente novamente.",409);
 if(acao==="presenter_pedir_pagina"){
  if(host||control.uid!==uid||!r.presenterLease)return err("Somente o apresentador delegado pode solicitar uma página.",403);
  if(!a||d.documento!==r.anotDocumento||d.pagina!==a.id||!Number.isInteger(d.indice)||d.indice<0||d.indice>=a.total)return err("Página ou documento indisponível.",409);
  if(r.presenterPending)return err("Já existe uma página solicitada. Aguarde ou cancele.",409);
  const owner=r.presentes.get(r.host);
  if(!owner)return err("O organizador precisa estar conectado com o arquivo original.",409);
  if(biblioteca(r).get(r.anotDocumento)?.paginas.has(d.indice))return alterarControlePresenter(r,uid,host,"presenter_pagina_cache",d,uuid);
  bumpPresenter(r);r.presenterPending={id:uuid(),uid,documento:r.anotDocumento,pagina:a.id,indice:d.indice,hostInstancia:owner.instancia,expira:Date.now()+30000};
  return null;
 }
 const p=r.presenterPending;
 if(!p||d.pedido!==p.id)return err("Solicitação encerrada ou atualizada.",409);
 if(acao==="presenter_cancelar_pagina"){
  if(!host&&control.uid!==uid)return err("Sem permissão para cancelar.",403);
  bumpPresenter(r);r.presenterNotice="Solicitação de página cancelada.";return null;
 }
 if(!host||r.presentes.get(r.host)?.instancia!==p.hostInstancia)return err("Somente o navegador do organizador pode responder.",403);
 if(acao==="presenter_falhar_pagina"){bumpPresenter(r);r.presenterNotice="O arquivo ou a página não está disponível no navegador do organizador.";return null;}
 if(acao!=="presenter_entregar_pagina")return err("Ação inválida.");
 const page=validarPagina(d);
 if(!page||!a||page.nome!==a.nome||page.total!==a.total||page.indice!==p.indice||d.documento!==p.documento)return err("Página divergente da solicitação.",422);
 const nova={...page,id:uuid()};
 if(!guardarPagina(r,p.documento,nova))return err("Biblioteca temporária cheia.",409);
 r.apresentacao=nova;r.anotVersao=(r.anotVersao||0)+1;r.anotLaser=null;bumpPresenter(r);return null;
}
