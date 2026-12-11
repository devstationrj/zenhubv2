// 09.1 — política compartilhada entre HTTP, entrega SSE e consulta administrativa.
// Não substitui a autorização de cada registro, ação, fonte ou fila.
import {abasDaConta,abasLiberadas,veAba} from "../dominio/configuracao.js";
import {perfilCorporativo,pleno} from "../dominio/corporativo.js";
import {acessoOrganograma} from "../dominio/organograma.js";

export async function carregarAcessoEfetivo(banco,usuario,{verificarTV=true}={}){
 const bloqueado=!usuario||!usuario.is_active?"Conta ausente ou inativa":usuario.senha_provisoria?"Senha provisória":verificarTV&&await banco.um("SELECT usuario_id FROM core_insights_tv WHERE usuario_id=?",[usuario.id])?"Conta exclusiva de TV":null;
 const liberadas=bloqueado?{}:await abasLiberadas(banco);
 const efetivas=bloqueado?{}:await abasDaConta(banco,usuario,liberadas);
 const corp=bloqueado?null:await perfilCorporativo(banco,usuario.id);
 const organograma=!bloqueado&&await acessoOrganograma(banco,usuario,corp);
 const decidir=aba=>{
  if(bloqueado)return {permitido:false,motivo:bloqueado};
  if(aba==="equipe"&&organograma)return {permitido:true,motivo:"Gestão de organograma autorizada"};
  if(["chat","agenda"].includes(aba)&&corp&&(corp.setor||pleno(corp)))return {permitido:true,motivo:"Comunicação corporativa"};
  if(!usuario.is_superuser&&corp&&!pleno(corp)&&corp.setor!=="marketing"&&["metricas","influenciadores","perfis"].includes(aba))return {permitido:false,motivo:"Restrição setorial de Marketing"};
  const permitido=veAba(usuario,aba,efetivas);
  return {permitido,motivo:usuario.is_superuser?"Superusuário":efetivas.semEquipe?"Sem equipe":permitido?"Política de abas vigente":"Nível ou política de abas não permite"};
 };
 return {liberadas,corp,organograma,bloqueado,decidir,ve:aba=>decidir(aba).permitido};
}
