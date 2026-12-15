// 11.01 — autoridade editorial independente do grupo técnico.
import {setorValido,nomeSetor} from "./corporativo.js";
import {podeAdministrar} from "./permissoes.js";

// Compatibilidade v10: gestor setorial é publicador transitório.
// Na 11.02, a liderança oficial passa a determinar a autoridade.
export const podeGerirWiki=p=>p?.papel==="diretoria"||(p?.papel==="gestor"&&setorValido(p.setor));
export const podePublicarWiki=(p,setor)=>Boolean((setor==="todos"||setorValido(setor))&&(p?.papel==="diretoria"||(p?.papel==="gestor"&&p.setor===setor&&setor!=="todos")));

// Resumo somente leitura. Não concede abas, papéis, filas ou acesso a registros.
// A conta pode exercer mais de uma função; não há herança pela letra do tier.
export function resumoGovernanca(usuario,perfil,{bloqueado=false,moduloWiki=true}={}){
 if(!usuario||!usuario.is_active||usuario.senha_provisoria||bloqueado)return {niveis:[],editorial:"Acesso bloqueado",escopo:"Nenhum"};
 const niveis=[];
 if(usuario.is_superuser)niveis.push({tier:"S",nome:"Super Admin"});
 else if(podeAdministrar(usuario))niveis.push({tier:"A",nome:"Admin"});
 if(perfil?.papel==="diretoria")niveis.push({tier:"A+",nome:"Diretoria"});
 else if(perfil?.papel==="gestor"&&setorValido(perfil.setor))niveis.push({tier:"B",nome:"Gestor setorial (transitório)"});
 if(!niveis.length)niveis.push({tier:"D",nome:"Colaborador"});
 // C só será atribuído após delegação explícita (11.03).
 const publica=moduloWiki&&podeGerirWiki(perfil);
 return {niveis,editorial:!moduloWiki?"Módulo restrito":publica?"Publicação autorizada":"Somente leitura autorizada",escopo:!moduloWiki?"Nenhum":publica&&perfil.papel==="diretoria"?"Toda a empresa e setores":publica?nomeSetor(perfil.setor):"Artigos permitidos pela política de leitura"};
}
