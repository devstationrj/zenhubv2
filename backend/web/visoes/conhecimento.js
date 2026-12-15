import { exigirAba } from "../seguranca.js";
import { modeloAtaDeReuniao } from "../../dominio/integracoes-ux.js";
import { podeGerirWiki,podePublicarWiki,podePublicarGlobalWiki,resumoGovernanca,podeRascunharWiki,podeRascunharNoSetor,podeDelegarWiki,listarEditoresWiki,alterarEditorWiki } from "../../dominio/governanca.js";
import {renderWikiMarkdown} from "../../../frontend/static/js/wiki-markdown.js";
import { idDe,naoEncontrado } from "./comum.js";
import { registrarAuditoriaPersistente } from "../auditoria.js";
import {listarRevisoesWiki,detalheRevisaoWiki,enviarRevisaoWiki,decidirRevisaoWiki} from "../../dominio/wiki-revisao.js";
import {criarAvisosLeituraWiki,perfilComAcesso} from "../../dominio/wiki-avisos.js";
import {conformidadeWiki} from "../../dominio/wiki-conformidade.js";
import {maturidadeWiki} from "../../dominio/wiki-maturidade.js";
import { SETORES,nomeSetor } from "../../dominio/corporativo.js";
const categorias={procedimento:"Procedimento",politica:"Política interna",treinamento:"Treinamento",onboarding:"Onboarding"};
const ler=(p,a)=>a.setor==="todos"||p?.setor===a.setor||podePublicarGlobalWiki(p);
const editar=(p,a)=>podePublicarWiki(p,a.setor);
const texto=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
const agora=()=>new Date().toISOString();
const sql="SELECT a.*,v.titulo,v.conteudo,v.publicado_em FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao";
// A mesma política de leitura é usada pela Wiki e pela busca central.
export async function artigosConhecimentoVisiveis(banco,p,{incluirConteudo=false,categoria=null}={}){
 if(categoria!==null&&!Object.hasOwn(categorias,categoria))return [];
 const rows=await banco.consultar("SELECT a.id,a.setor,a.categoria,a.versao,a.pai_id,v.titulo,v.publicado_em"+(incluirConteudo?",v.conteudo":"")+" FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao WHERE a.arquivado=0"+(podePublicarGlobalWiki(p)?"":" AND (a.setor=\'todos\' OR a.setor=?)")+(categoria?" AND a.categoria=?":"")+" ORDER BY v.publicado_em DESC,a.id DESC",[...(podePublicarGlobalWiki(p)?[]:[p?.setor||""]),...(categoria?[categoria]:[])]);
 return rows.filter(a=>ler(p,a)&&!Number(a.arquivado||0)&&(!categoria||a.categoria===categoria)).map(a=>({...a,categoria_nome:categorias[a.categoria],setor_nome:a.setor==="todos"?"Toda a empresa":nomeSetor(a.setor)}));
}
const normal=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
// Mantém compatibilidade com publicações setoriais antigas sem campo de público.
const setorDe=(p,b)=>podePublicarGlobalWiki(p)?(b.setor===undefined?p?.setor:texto(b.setor,30)):p?.setor;
const publicoValido=podePublicarWiki;
async function paiValido(banco,setor,valor){
 if(valor===undefined||valor===null||valor==="")return {ok:true,id:null};
 const id=idDe(valor);if(!id)return {ok:false};
 const pai=await banco.um("SELECT id,setor,pai_id,arquivado FROM core_zen_conhecimento WHERE id=? AND setor=? AND pai_id IS NULL AND arquivado=0",[id,setor]);
 return pai&&pai.setor===setor&&pai.pai_id==null&&!Number(pai.arquivado)?{ok:true,id}:{ok:false};
}
const modelos={
 procedimento:"# Objetivo\n\n## Quando aplicar\n\n## Etapas\n\n1. Descreva a primeira etapa.\n\n## Responsável e critérios de conclusão",
 politica:"# Objetivo da política\n\n## Abrangência\n\n## Diretrizes\n\n## Responsabilidades\n\n## Revisão",
 treinamento:"# Objetivo de aprendizagem\n\n## Pré-requisitos\n\n## Conteúdo\n\n## Exercício prático\n\n## Verificação",
 onboarding:"# Boas-vindas\n\n## Primeiros passos\n\n- [ ] Conhecer a equipe\n- [ ] Configurar acessos autorizados\n\n## Materiais de referência"
};
export function registrarConhecimento(app,{banco,registrar,hub}){
 const emitirAvisos=r=>{for(const uid of r.avisados??[])hub?.publicar("notificacoes:"+uid);};
 const auth=[exigirAba("mural"),async(req,res,next)=>{req.wikiPerfil=await perfilComAcesso(banco,req.usuario.id,{leitura:true});if(!req.wikiPerfil)return res.sendStatus(403);next();}];
 const dados=req=>({aba:"conhecimento",titulo:"Conhecimento",categorias,setores:SETORES,pode_publicar:podeGerirWiki(req.wikiPerfil),pode_rascunhar:podeRascunharWiki(req.wikiPerfil),pode_enviar:Boolean(req.wikiPerfil?.editorWiki),pode_delegar:SETORES.some(s=>podeDelegarWiki(req.wikiPerfil,s.id)),governanca:resumoGovernanca(req.usuario,req.wikiPerfil),diretoria:req.corp?.papel==="diretoria",publicacao_global:podePublicarGlobalWiki(req.wikiPerfil),setor:req.corp?.setor});
 app.get("/conhecimento/",auth,async(req,res)=>{
  const p=req.wikiPerfil,q=texto(req.query.q,100),filtroSetor=texto(req.query.setor,30),filtroCategoria=texto(req.query.categoria,20);
  const rows=await artigosConhecimentoVisiveis(banco,p,{incluirConteudo:Boolean(q)});
  const byId=new Map(rows.map(a=>[Number(a.id),a]));
  const permitidos=[...new Map(rows.map(a=>[a.setor,{id:a.setor,nome:a.setor_nome}])).values()].sort((a,b)=>a.nome.localeCompare(b.nome,"pt-BR"));
  const tokens=normal(q).split(/\s+/).filter(Boolean);
  const filtrados=rows.filter(a=>(!filtroSetor||a.setor===filtroSetor)&&(!filtroCategoria||a.categoria===filtroCategoria)&&tokens.every(t=>normal([a.titulo,a.categoria_nome,a.conteudo].join(" ")).includes(t)));
  const grupos=[];
  for(const espaco of permitidos){
   const categoriasEspaco=[];
   for(const [id,nome] of Object.entries(categorias)){
    const lista=filtrados.filter(a=>a.setor===espaco.id&&a.categoria===id).map(a=>{
     const pai=byId.get(Number(a.pai_id));
     return {id:a.id,titulo:a.titulo,versao:a.versao,pai:pai&&pai.setor===a.setor?{id:pai.id,titulo:pai.titulo}:null};
    }).sort((a,b)=>(a.pai?.titulo||a.titulo).localeCompare(b.pai?.titulo||b.titulo,"pt-BR")||Number(Boolean(a.pai))-Number(Boolean(b.pai))||a.titulo.localeCompare(b.titulo,"pt-BR"));
    if(lista.length)categoriasEspaco.push({nome,lista});
   }
   if(categoriasEspaco.length)grupos.push({nome:espaco.nome,categorias:categoriasEspaco});
  }
  const podeRascunhar=podeRascunharWiki(p);
  const candidatos=podeRascunhar?rows.filter(a=>a.pai_id==null&&podeRascunharNoSetor(p,a.setor)).map(a=>({id:a.id,titulo:a.titulo,setor:a.setor_nome})): [];
  const salvo=podeRascunhar?await banco.um("SELECT setor,categoria,pai_id,titulo,conteudo,atualizado_em FROM core_zen_conhecimento_rascunho WHERE usuario_id=?",[req.usuario.id]):null;
  const rascunho=salvo&&podeRascunharNoSetor(p,salvo.setor)?salvo:null;
  const pedidoAta=req.query.origem==="reuniao";
  const ata=pedidoAta?await modeloAtaDeReuniao(banco,req):null;
  if(pedidoAta&&!ata)return naoEncontrado(res);
  // Não substituir um rascunho já salvo; a ata só pré-preenche o editor.
  const inicial=rascunho||(ata?{...ata,setor:p?.setor||"todos"}:null);
  res.set("Cache-Control","private, no-store");return res.renderizar("paginas/conhecimento.html",{...dados(req),grupos,permitidos,q,filtroSetor,filtroCategoria,candidatos,rascunho,inicial,ata_sugerida:Boolean(ata&&!rascunho),ata_bloqueada:Boolean(ata&&rascunho),modelos,total:filtrados.length});
 });
 app.post("/conhecimento/rascunho/",auth,async(req,res)=>{
  const p=req.wikiPerfil;
  if(!podeRascunharWiki(p))return res.sendStatus(403);
  if(req.body.acao==="descartar"){
   await banco.executar("DELETE FROM core_zen_conhecimento_rascunho WHERE usuario_id=?",[req.usuario.id]);
   return res.redirect(303,"/conhecimento/");
  }
  const setor=setorDe(p,req.body),categoria=texto(req.body.categoria,20),titulo=texto(req.body.titulo,140),conteudo=texto(req.body.conteudo,30000);
  if(!podeRascunharNoSetor(p,setor))return res.sendStatus(403);
  if(!Object.hasOwn(categorias,categoria))return res.sendStatus(422);
  const pai=await paiValido(banco,setor,req.body.pai_id);if(!pai.ok)return res.sendStatus(422);
  await banco.executar("INSERT INTO core_zen_conhecimento_rascunho(usuario_id,setor,categoria,pai_id,titulo,conteudo,atualizado_em) VALUES (?,?,?,?,?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET setor=excluded.setor,categoria=excluded.categoria,pai_id=excluded.pai_id,titulo=excluded.titulo,conteudo=excluded.conteudo,atualizado_em=excluded.atualizado_em",[req.usuario.id,setor,categoria,pai.id,titulo,conteudo,agora()]);
  return res.redirect(303,"/conhecimento/#wiki-publicar");
 });
 app.post("/conhecimento/novo/",auth,async(req,res)=>{
  const p=req.wikiPerfil,setor=setorDe(p,req.body),categoria=texto(req.body.categoria,20),titulo=texto(req.body.titulo,140),conteudo=texto(req.body.conteudo,30000);
  if(!publicoValido(p,setor))return res.sendStatus(403);
  if(!Object.hasOwn(categorias,categoria)||titulo.length<5||conteudo.length<20||req.body.confirmar!=="1")return res.status(422).send("Preencha e confirme a publicação.");
  const novo=await banco.transacao(async tx=>{
    if(!publicoValido(await perfilComAcesso(tx,req.usuario.id),setor))return {status:403};
    const pai=await paiValido(tx,setor,req.body.pai_id);if(!pai.ok)return null;
    const id=await tx.inserir("core_zen_conhecimento",{setor,categoria,pai_id:pai.id,criado_por:req.usuario.id});
    await tx.executar("INSERT INTO core_zen_conhecimento_versao(artigo_id,versao,titulo,conteudo,autor_id,publicado_em) VALUES (?,?,?,?,?,?)",[id,1,titulo,conteudo,req.usuario.id,agora()]);
    await tx.executar("DELETE FROM core_zen_conhecimento_rascunho WHERE usuario_id=? AND setor=? AND categoria=? AND titulo=? AND conteudo=? AND "+(pai.id===null?"pai_id IS NULL":"pai_id=?"),[req.usuario.id,setor,categoria,titulo,conteudo,...(pai.id===null?[]:[pai.id])]);
    return {id,avisados:await criarAvisosLeituraWiki(tx,id,1,req.usuario.id)};
  });
  if(!novo)return res.status(422).send("Página principal indisponível para esse público.");
  if(novo.status)return res.sendStatus(novo.status);
  emitirAvisos(novo);
  return res.redirect(303,"/conhecimento/"+novo.id+"/");
 });
 app.get("/conhecimento/editores/",auth,async(req,res)=>{
  const opcoes=SETORES.filter(s=>podeDelegarWiki(req.wikiPerfil,s.id));
  if(!opcoes.length)return res.sendStatus(403);
  const setor=req.query.setor??opcoes[0].id;
  if(typeof setor!=="string"||!opcoes.some(s=>s.id===setor))return res.sendStatus(403);
  const lista=await listarEditoresWiki(banco,setor);
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/wiki-editores.html",{...dados(req),titulo:"Editores WikiZen",opcoes,setor,...lista});
 });
 app.post("/conhecimento/editores/",auth,async(req,res)=>{
  const setor=req.body.setor,alvo=idDe(req.body.usuario_id),acao=req.body.acao;
  if(typeof setor!=="string"||!podeDelegarWiki(req.wikiPerfil,setor))return res.sendStatus(403);
  if(!alvo||!["conceder","revogar"].includes(acao)||req.body.confirmar!=="1")return res.sendStatus(400);
  const status=await alterarEditorWiki(banco,{ator:req.usuario.id,setor,alvo,acao});
  if(status!==303)return res.sendStatus(status);
  await registrarAuditoriaPersistente(banco,registrar,"administracao",acao==="conceder"?"wiki_editor_concedido":"wiki_editor_revogado",req.usuario.id,alvo);
  return res.redirect(303,"/conhecimento/editores/?setor="+setor);
 });
 app.get("/conhecimento/revisoes/",auth,async(req,res)=>{
  const antes=req.query.antes===undefined?null:idDe(req.query.antes);
  if(req.query.antes!==undefined&&(typeof req.query.antes!=="string"||!antes))return res.sendStatus(400);
  const painel=await listarRevisoesWiki(banco,req.wikiPerfil,req.usuario.id,{setor:req.query.setor??"",estado:req.query.estado??"",antes});
  if(painel.status!==200)return res.sendStatus(painel.status);
  const nome=r=>({...r,setor_nome:r.setor==="todos"?"Toda a empresa":nomeSetor(r.setor)});
  const link=(cursor=null)=>{
   const q=new URLSearchParams();
   if(painel.setor)q.set("setor",painel.setor);
   if(painel.estado)q.set("estado",painel.estado);
   if(cursor!==null)q.set("antes",String(cursor));
   return "/conhecimento/revisoes/"+(q.size?"?"+q.toString():"");
  };
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/wiki-revisoes.html",{...dados(req),titulo:"Central editorial WikiZen",...painel,lista:painel.lista.map(nome),publicacoes:painel.publicacoes.map(nome),rascunho:painel.rascunho?nome(painel.rascunho):null,opcoes:SETORES,primeira:antes!==null?link():null,seguinte:painel.proximo!==null?link(painel.proximo):null});
 });
 app.post("/conhecimento/revisoes/enviar/",auth,async(req,res)=>{
  const r=await enviarRevisaoWiki(banco,{uid:req.usuario.id,body:req.body});
  if(r.status!==303)return res.sendStatus(r.status);
  emitirAvisos(r);
  await registrarAuditoriaPersistente(banco,registrar,"administracao","wiki_revisao_enviada",req.usuario.id,r.id);
  return res.redirect(303,"/conhecimento/revisoes/"+r.id+"/");
 });
 app.get("/conhecimento/revisoes/:id/",auth,async(req,res)=>{
  const id=idDe(req.params.id),r=id?await detalheRevisaoWiki(banco,req.wikiPerfil,req.usuario.id,id):null;
  if(!r)return naoEncontrado(res);
  const candidatos=r.pode_reenviar?(await artigosConhecimentoVisiveis(banco,req.wikiPerfil)).filter(a=>a.setor===r.setor&&a.pai_id==null):[];
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/wiki-revisao-detalhe.html",{...dados(req),titulo:"Revisão editorial",r,candidatos,setor_nome:nomeSetor(r.setor),conteudo_renderizado:renderWikiMarkdown(r.conteudo),base_renderizada:r.base?renderWikiMarkdown(r.base.conteudo):null});
 });
 app.post("/conhecimento/revisoes/:id/reenviar/",auth,async(req,res)=>{
  const id=idDe(req.params.id);if(!id)return naoEncontrado(res);
  const r=await enviarRevisaoWiki(banco,{uid:req.usuario.id,body:req.body,anterior:id});
  if(r.status!==303)return res.sendStatus(r.status);
  emitirAvisos(r);
  await registrarAuditoriaPersistente(banco,registrar,"administracao","wiki_revisao_reenviada",req.usuario.id,r.id);
  return res.redirect(303,"/conhecimento/revisoes/"+r.id+"/");
 });
 app.post("/conhecimento/revisoes/:id/decidir/",auth,async(req,res)=>{
  const id=idDe(req.params.id);if(!id)return naoEncontrado(res);
  const r=await decidirRevisaoWiki(banco,{uid:req.usuario.id,id,acao:req.body.acao,motivo:req.body.motivo,confirmar:req.body.confirmar});
  if(r.status!==303)return res.sendStatus(r.status);
  emitirAvisos(r);
  await registrarAuditoriaPersistente(banco,registrar,"administracao",r.artigo?"wiki_revisao_publicada":"wiki_revisao_devolvida",req.usuario.id,id);
  return res.redirect(303,"/conhecimento/revisoes/"+id+"/");
 });
 app.get("/conhecimento/maturidade/",auth,async(req,res)=>{
  const painel=await maturidadeWiki(banco,req.wikiPerfil);
  if(painel.status!==200)return res.sendStatus(painel.status);
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/wiki-maturidade.html",{...dados(req),...painel,titulo:"Maturidade documental"});
 });
 app.get("/conhecimento/conformidade/",auth,async(req,res)=>{
  const opcoes=SETORES.filter(s=>podeDelegarWiki(req.wikiPerfil,s.id));
  if(!opcoes.length)return res.sendStatus(403);
  const setor=req.query.setor??opcoes[0].id;
  if(typeof setor!=="string"||!opcoes.some(s=>s.id===setor))return res.sendStatus(403);
  const painel=await conformidadeWiki(banco,req.wikiPerfil,setor);
  if(painel.status!==200)return res.sendStatus(painel.status);
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/wiki-conformidade.html",{...dados(req),...painel,titulo:"Conformidade documental",opcoes,setor_nome:nomeSetor(setor)});
 });
 app.get("/conhecimento/:pk/",auth,async(req,res)=>{
  const id=idDe(req.params.pk),a=id?await banco.um(sql+" WHERE a.id=? AND a.arquivado=0",[id]):null;
  if(!a||!ler(req.wikiPerfil,a))return naoEncontrado(res);
  const editor=editar(req.wikiPerfil,a);
  const versoes=await banco.consultar("SELECT versao,publicado_em,restaurada_de,autor_id FROM core_zen_conhecimento_versao WHERE artigo_id=? ORDER BY versao DESC",[id]);
  const revisao=Number(req.query.versao||a.versao);
  if(!Number.isInteger(revisao)||revisao<1||revisao>Number(a.versao))return naoEncontrado(res);
  const atual=revisao===Number(a.versao);
  const v=atual?a:await banco.um("SELECT titulo,conteudo,publicado_em FROM core_zen_conhecimento_versao WHERE artigo_id=? AND versao=?",[id,revisao]);
  if(!v)return naoEncontrado(res);
  const leu=Boolean(await banco.um("SELECT 1 AS sim FROM core_zen_conhecimento_leitura WHERE artigo_id=? AND versao=? AND usuario_id=?",[id,revisao,req.usuario.id]));
  const leitores=editor?Number((await banco.um("SELECT COUNT(*) AS n FROM core_zen_conhecimento_leitura l JOIN auth_user u ON u.id=l.usuario_id LEFT JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE l.artigo_id=? AND l.versao=? AND u.is_active=1 AND (?='todos' OR p.setor=? OR p.papel='diretoria')",[id,revisao,a.setor,a.setor])).n):null;
  const pai=a.pai_id?await banco.um("SELECT a.id,a.setor,v.titulo FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao WHERE a.id=? AND a.setor=? AND a.arquivado=0",[a.pai_id,a.setor]):null;
  const filhos=(await banco.consultar("SELECT a.id,a.setor,v.titulo FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao WHERE a.pai_id=? AND a.setor=? AND a.arquivado=0 ORDER BY v.titulo,a.id",[id,a.setor])).filter(x=>x.setor===a.setor&&ler(req.wikiPerfil,x));
  const indice=[],conteudo_renderizado=renderWikiMarkdown(v.conteudo,{indice});
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/conhecimento-detalhe.html",{...dados(req),a:{...a,...v},conteudo_renderizado,indice,pai:pai&&pai.setor===a.setor&&ler(req.wikiPerfil,pai)?pai:null,filhos,revisao,atual,editor,versoes,leu,leitores,pode_propor:Boolean(req.wikiPerfil?.editorWiki&&req.wikiPerfil.setor===a.setor),setor_nome:a.setor==="todos"?"Toda a empresa":nomeSetor(a.setor)});
 });
 app.post("/conhecimento/:pk/leitura/",auth,async(req,res)=>{
  const id=idDe(req.params.pk),a=id?await banco.um(sql+" WHERE a.id=? AND a.arquivado=0",[id]):null;
  if(!a||!ler(req.wikiPerfil,a))return naoEncontrado(res);
  if(Number(req.body.versao)!==Number(a.versao))return res.sendStatus(409);
  const confirmado=await banco.transacao(async tx=>{
   const p=await perfilComAcesso(tx,req.usuario.id,{leitura:true});
   if(!p||!ler(p,a))return 404;
   const lock=await tx.executar("UPDATE core_zen_conhecimento SET id=id WHERE id=? AND setor=? AND versao=? AND arquivado=0",[id,a.setor,a.versao]);
   if(!lock.alterados)return 409;
   await tx.executar("INSERT INTO core_zen_conhecimento_leitura(artigo_id,versao,usuario_id,lido_em) VALUES (?,?,?,?) ON CONFLICT(artigo_id,versao,usuario_id) DO NOTHING",[id,a.versao,req.usuario.id,agora()]);
   return 303;
  });
  if(confirmado!==303)return res.sendStatus(confirmado);
  hub?.publicar("notificacoes:"+req.usuario.id);
  return res.redirect(303,"/conhecimento/"+id+"/");
 });
 app.post("/conhecimento/:pk/restaurar/",auth,async(req,res)=>{
  const id=idDe(req.params.pk),origem=idDe(req.body.origem),base=idDe(req.body.versao);
  if(!id||!origem||!base||req.body.confirmar!=="1"||origem>=base)return res.sendStatus(422);
  const status=await banco.transacao(async tx=>{
   const a=await tx.um("SELECT * FROM core_zen_conhecimento WHERE id=? AND arquivado=0",[id]);
   if(!a||!ler(req.wikiPerfil,a))return 404;
   const p=await perfilComAcesso(tx,req.usuario.id);
   if(!editar(p,a))return 403;
   if(Number(a.versao)!==base)return 409;
   const v=await tx.um("SELECT titulo,conteudo FROM core_zen_conhecimento_versao WHERE artigo_id=? AND versao=?",[id,origem]);
   if(!v)return 404;
   const r=await tx.executar("UPDATE core_zen_conhecimento SET versao=versao+1 WHERE id=? AND setor=? AND versao=? AND arquivado=0",[id,a.setor,base]);
   if(!r.alterados)return 409;
   await tx.executar("INSERT INTO core_zen_conhecimento_versao(artigo_id,versao,titulo,conteudo,autor_id,publicado_em,restaurada_de) VALUES (?,?,?,?,?,?,?)",[id,base+1,v.titulo,v.conteudo,req.usuario.id,agora(),origem]);
   return {status:303,avisados:await criarAvisosLeituraWiki(tx,id,base+1,req.usuario.id)};
  });
  if(typeof status==="number")return res.sendStatus(status);
  emitirAvisos(status);
  await registrarAuditoriaPersistente(banco,registrar,"administracao","wiki_versao_restaurada",req.usuario.id,id);
  return res.redirect(303,"/conhecimento/"+id+"/");
 });
 app.post("/conhecimento/:pk/editar/",auth,async(req,res)=>{
  const id=idDe(req.params.pk),a=id?await banco.um(sql+" WHERE a.id=? AND a.arquivado=0",[id]):null;
  if(!a||!ler(req.wikiPerfil,a))return naoEncontrado(res);
  if(!editar(req.wikiPerfil,a))return res.sendStatus(403);
  const titulo=texto(req.body.titulo,140),conteudo=texto(req.body.conteudo,30000),arquivar=req.body.acao==="arquivar";
  if(req.body.confirmar!=="1"||(!arquivar&&(titulo.length<5||conteudo.length<20)))return res.sendStatus(422);
  if(Number(req.body.versao)!==Number(a.versao))return res.sendStatus(409);
  const ok=await banco.transacao(async tx=>{
    if(!editar(await perfilComAcesso(tx,req.usuario.id),a))return {status:403};
    const r=await tx.executar("UPDATE core_zen_conhecimento SET "+(arquivar?"arquivado=1":"versao=versao+1")+" WHERE id=? AND versao=? AND arquivado=0",[id,a.versao]);
    if(!r.alterados)return false;
    if(!arquivar)await tx.executar("INSERT INTO core_zen_conhecimento_versao(artigo_id,versao,titulo,conteudo,autor_id,publicado_em) VALUES (?,?,?,?,?,?)",[id,Number(a.versao)+1,titulo,conteudo,req.usuario.id,agora()]);
    return {avisados:arquivar?[]:await criarAvisosLeituraWiki(tx,id,Number(a.versao)+1,req.usuario.id)};
  });
  if(!ok)return res.sendStatus(409);
  if(ok.status)return res.sendStatus(ok.status);
  emitirAvisos(ok);
  return res.redirect(303,arquivar?"/conhecimento/":"/conhecimento/"+id+"/");
 });
}
