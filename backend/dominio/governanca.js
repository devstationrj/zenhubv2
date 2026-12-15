// Autoridade editorial independente do grupo técnico.
import {setorValido,nomeSetor} from "./corporativo.js";
import {podeAdministrar} from "./permissoes.js";

const liderSetorial=p=>Boolean(setorValido(p?.setor)&&(p.modoWiki==="oficial"?p.liderWiki===true:p.modoWiki!=="suspenso"&&p.papel==="gestor"));
export const podeGerirWiki=p=>p?.papel==="diretoria"||liderSetorial(p);
export const podePublicarWiki=(p,setor)=>Boolean((setor==="todos"||setorValido(setor))&&(p?.papel==="diretoria"||(liderSetorial(p)&&p.setor===setor&&setor!=="todos")));

export async function perfilEditorial(banco,perfil,usuarioId){
 if(!setorValido(perfil?.setor)||perfil.papel==="diretoria")return perfil;
 const vinculo=await banco.um("SELECT equipe_id FROM core_org_setor_oficial WHERE setor=?",[perfil.setor]);
 if(!vinculo)return {...perfil,modoWiki:"transitorio"};
 if(!vinculo.equipe_id)return {...perfil,modoWiki:"suspenso",liderWiki:false};
 const lider=await banco.um("SELECT u.id FROM core_equipe e JOIN core_equipemembro m ON m.equipe_id=e.id AND m.pessoa_id=e.lider_id JOIN core_responsavel r ON r.id=e.lider_id JOIN auth_user u ON u.id=r.usuario_id JOIN core_corp_perfil p ON p.usuario_id=u.id WHERE e.id=? AND e.sem_lider=0 AND r.ativo=1 AND u.is_active=1 AND u.senha_provisoria=0 AND p.setor=? AND p.papel IN ('gestor','colaborador') AND u.id=?",[vinculo.equipe_id,perfil.setor,usuarioId]);
 return {...perfil,modoWiki:"oficial",liderWiki:Boolean(lider)};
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
 if(!niveis.length)niveis.push({tier:"D",nome:"Colaborador"});
 const publica=moduloWiki&&podeGerirWiki(perfil);
 return {niveis,modo:perfil?.modoWiki??null,editorial:!moduloWiki?"Módulo restrito":publica?"Publicação autorizada":"Somente leitura autorizada",escopo:!moduloWiki?"Nenhum":publica&&perfil.papel==="diretoria"?"Toda a empresa e setores":publica?nomeSetor(perfil.setor):"Artigos permitidos pela política de leitura"};
}
