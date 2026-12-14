import { exigirAba } from "../seguranca.js";
import {renderWikiMarkdown} from "../../../frontend/static/js/wiki-markdown.js";
import { idDe,naoEncontrado } from "./comum.js";
import { SETORES,setorValido,nomeSetor } from "../../dominio/corporativo.js";
const categorias={procedimento:"Procedimento",politica:"Política interna",treinamento:"Treinamento",onboarding:"Onboarding"};
const ler=(p,a)=>a.setor==="todos"||p?.setor===a.setor||p?.papel==="diretoria";
const editar=(p,a)=>Boolean(p&&(p.papel==="diretoria"||(p.papel==="gestor"&&p.setor===a.setor&&a.setor!=="todos")));
const texto=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
const agora=()=>new Date().toISOString();
const sql="SELECT a.*,v.titulo,v.conteudo,v.publicado_em FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao";
// A mesma política de leitura é usada pela Wiki e pela busca central.
export async function artigosConhecimentoVisiveis(banco,p,{incluirConteudo=false}={}){
 const rows=await banco.consultar("SELECT a.id,a.setor,a.categoria,a.versao,v.titulo,v.publicado_em"+(incluirConteudo?",v.conteudo":"")+" FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao WHERE a.arquivado=0"+(p?.papel==="diretoria"?"":" AND (a.setor=\'todos\' OR a.setor=?)")+" ORDER BY v.publicado_em DESC,a.id DESC",p?.papel==="diretoria"?[]:[p?.setor||""]);
 return rows.filter(a=>ler(p,a)&&!Number(a.arquivado||0)).map(a=>({...a,categoria_nome:categorias[a.categoria],setor_nome:a.setor==="todos"?"Toda a empresa":nomeSetor(a.setor)}));
}
export function registrarConhecimento(app,{banco}){
 const auth=exigirAba("mural");
 const dados=req=>({aba:"conhecimento",titulo:"Conhecimento",categorias,setores:SETORES,pode_publicar:["gestor","diretoria"].includes(req.corp?.papel),diretoria:req.corp?.papel==="diretoria",setor:req.corp?.setor});
 app.get("/conhecimento/",auth,async(req,res)=>{
  const p=req.corp,q=texto(req.query.q,100).toLocaleLowerCase("pt-BR");
  const rows=await artigosConhecimentoVisiveis(banco,p);
  const artigos=rows.filter(a=>ler(p,a)&&(!q||(a.titulo+" "+categorias[a.categoria]).toLocaleLowerCase("pt-BR").includes(q))).map(a=>({id:a.id,titulo:a.titulo,versao:a.versao,categoria:categorias[a.categoria],setor:a.setor==="todos"?"Toda a empresa":nomeSetor(a.setor)}));
  res.set("Cache-Control","private, no-store");return res.renderizar("paginas/conhecimento.html",{...dados(req),artigos,q});
 });
 app.post("/conhecimento/novo/",auth,async(req,res)=>{
  const p=req.corp,setor=p?.papel==="diretoria"?texto(req.body.setor,30):p?.setor,categoria=texto(req.body.categoria,20),titulo=texto(req.body.titulo,140),conteudo=texto(req.body.conteudo,30000);
  if(!editar(p,{setor})||(!setorValido(setor)&&setor!=="todos"))return res.sendStatus(403);
  if(!Object.hasOwn(categorias,categoria)||titulo.length<5||conteudo.length<20||req.body.confirmar!=="1")return res.status(422).send("Preencha e confirme a publicação.");
  const id=await banco.transacao(async tx=>{
    const id=await tx.inserir("core_zen_conhecimento",{setor,categoria,criado_por:req.usuario.id});
    await tx.executar("INSERT INTO core_zen_conhecimento_versao(artigo_id,versao,titulo,conteudo,autor_id,publicado_em) VALUES (?,?,?,?,?,?)",[id,1,titulo,conteudo,req.usuario.id,agora()]);
    return id;
  });
  return res.redirect(303,"/conhecimento/"+id+"/");
 });
 app.get("/conhecimento/:pk/",auth,async(req,res)=>{
  const id=idDe(req.params.pk),a=id?await banco.um(sql+" WHERE a.id=? AND a.arquivado=0",[id]):null;
  if(!a||!ler(req.corp,a))return naoEncontrado(res);
  const editor=editar(req.corp,a);
  const versoes=await banco.consultar("SELECT versao,publicado_em FROM core_zen_conhecimento_versao WHERE artigo_id=? ORDER BY versao DESC",[id]);
  const revisao=Number(req.query.versao||a.versao);
  if(!Number.isInteger(revisao)||revisao<1||revisao>Number(a.versao))return naoEncontrado(res);
  const atual=revisao===Number(a.versao);
  const v=atual?a:await banco.um("SELECT titulo,conteudo,publicado_em FROM core_zen_conhecimento_versao WHERE artigo_id=? AND versao=?",[id,revisao]);
  if(!v)return naoEncontrado(res);
  const leu=Boolean(await banco.um("SELECT 1 AS sim FROM core_zen_conhecimento_leitura WHERE artigo_id=? AND versao=? AND usuario_id=?",[id,revisao,req.usuario.id]));
  const leitores=editor?Number((await banco.um("SELECT COUNT(*) AS n FROM core_zen_conhecimento_leitura l JOIN auth_user u ON u.id=l.usuario_id LEFT JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE l.artigo_id=? AND l.versao=? AND u.is_active=1 AND (?='todos' OR p.setor=? OR p.papel='diretoria')",[id,revisao,a.setor,a.setor])).n):null;
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/conhecimento-detalhe.html",{...dados(req),a:{...a,...v},conteudo_renderizado:renderWikiMarkdown(v.conteudo),revisao,atual,editor,versoes,leu,leitores,setor_nome:a.setor==="todos"?"Toda a empresa":nomeSetor(a.setor)});
 });
 app.post("/conhecimento/:pk/leitura/",auth,async(req,res)=>{
  const id=idDe(req.params.pk),a=id?await banco.um(sql+" WHERE a.id=? AND a.arquivado=0",[id]):null;
  if(!a||!ler(req.corp,a))return naoEncontrado(res);
  if(Number(req.body.versao)!==Number(a.versao))return res.sendStatus(409);
  await banco.executar("INSERT INTO core_zen_conhecimento_leitura(artigo_id,versao,usuario_id,lido_em) VALUES (?,?,?,?) ON CONFLICT(artigo_id,versao,usuario_id) DO NOTHING",[id,a.versao,req.usuario.id,agora()]);
  return res.redirect(303,"/conhecimento/"+id+"/");
 });
 app.post("/conhecimento/:pk/editar/",auth,async(req,res)=>{
  const id=idDe(req.params.pk),a=id?await banco.um(sql+" WHERE a.id=? AND a.arquivado=0",[id]):null;
  if(!a||!ler(req.corp,a))return naoEncontrado(res);
  if(!editar(req.corp,a))return res.sendStatus(403);
  const titulo=texto(req.body.titulo,140),conteudo=texto(req.body.conteudo,30000),arquivar=req.body.acao==="arquivar";
  if(req.body.confirmar!=="1"||(!arquivar&&(titulo.length<5||conteudo.length<20)))return res.sendStatus(422);
  if(Number(req.body.versao)!==Number(a.versao))return res.sendStatus(409);
  const ok=await banco.transacao(async tx=>{
    const r=await tx.executar("UPDATE core_zen_conhecimento SET "+(arquivar?"arquivado=1":"versao=versao+1")+" WHERE id=? AND versao=? AND arquivado=0",[id,a.versao]);
    if(!r.alterados)return false;
    if(!arquivar)await tx.executar("INSERT INTO core_zen_conhecimento_versao(artigo_id,versao,titulo,conteudo,autor_id,publicado_em) VALUES (?,?,?,?,?,?)",[id,Number(a.versao)+1,titulo,conteudo,req.usuario.id,agora()]);
    return true;
  });
  if(!ok)return res.sendStatus(409);
  return res.redirect(303,arquivar?"/conhecimento/":"/conhecimento/"+id+"/");
 });
}
