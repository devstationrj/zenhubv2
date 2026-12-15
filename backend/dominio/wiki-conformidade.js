// Indicador operacional de confirmação, não prova de compreensão nem auditoria legal.
import {podeDelegarWiki} from "./governanca.js";
import {setorValido} from "./corporativo.js";
import {perfilComAcesso} from "./wiki-avisos.js";
const percentual=(l,t)=>t?Math.round(l*1000/t)/10:null;
export async function conformidadeWiki(banco,p,setor,memo=new Map()){
 if(typeof setor!=="string"||!setorValido(setor))return {status:400};
 if(!podeDelegarWiki(p,setor))return {status:403};
 const candidatos=await banco.consultar("SELECT u.id,u.username FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE p.setor=? AND u.is_active=1 AND u.senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv tv WHERE tv.usuario_id=u.id) ORDER BY u.username,u.id",[setor]);
 const pessoas=[];
 for(const c of candidatos){
  const perfil=await perfilComAcesso(banco,c.id,{leitura:true,memo});
  if(perfil?.setor===setor)pessoas.push({id:Number(c.id),nome:c.username,lidas:0,pendentes:0,documentos:[]});
 }
 const artigos=await banco.consultar("SELECT a.id,a.setor,a.versao,a.categoria,v.titulo FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao WHERE a.arquivado=0 AND (a.setor=? OR a.setor='todos') ORDER BY v.titulo,a.id",[setor]);
 const registros=await banco.consultar("SELECT l.artigo_id,l.versao,l.usuario_id,l.lido_em FROM core_zen_conhecimento_leitura l JOIN core_zen_conhecimento a ON a.id=l.artigo_id AND a.versao=l.versao JOIN core_corp_perfil p ON p.usuario_id=l.usuario_id WHERE a.arquivado=0 AND (a.setor=? OR a.setor='todos') AND p.setor=?",[setor,setor]);
 const mapa=new Map(registros.map(r=>[r.artigo_id+":"+r.versao+":"+r.usuario_id,r.lido_em]));
 let lidas=0;
 const documentos=artigos.map(a=>{
  const doc={...a,lidas:0,pendentes:0,pessoas:[]};
  for(const pessoa of pessoas){
   const quando=mapa.get(a.id+":"+a.versao+":"+pessoa.id);
   if(quando){pessoa.lidas++;doc.lidas++;lidas++;}
   else{pessoa.pendentes++;doc.pendentes++;}
   doc.pessoas.push({nome:pessoa.nome,confirmada:Boolean(quando),quando:quando??null});
   pessoa.documentos.push({id:a.id,titulo:a.titulo,versao:a.versao,confirmada:Boolean(quando)});
  }
  return {...doc,percentual:percentual(doc.lidas,pessoas.length)};
 });
 for(const pessoa of pessoas)pessoa.percentual=percentual(pessoa.lidas,artigos.length);
 const total=pessoas.length*artigos.length;
 return {status:200,setor,documentos,pessoas,totais:{pessoas:pessoas.length,documentos:artigos.length,esperadas:total,lidas,pendentes:total-lidas,percentual:percentual(lidas,total)}};
}
