// Indicador inicial de maturidade documental, exclusivamente setorial.
import {SETORES} from "./corporativo.js";
import {podeDelegarWiki,listarEditoresWiki} from "./governanca.js";
import {conformidadeWiki} from "./wiki-conformidade.js";
const categorias=["procedimento","politica","treinamento","onboarding"];
const faixa=n=>n===null?"Sem base":n>=90?"Consolidada":n>=70?"Avançada":n>=50?"Em evolução":"Inicial";
export async function maturidadeWiki(banco,p){
 const setores=SETORES.filter(s=>podeDelegarWiki(p,s.id));
 if(!setores.length)return {status:403};
 const institucional=p?.papel==="diretoria",linhas=[],memo=new Map();
 for(const s of setores){
  const painel=await conformidadeWiki(banco,p,s.id,memo);
  if(painel.status!==200)return {status:painel.status};
  const proprios=painel.documentos.filter(d=>d.setor===s.id);
  const cobertas=categorias.filter(c=>proprios.some(d=>d.categoria===c));
  const cobertura=cobertas.length*25;
  const esperadas=painel.totais.pessoas*proprios.length;
  const lidas=proprios.reduce((n,d)=>n+d.lidas,0);
  const leitura=esperadas?Math.round(lidas*1000/esperadas)/10:null;
  const nota=leitura===null?null:Math.round((60*lidas/esperadas+0.4*cobertura)*10)/10;
  const {lider}=await listarEditoresWiki(banco,s.id);
  linhas.push({setor:s.id,nome:s.nome,manuais:proprios.length,pessoas:painel.totais.pessoas,esperadas,lidas,pendentes:esperadas-lidas,leitura,cobertura,nota,faixa:faixa(nota),lider_oficial:Boolean(lider),faltantes:categorias.filter(c=>!cobertas.includes(c)),posicao:null});
 }
 linhas.sort((a,b)=>(b.nota??-1)-(a.nota??-1)||a.nome.localeCompare(b.nome,"pt-BR"));
 if(institucional){
  let anterior=null,posicao=0;
  for(let i=0;i<linhas.length;i++){
   const l=linhas[i];if(l.nota===null)continue;
   if(l.nota!==anterior){posicao=i+1;anterior=l.nota;}
   l.posicao=posicao;
  }
 }
 return {status:200,institucional,linhas,classificados:linhas.filter(l=>l.nota!==null).length};
}
