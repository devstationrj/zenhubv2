import { podeAdministrar } from "./permissoes.js";
import { pleno } from "./corporativo.js";

export const podeGerirEstrutura=(usuario,perfil,delegado=false)=>Boolean(usuario?.is_active && !usuario.senha_provisoria && (podeAdministrar(usuario)||pleno(perfil)||delegado));
export async function acessoOrganograma(banco,usuario,perfil){
  if(!usuario||usuario.senha_provisoria)return false;
  if(podeGerirEstrutura(usuario,perfil))return true;
  const registro=await banco.um("SELECT usuario_id FROM core_org_editor WHERE usuario_id=?",[usuario.id]);
  return podeGerirEstrutura(usuario,perfil,Boolean(registro));
}
export async function identidadeOrganograma(banco){
  const dados=await banco.consultar("SELECT chave,valor FROM core_configuracao WHERE chave IN ('org_nome','org_subtitulo','org_sigla')");
  const mapa=Object.fromEntries(dados.map(d=>[d.chave,d.valor]));
  return {nome:mapa.org_nome??"Zen",subtitulo:mapa.org_subtitulo??"Administração e desenvolvimento",sigla:mapa.org_sigla??"ZE"};
}
