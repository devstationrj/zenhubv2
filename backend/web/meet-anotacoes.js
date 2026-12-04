import {prepareEraser,eraseStroke} from "./meet-fluxograma.js";
const MAX_POINTS=20000,MAX_DOCUMENT_POINTS=50000,MAX_HISTORY_POINTS=150000;
const families=new Set(["sans","arial","segoe","verdana","tahoma","trebuchet","georgia","times","courier","mono"]);
const ink=i=>i.tipo==="pen"||i.tipo==="highlight";
const count=items=>items.reduce((n,i)=>n+i.pontos.length,0);
const documentCount=(r,p,next)=>[...r.anotPaginas.values()].reduce((n,x)=>n+count(x===p?next:x.itens),0);
function trimHistory(r){
 const pages=[...r.anotPaginas.values()];let total=pages.reduce((n,p)=>n+[...p.undo,...p.redo].reduce((a,s)=>a+count(s),0),0);
 for(const p of pages)for(const stack of [p.undo,p.redo])while(total>MAX_HISTORY_POINTS&&stack.length)total-=count(stack.shift());
}
const tipos=new Set(["pen","highlight","line","arrow","rect","ellipse","text","note","comment"]);
const ponto=p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1);
const arred=p=>p.map(n=>Math.round(n*10000)/10000);
const precise=p=>p.map(n=>Math.round(n*1e6)/1e6);
export function iniciarAnotacoes(r,documento){
 if(r.anotDocumento!==documento){r.anotDocumento=documento;r.anotPaginas=new Map();r.anotPermissao=false;r.anotLaser=null;r.anotVersao=(r.anotVersao||0)+1;}
}
function pagina(r){
 const i=r.apresentacao.indice;
 if(!r.anotPaginas.has(i))r.anotPaginas.set(i,{itens:[],undo:[],redo:[]});
 return r.anotPaginas.get(i);
}
export function estadoAnotacoes(r,versao=-1){
 const a=r.apresentacao;if(!a)return null;
 const v=r.anotVersao||0,p=r.anotPaginas?.get(a.indice);
 return {versao:v,liberado:!!r.anotPermissao,autorizados:[...(r.anotAutorizados||[])],laser:r.anotLaser?.pagina===a.id&&r.anotLaser.expira>Date.now()?r.anotLaser:null,...(v===versao?{}:{itens:p?.itens||[],undo:!!p?.undo.length,redo:!!p?.redo.length})};
}
const erro=(erro,status=400)=>({erro,status});
export function alterarAnotacoes(r,uid,acao,d,uuid){
 const a=r.apresentacao,host=uid===r.host;
 if(!a||d.pagina!==a.id)return erro("A página mudou. Tente novamente.",409);
 if(acao==="anot_permissao"){if(!host)return erro("Somente o organizador.",403);r.anotPermissao=d.valor===true;r.anotVersao++;return null;}
 if(acao==="anot_individual"){if(!host||!r.presentes?.has(Number(d.usuario))||Number(d.usuario)<1)return erro("Participante indisponível.",403);r.anotAutorizados??=new Set();if(d.valor===true)r.anotAutorizados.add(Number(d.usuario));else r.anotAutorizados.delete(Number(d.usuario));r.anotVersao++;return null;}
 if(!host&&!r.anotPermissao&&!r.anotAutorizados?.has(uid))return erro("O organizador ainda não liberou as anotações.",403);
 const p=pagina(r);
 if(acao==="anot_laser"){
  if(!ponto(d.ponto))return erro("Posição inválida.");
  r.anotLaser={pagina:a.id,ponto:arred(d.ponto),autor:uid,expira:Date.now()+1800};return null;
 }
 if(["anot_undo","anot_redo","anot_limpar"].includes(acao)&&!host)return erro("Somente o organizador altera o histórico da página.",403);
 if(acao==="anot_undo"||acao==="anot_redo"){
  const origem=acao==="anot_undo"?p.undo:p.redo,destino=acao==="anot_undo"?p.redo:p.undo;
  if(!origem.length)return erro("Nada para alterar.",409);
  const next=origem.at(-1);if(documentCount(r,p,next)>MAX_DOCUMENT_POINTS||[...r.anotPaginas.values()].reduce((n,x)=>n+(x===p?next.length:x.itens.length),0)>300)return erro("Limite de marcações ou pontos do documento.",409);destino.push(p.itens);if(destino.length>12)destino.shift();p.itens=origem.pop();trimHistory(r);r.anotVersao++;return null;
 }
 let next;
 if(acao==="anot_limpar"){next=[];}
 else if(acao==="anot_apagar"){
  const alvo=p.itens.find(x=>x.id===d.id);if(!alvo)return erro("Marcação não encontrada.",404);
  if(!host&&alvo.autor!==uid)return erro("Você só pode apagar suas próprias marcações.",403);
  next=p.itens.filter(x=>x.id!==alvo.id);
 }else if(acao==="anot_borracha"){
  if(d.versao!==r.anotVersao)return erro("A página foi atualizada. Repita o gesto.",409);
  const path=d.caminho,R=d.raio,H=d.altura;
  if(!Array.isArray(path)||!path.length||path.length>MAX_POINTS||!path.every(ponto)||!Number.isFinite(R)||R<4||R>40||!Number.isFinite(H)||H<100||H>10000)return erro("Borracha inválida.");
  const indexes=new Map();next=[];let changed=false;
  for(const o of p.itens){
   if(!ink(o)||(!host&&o.autor!==uid)){next.push(o);continue;}
   const padding=(o.tipo==="highlight"?Math.max(o.espessura*3,12):o.espessura)/2;
   if(!indexes.has(padding))indexes.set(padding,prepareEraser(path,R,H,padding));
   const parts=eraseStroke(o.pontos,path,R,indexes.get(padding),H,padding);
   if(parts===null){next.push(o);continue;}changed=true;
   for(let i=0;i<parts.length;i++){if(next.length>=80)return erro("Limite de marcações da página.",409);next.push({...o,id:i?uuid():o.id,pontos:parts[i].map(precise)});}
  }
  if(!changed)return null;
 }else if(acao==="anot_adicionar"){
  if(!tipos.has(d.tipo)||!/^#[0-9a-f]{6}$/i.test(d.cor)||![2,4,7,12].includes(d.espessura)||!Array.isArray(d.pontos)||!d.pontos.every(ponto)||d.pontos.length>MAX_POINTS)return erro("Marcação inválida.");
  if(["text","note","comment"].includes(d.tipo)?d.pontos.length!==1:d.tipo==="pen"||d.tipo==="highlight"?d.pontos.length<2:d.pontos.length!==2)return erro("Traço inválido.");
  const texto=["text","note","comment"].includes(d.tipo)&&typeof d.texto==="string"?d.texto.trim().slice(0,180):"";
  if(["text","note","comment"].includes(d.tipo)&&!texto)return erro("Digite uma anotação.");
  const total=[...r.anotPaginas.values()].reduce((n,x)=>n+x.itens.length,0);
  if(total>=300||p.itens.length>=80)return erro("Limite de marcações atingido. Limpe algumas antes de continuar.",409);
  const textProps={familiaFonte:d.familiaFonte??"arial",fonte:d.fonte??22,negrito:d.negrito??true};
  if(!families.has(textProps.familiaFonte)||!Number.isInteger(textProps.fonte)||textProps.fonte<6||textProps.fonte>96||typeof textProps.negrito!=="boolean")return erro("Tipografia inválida.");
  next=[...p.itens,{id:uuid(),autor:uid,autorNome:r.presentes?.get(uid)?.nome||"Participante",tipo:d.tipo,cor:d.cor,espessura:d.espessura,pontos:d.pontos.map(precise),texto,...(["text","note","comment"].includes(d.tipo)?textProps:{})}];
 }else return erro("Ação de anotação inválida.");
 if(next.length>80||[...r.anotPaginas.values()].reduce((n,x)=>n+(x===p?next.length:x.itens.length),0)>300||documentCount(r,p,next)>MAX_DOCUMENT_POINTS)return erro("Limite de marcações ou pontos do documento.",409);
 p.undo.push(p.itens);if(p.undo.length>12)p.undo.shift();p.redo=[];p.itens=next;trimHistory(r);r.anotVersao++;return null;
}

/* Live screen annotations are separate from document annotations and tied to
   the current capture, presence and first active sharing participant. */
export function atualizarTela(r,p,d,uuid){
 const tela=d.tela===true,token=typeof d.telaCaptura==="string"&&/^[0-9a-f-]{36}$/.test(d.telaCaptura)?d.telaCaptura:null;
 const anotavel=tela&&d.telaAnotavel===true&&!!token&&!p.externo&&r.tipo!=="particular";
 if(anotavel&&(!p.telaAnotavel||p.telaCaptura!==token))p.telaSessao=uuid();
 if(!anotavel)p.telaSessao=null;
 p.tela=tela;p.telaAnotavel=anotavel;p.telaCaptura=anotavel?token:null;
}
export function estadoTela(r,versao=-1){
 const active=[...r.presentes.values()].find(p=>p.tela);
 const key=active?.telaAnotavel?active.telaSessao:null;
 if((r.telaAnotacoes?.id||null)!==key){
  r.telaVersao=(r.telaVersao||0)+1;
  r.telaAnotacoes=key?{id:key,autor:active.id,liberado:false,itens:[]}:null;
 }
 const v=r.telaVersao||0,s=r.telaAnotacoes;
 return {versao:v,id:s?.id??null,autor:s?.autor??null,liberado:!!s?.liberado,...(v===versao?{}:{itens:s?.itens||[]})};
}
export function alterarTela(r,uid,acao,d,uuid){
 const e=estadoTela(r),s=r.telaAnotacoes,p=r.presentes.get(uid),host=uid===r.host&&!p?.externo;
 if(!p||p.externo)return erro("Marcações indisponíveis.",403);
 if(!s||d.tela!==s.id||d.versao!==e.versao)return erro("Compartilhamento atualizado. Tente novamente.",409);
 if(acao==="tela_permissao"){
  if(!host)return erro("Somente o organizador libera marcações.",403);
  s.liberado=d.valor===true;
 }else{
  if(!host&&s.autor!==uid&&!s.liberado)return erro("O organizador ainda não liberou as marcações.",403);
  if(acao==="tela_limpar"){
   if(!host&&uid!==s.autor)return erro("Somente o organizador ou quem compartilha pode limpar.",403);
   s.itens=[];
  }else if(acao==="tela_desfazer"){
   const i=s.itens.findLastIndex(x=>x.autor===uid);if(i<0)return erro("Sem marcações próprias.",409);
   s.itens=s.itens.filter((_,j)=>i!==j);
  }else if(acao==="tela_marcar"){
   if(!["pen","arrow","rect","highlight"].includes(d.tipo)||!/^#[0-9a-f]{6}$/i.test(d.cor)||!Array.isArray(d.pontos)||d.pontos.length<2||d.pontos.length>60||!d.pontos.every(ponto)||(["arrow","rect"].includes(d.tipo)&&d.pontos.length!==2))return erro("Marcação inválida.");
   if(s.itens.length>=40)return erro("Limite de marcações atingido. Limpe algumas antes de continuar.",409);
   s.itens.push({id:uuid(),autor:uid,tipo:d.tipo,cor:d.cor,pontos:d.pontos.map(arred)});
  }else return erro("Ação inválida.");
 }
 r.telaVersao=(r.telaVersao||0)+1;return null;
}
