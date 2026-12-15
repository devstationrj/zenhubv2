// Avisos sem título/conteúdo privado; gerados na mesma transação da revisão.
import {perfilEditorial,podeDelegarWiki,podeRascunharNoSetor,podePublicarGlobalWiki} from "./governanca.js";
import {agoraParaBanco} from "./tempo.js";
import {carregarUsuario} from "./contas.js";
import {podeAdministrar} from "./permissoes.js";
import {abasDaConta,abasLiberadas,veAba} from "./configuracao.js";
const textos={pendente:"Uma submissão WikiZen aguarda revisão editorial.",devolvido:"Sua submissão WikiZen foi devolvida para correção.",publicado:"Sua submissão WikiZen foi aprovada e publicada."};
// A parte cara do perfil: meia dúzia de consultas por conta. `memo` é um Map que vale por UMA
// chamada (o sino, um painel, uma leva de avisos): a mesma conta e as abas liberadas do portal
// não são relidas a cada linha. Sem memo, nada muda. Nunca guarde o Map entre requisições.
async function acessoBase(b,uid,memo){
 const u=await carregarUsuario(b,uid);
 if(!u?.is_active||u.senha_provisoria||await b.um("SELECT usuario_id FROM core_insights_tv WHERE usuario_id=?",[uid]))return null;
 let liberadas=memo?.get("abas");
 if(!liberadas){liberadas=await abasLiberadas(b);memo?.set("abas",liberadas);}
 if(!veAba(u,"mural",await abasDaConta(b,u,liberadas)))return null;
 const p=await b.um("SELECT setor,papel FROM core_corp_perfil WHERE usuario_id=?",[uid]);
 return {administra:podeAdministrar(u),perfil:p?await perfilEditorial(b,p,uid):null};
}
export async function perfilComAcesso(b,uid,{leitura=false,memo=null}={}){
 const chave="conta:"+Number(uid);
 const base=memo?.has(chave)?memo.get(chave):await acessoBase(b,uid,memo);
 memo?.set(chave,base);
 if(!base)return null;
 if(base.administra)return {...base.perfil,adminWiki:true};
 return base.perfil?{...base.perfil}:leitura?{}:null;
}
function autorizado(p,r,uid,evento){
 if(!p||evento!==r.estado)return false;
 if(evento==="pendente")return Number(uid)!==Number(r.autor_id)&&podeDelegarWiki(p,r.setor);
 return Number(uid)===Number(r.autor_id)&&p.modoWiki==="oficial"&&p.setor===r.setor&&podeRascunharNoSetor(p,r.setor);
}
export async function criarAvisosWiki(tx,id,evento){
 const memo=new Map();
 const r=await tx.um("SELECT * FROM core_wiki_revisao WHERE id=?",[id]);
 if(!r||!Object.hasOwn(textos,evento))return [];
 const candidatos=evento==="pendente"?await tx.consultar("SELECT p.usuario_id AS id FROM core_corp_perfil p JOIN auth_user u ON u.id=p.usuario_id WHERE u.is_active=1 AND u.senha_provisoria=0 AND (p.setor=? OR p.papel='diretoria')",[r.setor]):r.autor_id?[{id:r.autor_id}]:[];
 const enviados=[];
 for(const c of candidatos){
  const uid=Number(c.id);
  if(!autorizado(await perfilComAcesso(tx,uid,{memo}),r,uid,evento))continue;
  const marca=await tx.executar("INSERT INTO core_wiki_aviso(revisao_id,usuario_id,evento) VALUES (?,?,?) ON CONFLICT(revisao_id,usuario_id,evento) DO NOTHING",[id,uid,evento]);
  if(!marca.alterados)continue;
  const n=await tx.inserir("core_notificacao",{usuario_id:uid,tipo:"wiki_revisao",texto:textos[evento],link:"/conhecimento/revisoes/"+id+"/",lida:0,criado_em:agoraParaBanco()});
  await tx.executar("UPDATE core_wiki_aviso SET notificacao_id=? WHERE revisao_id=? AND usuario_id=? AND evento=?",[n,id,uid,evento]);
  enviados.push(uid);
 }
 return enviados;
}
const podeLer=(p,a)=>Boolean(p&&(a.setor==="todos"||p.setor===a.setor||podePublicarGlobalWiki(p)));
export async function criarAvisosLeituraWiki(tx,artigo,versao,ator){
 const memo=new Map();
 const a=await tx.um("SELECT * FROM core_zen_conhecimento WHERE id=? AND versao=? AND arquivado=0",[artigo,versao]);
 if(!a)return [];
 const candidatos=await tx.consultar("SELECT u.id FROM auth_user u LEFT JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.is_active=1 AND u.senha_provisoria=0 AND u.id<>? AND (?='todos' OR p.setor=? OR p.papel='diretoria')",[ator,a.setor,a.setor]);
 const enviados=[];
 for(const c of candidatos){
  const uid=Number(c.id);
  if(!podeLer(await perfilComAcesso(tx,uid,{leitura:true,memo}),a))continue;
  const marca=await tx.executar("INSERT INTO core_wiki_aviso_leitura(artigo_id,versao,usuario_id) VALUES (?,?,?) ON CONFLICT(artigo_id,versao,usuario_id) DO NOTHING",[artigo,versao,uid]);
  if(!marca.alterados)continue;
  const n=await tx.inserir("core_notificacao",{usuario_id:uid,tipo:"wiki_revisao",texto:"Uma versão de manual WikiZen está disponível. Confirme a leitura.",link:"/conhecimento/"+artigo+"/",lida:0,criado_em:agoraParaBanco()});
  await tx.executar("UPDATE core_wiki_aviso_leitura SET notificacao_id=? WHERE artigo_id=? AND versao=? AND usuario_id=?",[n,artigo,versao,uid]);
  enviados.push(uid);
 }
 return enviados;
}
export async function avisoWikiVisivel(b,uid,n,memo=null){
 if(/^\/conhecimento\/\d+\/$/.test(n.link)){
  const a=await b.um("SELECT a.id,a.setor FROM core_wiki_aviso_leitura l JOIN core_zen_conhecimento a ON a.id=l.artigo_id AND a.versao=l.versao WHERE l.notificacao_id=? AND l.usuario_id=? AND a.arquivado=0 AND NOT EXISTS (SELECT 1 FROM core_zen_conhecimento_leitura r WHERE r.artigo_id=l.artigo_id AND r.versao=l.versao AND r.usuario_id=l.usuario_id)",[n.id,uid]);
  return Boolean(a&&n.link==="/conhecimento/"+a.id+"/"&&podeLer(await perfilComAcesso(b,uid,{leitura:true,memo}),a));
 }
 const r=await b.um("SELECT r.*,a.evento FROM core_wiki_aviso a JOIN core_wiki_revisao r ON r.id=a.revisao_id WHERE a.notificacao_id=? AND a.usuario_id=?",[n.id,uid]);
 return Boolean(r&&n.link==="/conhecimento/revisoes/"+r.id+"/"&&autorizado(await perfilComAcesso(b,uid,{memo}),r,uid,r.evento));
}
