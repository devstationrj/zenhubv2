// Super Admin e Admin têm publicação global na Wiki; delegação e revisão continuam independentes.
import {setorValido,nomeSetor} from "./corporativo.js";
import {podeAdministrar} from "./permissoes.js";

const liderSetorial=p=>Boolean(setorValido(p?.setor)&&(p.modoWiki==="oficial"?p.liderWiki===true:p.modoWiki!=="suspenso"&&p.papel==="gestor"));
export const podePublicarGlobalWiki=p=>Boolean(p?.papel==="diretoria"||p?.adminWiki===true);
export const podeGerirWiki=p=>podePublicarGlobalWiki(p)||liderSetorial(p);
export const podePublicarWiki=(p,setor)=>Boolean((setor==="todos"||setorValido(setor))&&(podePublicarGlobalWiki(p)||(liderSetorial(p)&&p.setor===setor&&setor!=="todos")));

// Autoridade de rascunho não equivale a publicação ou gestão da estrutura.
export const podeRascunharWiki=p=>podeGerirWiki(p)||Boolean(p?.modoWiki==="oficial"&&p.editorWiki&&setorValido(p.setor));
export const podeRascunharNoSetor=(p,setor)=>podePublicarWiki(p,setor)||Boolean(p?.modoWiki==="oficial"&&p.editorWiki&&p.setor===setor&&setorValido(setor));
export const podeDelegarWiki=(p,setor)=>Boolean(setorValido(setor)&&(p?.papel==="diretoria"||(p?.modoWiki==="oficial"&&p.liderWiki&&p.setor===setor)));
const sqlElegivel="SELECT u.id,u.username,r.nome FROM core_equipe e JOIN core_equipemembro m ON m.equipe_id=e.id JOIN core_responsavel r ON r.id=m.pessoa_id JOIN auth_user u ON u.id=r.usuario_id JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE e.id=? AND r.ativo=1 AND u.is_active=1 AND u.senha_provisoria=0 AND p.setor=? AND p.papel IN ('gestor','colaborador') AND NOT EXISTS (SELECT 1 FROM core_insights_tv tv WHERE tv.usuario_id=u.id)";
const liderElegivel=async(banco,equipe,setor)=>banco.um(sqlElegivel+" AND e.sem_lider=0 AND e.lider_id=r.id",[equipe,setor]);

export async function perfilEditorial(banco,perfil,usuarioId){
 if(!setorValido(perfil?.setor)||perfil.papel==="diretoria")return perfil;
 const vinculo=await banco.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor=?",[perfil.setor]);
 if(!vinculo)return {...perfil,modoWiki:"transitorio"};
 if(!vinculo.equipe_id)return {...perfil,modoWiki:"suspenso",liderWiki:false};
 const lider=await liderElegivel(banco,vinculo.equipe_id,perfil.setor);
 const liderWiki=Boolean(lider&&Number(lider.id)===Number(usuarioId));
 const editorWiki=!liderWiki&&Boolean(lider&&await banco.um(sqlElegivel+" AND u.id=? AND EXISTS (SELECT 1 FROM core_wiki_editor g WHERE g.setor=p.setor AND g.equipe_id=e.id AND g.usuario_id=u.id)",[vinculo.equipe_id,perfil.setor,usuarioId]));
 return {...perfil,modoWiki:"oficial",liderWiki,editorWiki};
}

// Serializa vinculação e alterações da mesma equipe, também em PostgreSQL.
export async function protegerEquipeOficial(tx,id,autorizado=false){
 await tx.executar("UPDATE core_equipe SET id=id WHERE id=?",[id]);
 if(!autorizado&&await tx.um("SELECT setor FROM core_org_setor_oficial WHERE equipe_id=?",[id]))throw Object.assign(new Error("Equipe oficial: somente Super Admin, Diretoria ou Admin pode alterar a liderança e os membros."),{status:403});
}
export async function vincularSetorOficial(banco,setor,equipeId){
 if(!setorValido(setor))throw Object.assign(new Error("Setor inválido."),{status:400});
 return banco.transacao(async tx=>{
  if(equipeId!==null){
   await protegerEquipeOficial(tx,equipeId,true);
   if(!await tx.um("SELECT id FROM core_equipe WHERE id=?",[equipeId]))throw Object.assign(new Error("Equipe inexistente."),{status:404});
   const usada=await tx.um("SELECT setor FROM core_org_setor_oficial WHERE equipe_id=?",[equipeId]);
   if(usada&&usada.setor!==setor)throw Object.assign(new Error("Equipe já vinculada a outro setor."),{status:409});
  }
  const anterior=await tx.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor=?",[setor]);
  if(anterior&&anterior.equipe_id!==equipeId)await tx.executar("DELETE FROM core_wiki_editor WHERE setor=?",[setor]);
  await tx.executar("INSERT INTO core_org_setor_oficial(setor,equipe_id) VALUES (?,?) ON CONFLICT(setor) DO UPDATE SET equipe_id=excluded.equipe_id",[setor,equipeId]);
 });
}

export function resumoGovernanca(usuario,perfil,{bloqueado=false,moduloWiki=true}={}){
 if(!usuario||!usuario.is_active||usuario.senha_provisoria||bloqueado)return {niveis:[],editorial:"Acesso bloqueado",escopo:"Nenhum"};
 const niveis=[];
 if(usuario.is_superuser)niveis.push({tier:"S",nome:"Super Admin"});
 else if(podeAdministrar(usuario))niveis.push({tier:"A",nome:"Admin"});
 if(perfil?.papel==="diretoria")niveis.push({tier:"A+",nome:"Diretoria"});
 else if(liderSetorial(perfil))niveis.push({tier:"B",nome:perfil.modoWiki==="oficial"?"Líder oficial de setor":"Gestor setorial (transitório)"});
 else if(perfil?.editorWiki&&perfil.modoWiki==="oficial")niveis.push({tier:"C",nome:"Editor setorial"});
 if(!niveis.length)niveis.push({tier:"D",nome:"Colaborador"});
 const efetivo=podeAdministrar(usuario)?{...perfil,adminWiki:true}:perfil;
 const publica=moduloWiki&&podeGerirWiki(efetivo),rascunho=moduloWiki&&podeRascunharWiki(efetivo);
 return {niveis,modo:perfil?.modoWiki??null,editorial:!moduloWiki?"Módulo restrito":publica?"Publicação autorizada":rascunho?"Rascunhos privados autorizados":"Somente leitura autorizada",escopo:!moduloWiki?"Nenhum":publica&&podePublicarGlobalWiki(efetivo)?"Toda a empresa e setores":rascunho?nomeSetor(perfil.setor):"Artigos permitidos pela política de leitura"};
}

export async function listarEditoresWiki(banco,setor){
 const v=await banco.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor=?",[setor]);
 if(!v?.equipe_id)return {candidatos:[],delegados:[],lider:null};
 const lider=await liderElegivel(banco,v.equipe_id,setor);
 const delegados=await banco.consultar("SELECT g.usuario_id AS id,u.username,g.criado_em FROM core_wiki_editor g JOIN auth_user u ON u.id=g.usuario_id WHERE g.setor=? ORDER BY u.username",[setor]);
 const candidatos=lider?(await banco.consultar(sqlElegivel+" ORDER BY r.nome,u.id",[v.equipe_id,setor])).filter(u=>Number(u.id)!==Number(lider.id)&&!delegados.some(g=>Number(g.id)===Number(u.id))):[];
 return {candidatos,delegados,lider};
}

export async function alterarEditorWiki(banco,{ator,setor,alvo,acao}){
 if(!setorValido(setor)||!Number.isSafeInteger(Number(alvo))||Number(alvo)<=0||!["conceder","revogar"].includes(acao)||Number(ator)===Number(alvo))return 400;
 return banco.transacao(async tx=>{
  const v=await tx.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor=?",[setor]);
  if(v?.equipe_id)await protegerEquipeOficial(tx,v.equipe_id,true);
  const conta=await tx.um("SELECT u.id,p.setor,p.papel FROM auth_user u JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE u.id=? AND u.is_active=1 AND u.senha_provisoria=0 AND NOT EXISTS (SELECT 1 FROM core_insights_tv tv WHERE tv.usuario_id=u.id)",[ator]);
  const perfil=conta?await perfilEditorial(tx,conta,ator):null;
  if(!podeDelegarWiki(perfil,setor))return 403;
  if(acao==="revogar"){
   await tx.executar("DELETE FROM core_wiki_editor WHERE setor=? AND usuario_id=?",[setor,alvo]);
   return 303;
  }
  const atual=await tx.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor=?",[setor]);
  if(!v?.equipe_id||atual?.equipe_id!==v.equipe_id)return 409;
  const lider=await liderElegivel(tx,v.equipe_id,setor);
  if(!lider)return 409;
  if(Number(lider.id)===Number(alvo)||!await tx.um(sqlElegivel+" AND u.id=?",[v.equipe_id,setor,alvo]))return 403;
  await tx.executar("INSERT INTO core_wiki_editor(setor,equipe_id,usuario_id,concedido_por,criado_em) VALUES (?,?,?,?,?) ON CONFLICT(setor,usuario_id) DO NOTHING",[setor,v.equipe_id,alvo,ator,new Date().toISOString()]);
  return 303;
 });
}
