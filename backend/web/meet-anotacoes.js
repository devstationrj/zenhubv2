const tipos=new Set(["pen","highlight","line","arrow","rect","ellipse","text","note","comment"]);
const ponto=p=>Array.isArray(p)&&p.length===2&&p.every(n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=1);
const arred=p=>p.map(n=>Math.round(n*10000)/10000);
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
  destino.push(p.itens);if(destino.length>12)destino.shift();p.itens=origem.pop();r.anotVersao++;return null;
 }
 let next;
 if(acao==="anot_limpar"){next=[];}
 else if(acao==="anot_apagar"){
  const alvo=p.itens.find(x=>x.id===d.id);if(!alvo)return erro("Marcação não encontrada.",404);
  if(!host&&alvo.autor!==uid)return erro("Você só pode apagar suas próprias marcações.",403);
  next=p.itens.filter(x=>x.id!==alvo.id);
 }else if(acao==="anot_adicionar"){
  if(!tipos.has(d.tipo)||!/^#[0-9a-f]{6}$/i.test(d.cor)||![2,4,7,12].includes(d.espessura)||!Array.isArray(d.pontos)||!d.pontos.every(ponto)||d.pontos.length>100)return erro("Marcação inválida.");
  if(["text","note","comment"].includes(d.tipo)?d.pontos.length!==1:d.tipo==="pen"||d.tipo==="highlight"?d.pontos.length<2:d.pontos.length!==2)return erro("Traço inválido.");
  const texto=["text","note","comment"].includes(d.tipo)&&typeof d.texto==="string"?d.texto.trim().slice(0,180):"";
  if(["text","note","comment"].includes(d.tipo)&&!texto)return erro("Digite uma anotação.");
  const total=[...r.anotPaginas.values()].reduce((n,x)=>n+x.itens.length,0);
  if(total>=300||p.itens.length>=80)return erro("Limite de marcações atingido. Limpe algumas antes de continuar.",409);
  next=[...p.itens,{id:uuid(),autor:uid,autorNome:r.presentes?.get(uid)?.nome||"Participante",tipo:d.tipo,cor:d.cor,espessura:d.espessura,pontos:d.pontos.map(arred),texto}];
 }else return erro("Ação de anotação inválida.");
 p.undo.push(p.itens);if(p.undo.length>12)p.undo.shift();p.redo=[];p.itens=next;r.anotVersao++;return null;
}
