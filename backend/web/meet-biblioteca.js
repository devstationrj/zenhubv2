import {acessosIndividuais,combinarBiblioteca} from "./meet-library-acl.js";
import {perfilCorporativo,setorValido} from "../dominio/corporativo.js";
// Cache transitório de páginas já apresentadas. Nunca publica arquivos originais.
const MAX_BYTES=4*1024*1024, MAX_DOCS=8;
// Immutable metadata only, never image buffers.
const manifests=new WeakMap();
export function biblioteca(r){return r.biblioteca??=new Map();}
export function guardarPagina(r,documento,a){
 if(a.bytes.length>MAX_BYTES)return false;
 const docs=biblioteca(r);let doc=docs.get(documento);
 if(doc&&(doc.nome!==a.nome||doc.total!==a.total))return false;
 if(!doc&&docs.size>=MAX_DOCS)return false;
 const old=doc?.paginas.get(a.indice);
 let bytes=0;for(const d of docs.values())for(const p of d.paginas.values())bytes+=p.bytes.length;
 let excess=bytes-(old?.bytes.length||0)+a.bytes.length-MAX_BYTES;
 if(excess>0){for(const [id,d] of docs){for(const [i,p] of d.paginas){if(id===documento&&i===a.indice)continue;d.paginas.delete(i);manifests.delete(d.paginas);excess-=p.bytes.length;if(excess<=0)break;}if(excess<=0)break;}}
 if(excess>0)return false;
 if(!doc){doc={nome:a.nome,total:a.total,paginas:new Map(),anotacoes:new Map(),permissao:false,criado:Date.now()};docs.set(documento,doc);}
 doc.paginas.set(a.indice,a);manifests.delete(doc.paginas);return true;
}
export function trocarDocumento(r,id){
 if(r.anotDocumento===id)return;
 const docs=biblioteca(r),anterior=docs.get(r.anotDocumento);
 if(anterior){anterior.anotacoes=r.anotPaginas||new Map();anterior.permissao=!!r.anotPermissao;anterior.autorizados=r.anotAutorizados||new Set();}
 const atual=docs.get(id);
 r.anotDocumento=id;r.anotPaginas=atual?.anotacoes||new Map();r.anotPermissao=atual?.permissao||false;r.anotAutorizados=atual?.autorizados||new Set();r.anotLaser=null;r.anotVersao=(r.anotVersao||0)+1;
}
export function paginasDisponiveis(r){
 const d=biblioteca(r).get(r.anotDocumento);if(!d)return [];
 let result=manifests.get(d.paginas);
 if(!result){result=Object.freeze([...d.paginas].map(([indice,p])=>Object.freeze({indice,id:p.id})).sort((a,b)=>a.indice-b.indice));manifests.set(d.paginas,result);}
 return result;
}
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
  const nova={...page,id:uuid()},pages=biblioteca(r).get(r.anotDocumento).paginas;pages.set(d.indice,nova);manifests.delete(pages);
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

const DECK_BYTES=2*1024*1024,DECK_PAGES=30,DECK_SLOTS=5;
export const acoesDeck=new Set(["deck_listar","deck_iniciar","deck_pagina","deck_concluir","deck_cancelar","deck_abrir","deck_acesso","deck_excluir"]);
export function limparRascunhoDeck(r){
 const p=r.deckDraft;if(p&&(p.expira<=Date.now()||r.presentes.get(r.host)?.instancia!==p.instancia))r.deckDraft=null;
}
export async function bibliotecaDeck(banco,r,uid,host,acao,d,uuid,validarPagina,ativo=()=>true){
 const err=(erro,status=400)=>({erro,status});
 if(!host||uid!==r.host||!ativo())return err("Biblioteca disponível ao organizador interno.",403);
 limparRascunhoDeck(r);
 const perfil=await perfilCorporativo(banco,uid),setor=setorValido(perfil?.setor)?perfil.setor:null;
 if(!ativo())return err("Presença expirada.",409);
 const scope=()=>["privado","setor"].includes(d.acesso)&&(d.acesso!=="setor"||!!setor);
 const owner=r.presentes.get(uid),draft=r.deckDraft;
 const metadata=x=>({id:x.id,titulo:x.titulo,setor:x.setor??null,proprio:Number(x.owner_id)===uid,paginas:Number(x.paginas),tamanho:Number(x.tamanho),criado:Number(x.criado)});
 if(acao==="deck_listar"){
  const own=await banco.consultar("SELECT id,owner_id,titulo,setor,paginas,tamanho,criado FROM core_meet_deck_salvo WHERE owner_id=? ORDER BY criado DESC",[uid]);
  const shared=setor?await banco.consultar("SELECT id,owner_id,titulo,setor,paginas,tamanho,criado FROM core_meet_deck_salvo WHERE setor=? AND owner_id<>? ORDER BY criado DESC LIMIT 50",[setor,uid]):[];
  const direct=await acessosIndividuais(banco,"deck",uid);
  return {registros:combinarBiblioteca(own,shared,direct).map(x=>({...metadata(x),individual:!!x.individual,porSetor:!!x.porSetor})),setor,limite:DECK_SLOTS};
 }
 if(acao==="deck_iniciar"){
  const titulo=typeof d.titulo==="string"?d.titulo.trim():"";
  if(!titulo||titulo.length>100||!scope()||!Number.isInteger(d.total)||d.total<1||d.total>DECK_PAGES)return err("Título, acesso ou total inválido (até 30 páginas).");
  if(draft)return err("Já existe uma cópia sendo preparada.",409);
  if(!owner)return err("Entre novamente na sala.",409);
  r.deckDraft={id:uuid(),instancia:owner.instancia,titulo,total:d.total,acesso:d.acesso,setor,paginas:[],bytes:0,expira:Date.now()+300000,concluindo:false};
  return {id:r.deckDraft.id};
 }
 if(["deck_pagina","deck_concluir","deck_cancelar"].includes(acao)){
  if(!draft||draft.id!==d.id||draft.instancia!==owner?.instancia||draft.concluindo)return err("Envio indisponível ou concluindo.",409);
  if(acao==="deck_cancelar"){r.deckDraft=null;return {cancelado:true};}
  if(acao==="deck_pagina"){
   if(d.indice!==draft.paginas.length)return err("Envie as páginas em sequência.",409);
   const page=validarPagina({nome:draft.titulo,total:draft.total,indice:d.indice,jpeg:d.jpeg});
   if(!page)return err("Página inválida.",422);
   if(draft.bytes+page.bytes.length>DECK_BYTES)return err("Limite de 2 MiB atingido. Use um arquivo menor.",413);
   draft.paginas.push(d.jpeg);draft.bytes+=page.bytes.length;draft.expira=Date.now()+300000;return {recebidas:draft.paginas.length};
  }
  if(draft.paginas.length!==draft.total)return err("Ainda faltam páginas.",409);
  if(draft.acesso==="setor"&&(!setor||setor!==draft.setor))return err("Seu setor mudou. Reinicie a cópia.",403);
  draft.concluindo=true;
  try{
   const conteudo=JSON.stringify(draft.paginas),id=uuid();
   for(let i=0;i<3;i++){
    const slots=await banco.consultar("SELECT slot FROM core_meet_deck_salvo WHERE owner_id=?",[uid]),used=new Set(slots.map(x=>Number(x.slot)));
    const slot=Array.from({length:DECK_SLOTS},(_,j)=>j+1).find(j=>!used.has(j));
    if(!slot)return err("Limite de cinco apresentações. Exclua uma cópia antes de salvar.",409);
    if(!ativo()||r.deckDraft!==draft)return err("Envio cancelado.",409);
    const result=await banco.executar("INSERT INTO core_meet_deck_salvo(id,owner_id,slot,titulo,setor,conteudo,tamanho,paginas,criado) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,slot) DO NOTHING",[id,uid,slot,draft.titulo,draft.acesso==="setor"?setor:null,conteudo,draft.bytes,draft.total,Date.now()]);
    if(result.alterados===1){r.deckDraft=null;return {id};}
   }
   return err("Biblioteca ocupada. Tente novamente.",409);
  }finally{draft.concluindo=false;}
 }
 if(typeof d.id!=="string"||!/^[0-9a-f-]{36}$/.test(d.id))return err("Apresentação indisponível.",404);
 const row=await banco.um("SELECT a.id,a.owner_id,a.titulo,a.setor,a.paginas,a.tamanho,a.conteudo FROM core_meet_deck_salvo a JOIN auth_user u ON u.id=? AND u.is_active=1 AND u.senha_provisoria=0 WHERE a.id=? AND (a.owner_id=? OR (a.setor=? AND EXISTS (SELECT 1 FROM core_corp_perfil p WHERE p.usuario_id=u.id AND p.setor=a.setor)) OR EXISTS (SELECT 1 FROM core_meet_deck_acesso g WHERE g.item_id=a.id AND g.usuario_id=u.id))",[uid,d.id,uid,setor]);
 if(!row)return err("Apresentação indisponível.",404);
 if(!ativo())return err("Presença expirada.",409);
 if(acao==="deck_abrir"){
  if(d.confirmar!==true)return err("Confirme a publicação para a reunião.");
  const control=presenterControl(r);if(control.uid!==uid||d.versao!==control.versao)return err("Retome o controle e tente novamente.",409);
  let pages;try{pages=JSON.parse(row.conteudo);}catch{return err("Cópia inválida.",422);}
  if(!Array.isArray(pages)||pages.length!==Number(row.paginas)||pages.length<1||pages.length>DECK_PAGES)return err("Cópia inválida.",422);
  const document=uuid(),decoded=pages.map((jpeg,indice)=>validarPagina({nome:row.titulo,total:pages.length,indice,jpeg}));
  if(decoded.some(p=>!p)||decoded.reduce((n,p)=>n+p.bytes.length,0)>DECK_BYTES)return err("Cópia inválida ou acima do limite.",422);
  // Copy the cache before inserting; an unsuccessful open never changes the live room.
  const shadow={biblioteca:new Map([...biblioteca(r)].map(([id,doc])=>[id,{...doc,paginas:new Map(doc.paginas)}]))};
  if(shadow.biblioteca.size>=MAX_DOCS)return err("Biblioteca temporária cheia. Abra uma nova reunião.",409);
  for(const page of decoded)if(!guardarPagina(shadow,document,{...page,id:uuid()}))return err("Biblioteca temporária cheia.",409);
  const doc=shadow.biblioteca.get(document);if(doc.paginas.size!==decoded.length)return err("Cópia acima do limite do cache.",409);
  doc.salvo=true;r.biblioteca=shadow.biblioteca;trocarDocumento(r,document);r.apresentacao=doc.paginas.get(0);r.slides=[];r.slide=0;r.anotVersao=(r.anotVersao||0)+1;r.navegacaoLivre=false;bumpPresenter(r);return {aberto:true};
 }
 if(Number(row.owner_id)!==uid)return err("Somente o proprietário pode alterar ou excluir.",403);
 if(acao==="deck_excluir"){
  const result=await banco.executar("DELETE FROM core_meet_deck_salvo WHERE id=? AND owner_id=?",[d.id,uid]);return result.alterados===1?{excluido:true}:err("Apresentação indisponível.",404);
 }
 if(acao==="deck_acesso"){
  if(!scope())return err("Acesso inválido.",403);
  const result=await banco.executar("UPDATE core_meet_deck_salvo SET setor=? WHERE id=? AND owner_id=?",[d.acesso==="setor"?setor:null,d.id,uid]);return result.alterados===1?{atualizado:true}:err("Apresentação indisponível.",404);
 }
 return err("Ação inválida.");
}
