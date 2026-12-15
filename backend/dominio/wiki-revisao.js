// Fluxo editorial: cada tentativa é um snapshot; a decisão não modifica seu conteúdo.
import {perfilEditorial,podeDelegarWiki,podeRascunharNoSetor} from "./governanca.js";
import {setorValido} from "./corporativo.js";
import {criarAvisosWiki,criarAvisosLeituraWiki} from "./wiki-avisos.js";
const data=()=>new Date().toISOString();
const categorias=new Set(["procedimento","politica","treinamento","onboarding"]);
const texto=(v,n)=>typeof v==="string"?v.replace(/\u0000/g,"").trim().slice(0,n):"";
const inteiro=v=>typeof v==="string"&&/^\d{1,10}$/.test(v)&&Number(v)>0&&Number(v)<=2147483647?Number(v):null;
const mesmo=(a,b)=>a!=null&&b!=null&&Number(a)===Number(b);
const falha=status=>({status});
const perfilAtual=async(b,uid)=>{
 const p=await b.um("SELECT p.setor,p.papel FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.id=? AND u.is_active=1 AND u.senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv tv WHERE tv.usuario_id=u.id)",[uid]);
 return p?perfilEditorial(b,p,uid):null;
};
const equipeAtual=async(b,setor)=>(await b.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor=?",[setor]))?.equipe_id??null;
const podeEnviar=p=>Boolean(p?.modoWiki==="oficial"&&p.editorWiki&&setorValido(p.setor));
const revisar=(p,r)=>podeDelegarWiki(p,r.setor);
const proprio=(p,r,uid)=>mesmo(r.autor_id,uid)&&p?.modoWiki==="oficial"&&p.setor===r.setor&&podeRascunharNoSetor(p,r.setor);
const paiValido=async(b,setor,id)=>id==null||Boolean(await b.um("SELECT id FROM core_zen_conhecimento WHERE id=? AND setor=? AND pai_id IS NULL AND arquivado=0",[id,setor]));

// O escopo vem exclusivamente do perfil efetivo; filtros nunca ampliam acesso.
// Os contadores abrangem todas as tentativas do recorte setorial, não só a página.
export async function listarRevisoesWiki(banco,p,uid,{setor="",estado="",antes=null}={}){
 const diretoria=p?.papel==="diretoria",lider=p?.modoWiki==="oficial"&&p.liderWiki,editor=podeEnviar(p);
 if(!diretoria&&!lider&&!editor)return {status:403};
 if(typeof setor!=="string"||typeof estado!=="string"||setor&&!setorValido(setor)||estado&&!["pendente","devolvido","publicado"].includes(estado)||antes!==null&&(!Number.isSafeInteger(antes)||antes<=0))return {status:400};
 if(!diretoria&&setor&&setor!==p.setor)return {status:403};
 const setorEfetivo=diretoria?setor:p.setor;
 const filtros=[],args=[];
 if(setorEfetivo){filtros.push("setor=?");args.push(setorEfetivo);}
 if(editor&&!diretoria&&!lider){filtros.push("autor_id=?");args.push(uid);}
 const where=f=>f.length?" WHERE "+f.join(" AND "):"";
 const totais={pendente:0,devolvido:0,publicado:0};
 for(const r of await banco.consultar("SELECT estado,COUNT(*) AS n FROM core_wiki_revisao"+where(filtros)+" GROUP BY estado",args))if(Object.hasOwn(totais,r.estado))totais[r.estado]=Number(r.n);
 const f=[...filtros],v=[...args];
 if(estado){f.push("estado=?");v.push(estado);}
 if(antes!==null){f.push("id<?");v.push(antes);}
 const rows=await banco.consultar("SELECT id,setor,titulo,estado,criado_em,anterior_id,artigo_id,alvo_id,versao_base,versao_publicada FROM core_wiki_revisao"+where(f)+" ORDER BY id DESC LIMIT 31",v);
 const lista=rows.slice(0,30),proximo=rows.length>30?Number(lista.at(-1).id):null;
 const rascunho=await banco.um("SELECT setor,titulo,atualizado_em FROM core_zen_conhecimento_rascunho WHERE usuario_id=?",[uid]);
 const pubf=["a.arquivado=0"],pubv=[];
 if(setorEfetivo){pubf.push("a.setor=?");pubv.push(setorEfetivo);}
 if(editor&&!diretoria&&!lider){pubf.push("a.criado_por=?");pubv.push(uid);}
 const publicacoes=await banco.consultar("SELECT a.id,a.setor,a.versao,v.titulo,v.publicado_em FROM core_zen_conhecimento a JOIN core_zen_conhecimento_versao v ON v.artigo_id=a.id AND v.versao=a.versao"+where(pubf)+" ORDER BY v.publicado_em DESC,a.id DESC LIMIT 8",pubv);
 return {status:200,lista,proximo,totais,publicacoes,rascunho:rascunho&&podeRascunharNoSetor(p,rascunho.setor)?rascunho:null,setor:setorEfetivo,estado,escopo:diretoria?"Institucional":lider?"Meu setor":"Minhas submissões"};
}
export async function detalheRevisaoWiki(banco,p,uid,id){
 const r=await banco.um("SELECT * FROM core_wiki_revisao WHERE id=?",[id]);
 if(!r||!revisar(p,r)&&!proprio(p,r,uid))return null;
 const seguinte=Boolean(await banco.um("SELECT id FROM core_wiki_revisao WHERE anterior_id=?",[id]));
 const equipe=await equipeAtual(banco,r.setor);
 const base=r.alvo_id?await banco.um("SELECT v.titulo,v.conteudo FROM core_zen_conhecimento_versao v JOIN core_zen_conhecimento a ON a.id=v.artigo_id WHERE v.artigo_id=? AND v.versao=? AND a.setor=?",[r.alvo_id,r.versao_base,r.setor]):null;
 return {...r,base,pode_decidir:revisar(p,r)&&!mesmo(r.autor_id,uid)&&r.estado==="pendente",pode_reenviar:proprio(p,r,uid)&&podeEnviar(p)&&r.estado==="devolvido"&&!seguinte&&mesmo(equipe,r.equipe_id),reenviado:seguinte};
}

export async function enviarRevisaoWiki(banco,{uid,body,anterior=null}){
 if(body.confirmar!=="1")return falha(422);
 const titulo=texto(body.titulo,140),conteudo=texto(body.conteudo,30000);let categoria=texto(body.categoria,20);
 const raw=body.pai_id;let pai=raw===undefined||raw===null||raw===""?null:Number(raw);
 if(titulo.length<5||conteudo.length<20||!categorias.has(categoria)||pai!==null&&(!/^\d{1,10}$/.test(String(raw))||!Number.isSafeInteger(pai)||pai<=0||pai>2147483647))return falha(422);
 return banco.transacao(async tx=>{
  // Serializa envios da mesma conta, inclusive duplo clique em PostgreSQL.
  await tx.executar("UPDATE auth_user SET id=id WHERE id=?",[uid]);
  const p=await perfilAtual(tx,uid);
  if(!podeEnviar(p))return falha(403);
  const setor=p.setor,equipe=await equipeAtual(tx,setor);
  if(!equipe)return falha(409);
  let alvo=body.alvo_id===undefined?null:inteiro(body.alvo_id),versao=body.versao_base===undefined?null:inteiro(body.versao_base);
  if((body.alvo_id!==undefined&&!alvo)||(body.versao_base!==undefined&&!versao)||Boolean(alvo)!==Boolean(versao))return falha(422);
  if(anterior!==null){
   const r=await tx.um("SELECT * FROM core_wiki_revisao WHERE id=?",[anterior]);
   if(!r||!proprio(p,r,uid))return falha(404);
   if(r.estado!=="devolvido"||!mesmo(r.equipe_id,equipe)||await tx.um("SELECT id FROM core_wiki_revisao WHERE anterior_id=?",[anterior]))return falha(409);
   if(alvo!==null&&!mesmo(alvo,r.alvo_id))return falha(422);
   alvo=r.alvo_id??null;versao=r.versao_base??null;
  }
  if(await tx.um("SELECT id FROM core_wiki_revisao WHERE autor_id=? AND setor=? AND estado='pendente'",[uid,setor]))return falha(409);
  if(alvo!==null){
   const artigo=await tx.um("SELECT * FROM core_zen_conhecimento WHERE id=? AND setor=? AND arquivado=0",[alvo,setor]);
   if(!artigo)return falha(404);
   if(!mesmo(artigo.versao,versao))return falha(409);
   categoria=artigo.categoria;pai=artigo.pai_id;
  }
  if(!await paiValido(tx,setor,pai))return falha(422);
  const id=await tx.inserir("core_wiki_revisao",{setor,equipe_id:equipe,autor_id:uid,anterior_id:anterior,pai_id:pai,alvo_id:alvo,versao_base:versao,categoria,titulo,conteudo,estado:"pendente",criado_em:data()});
  return {status:303,id,avisados:await criarAvisosWiki(tx,id,"pendente")};
 });
}

export async function decidirRevisaoWiki(banco,{uid,id,acao,motivo,confirmar}){
 const nota=texto(motivo,1000);
 if(!["devolver","aprovar"].includes(acao)||confirmar!=="1"||(acao==="devolver"&&nota.length<10))return falha(422);
 return banco.transacao(async tx=>{
  // Serializa decisões concorrentes; nenhuma publicação duplicada.
  await tx.executar("UPDATE core_wiki_revisao SET id=id WHERE id=?",[id]);
  const r=await tx.um("SELECT * FROM core_wiki_revisao WHERE id=?",[id]);
  const p=await perfilAtual(tx,uid);
  if(!r||!revisar(p,r)&&!proprio(p,r,uid))return falha(404);
  if(!revisar(p,r)||mesmo(r.autor_id,uid))return falha(403);
  if(r.estado!=="pendente")return falha(409);
  const stamp=data();
  if(acao==="devolver"){
   await tx.executar("UPDATE core_wiki_revisao SET estado='devolvido',decisor_id=?,decidido_em=?,motivo=? WHERE id=? AND estado='pendente'",[uid,stamp,nota,id]);
   return {status:303,id,avisados:await criarAvisosWiki(tx,id,"devolvido")};
  }
  const autor=r.autor_id?await perfilAtual(tx,r.autor_id):null;
  if(!mesmo(await equipeAtual(tx,r.setor),r.equipe_id)||!autor||autor.modoWiki!=="oficial"||autor.setor!==r.setor||!podeRascunharNoSetor(autor,r.setor)||!await paiValido(tx,r.setor,r.pai_id))return falha(409);
  let artigo,versao;
  if(r.alvo_id){
   artigo=r.alvo_id;versao=Number(r.versao_base)+1;
   const atualizou=await tx.executar("UPDATE core_zen_conhecimento SET versao=versao+1 WHERE id=? AND setor=? AND versao=? AND arquivado=0",[artigo,r.setor,r.versao_base]);
   if(!atualizou.alterados)return falha(409);
  }else{
   artigo=await tx.inserir("core_zen_conhecimento",{setor:r.setor,categoria:r.categoria,pai_id:r.pai_id,criado_por:r.autor_id});versao=1;
  }
  await tx.executar("INSERT INTO core_zen_conhecimento_versao(artigo_id,versao,titulo,conteudo,autor_id,publicado_em) VALUES (?,?,?,?,?,?)",[artigo,versao,r.titulo,r.conteudo,r.autor_id,stamp]);
  const mudou=await tx.executar("UPDATE core_wiki_revisao SET estado='publicado',decisor_id=?,decidido_em=?,motivo=?,artigo_id=?,versao_publicada=? WHERE id=? AND estado='pendente'",[uid,stamp,nota,r.alvo_id?null:artigo,versao,id]);
  if(!mudou.alterados)throw Error("Decisão editorial concorrente");
  return {status:303,id,artigo,avisados:[...new Set([...await criarAvisosWiki(tx,id,"publicado"),...await criarAvisosLeituraWiki(tx,artigo,versao,uid)])]};
 });
}
