import { nomeSetor } from "./corporativo.js";
import { artigosConhecimentoVisiveis } from "../web/visoes/conhecimento.js";

// Confirmações manuais são orientativas: não são auditoria de segurança nem liberam acesso.
function etapasDisponiveis(req){
 return [
  {id:"perfil",titulo:"Revisar meu perfil",detalhe:"Nome, foto e informações profissionais.",href:"/contas/perfil/"},
  {id:"seguranca",titulo:"Revisar segurança da conta",detalhe:"Senha, sessões e autenticação em duas etapas, quando disponível.",href:"/contas/sessoes/"},
  ...(req.veAba("equipe")?[{id:"equipe",titulo:"Conhecer minha equipe",detalhe:"Consulte a estrutura e os contatos autorizados.",href:"/equipe/"}]:[]),
  {id:"preferencias",titulo:"Revisar minhas preferências",detalhe:"Organização da página inicial, notificações e integrações de agenda.",href:"/primeiros-passos/#preferencias"}
 ];
}
export async function onboardingPessoal(banco,req,{resumo=false}={}){
 const uid=req.usuario.id;
 const marcas=new Set((await banco.consultar("SELECT etapa FROM core_onboarding_pessoal WHERE usuario_id=?",[uid])).map(x=>x.etapa));
 if(resumo&&marcas.has("ocultar"))return {oculto:true};
 const etapas=etapasDisponiveis(req).map(e=>({...e,feito:marcas.has(e.id)}));
 let artigos=[];
 if(req.veAba("mural")){
  const publicados=await artigosConhecimentoVisiveis(banco,req.corp,{categoria:"onboarding"});
  if(publicados.length){
   const leituras=new Set((await banco.consultar("SELECT l.artigo_id,l.versao FROM core_zen_conhecimento_leitura l JOIN core_zen_conhecimento a ON a.id=l.artigo_id AND a.versao=l.versao WHERE l.usuario_id=? AND a.arquivado=0 AND a.categoria='onboarding'",[uid])).map(x=>String(x.artigo_id)+":"+String(x.versao)));
   artigos=publicados.map(a=>({id:a.id,titulo:a.titulo,setor:a.setor_nome,versao:a.versao,feito:leituras.has(String(a.id)+":"+String(a.versao))}));
  }
 }
 const feitos=etapas.filter(e=>e.feito).length+artigos.filter(a=>a.feito).length,total=etapas.length+artigos.length;
 return {etapas,artigos,feitos,total,percentual:total?Math.round(100*feitos/total):0,oculto:marcas.has("ocultar"),setor:req.corp?.setor?nomeSetor(req.corp.setor):""};
}
export async function atualizarOnboarding(banco,req,acao,etapa){
 const uid=req.usuario.id;
 if(acao==="reiniciar"){await banco.executar("DELETE FROM core_onboarding_pessoal WHERE usuario_id=?",[uid]);return true;}
 if(acao==="ocultar"||acao==="mostrar")etapa="ocultar";
 else if(!["marcar","desmarcar"].includes(acao)||!etapasDisponiveis(req).some(e=>e.id===etapa))return false;
 if(acao==="ocultar"||acao==="marcar")await banco.executar("INSERT INTO core_onboarding_pessoal(usuario_id,etapa) VALUES (?,?) ON CONFLICT(usuario_id,etapa) DO NOTHING",[uid,etapa]);
 else await banco.executar("DELETE FROM core_onboarding_pessoal WHERE usuario_id=? AND etapa=?",[uid,etapa]);
 return true;
}
