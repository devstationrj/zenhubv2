import { podeAdministrar } from "./permissoes.js";

// Exclusivamente Super Admin, Admin ou perfil corporativo Diretoria.
// Registros de delegação legados não conferem autoridade.
export const podeGerirEstrutura=(usuario,perfil)=>Boolean(usuario?.is_active && !usuario.senha_provisoria && (podeAdministrar(usuario)||perfil?.papel==="diretoria"));
export async function acessoOrganograma(_banco,usuario,perfil){
  return podeGerirEstrutura(usuario,perfil);
}
export async function identidadeOrganograma(banco){
  const dados=await banco.consultar("SELECT chave,valor FROM core_configuracao WHERE chave IN ('org_nome','org_subtitulo','org_sigla')");
  const mapa=Object.fromEntries(dados.map(d=>[d.chave,d.valor]));
  return {nome:mapa.org_nome??"Zen",subtitulo:mapa.org_subtitulo??"Administração e desenvolvimento",sigla:mapa.org_sigla??"ZE"};
}
