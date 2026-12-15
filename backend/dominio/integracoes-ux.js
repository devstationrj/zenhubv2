// Integração por referências internas. Nenhuma referência concede acesso.
import { url } from "../web/rotas.js";
import { acessoPeloCartao } from "./quadros.js";
import { pleno,ve } from "./corporativo.js";
import { podeGerirWiki } from "./governanca.js";
import { papeisTI,podeVer } from "./chamados.js";
import { acessoAConversa } from "./chat.js";
const positivo=v=>typeof v==="string"&&/^\d{1,12}$/.test(v)&&Number(v)>0?Number(v):null;
const referencia=(path)=>"Referência Central Zen: "+path;
export function extrairReferencias(texto){
  const permitida=/^\/((?:trabalho|chamados|chat|agenda|esteira)\/\d+|demandas\/cartoes\/\d+|arquivos\/\d+\/baixar)\/$/;
  return [...new Set(String(texto||"").split(/\r?\n/).map(l=>l.trim()).filter(l=>l.startsWith("Referência Central Zen: ")).map(l=>l.slice("Referência Central Zen: ".length)).filter(l=>permitida.test(l)))].slice(0,10);
}
export async function chamadoOrigem(banco,req,raw){
  const id=positivo(raw);if(!id||!req.veAba("chamados"))return null;
  const c=await banco.um("SELECT id,tipo,setor,solicitante_id,responsavel_id FROM core_ti_chamado WHERE id=?",[id]);
  const roles=await papeisTI(banco,req.usuario);
  return c&&podeVer(req.usuario,roles,c)?c:null;
}
export async function compromissoDeOrigem(banco,req){
  const origem=req.query.origem,id=positivo(req.query.registro);
  if(!id)return null;
  if(origem==="demanda"){
    if(!req.corp||!(req.corp.setor||pleno(req.corp)))return null;
    const d=await banco.um("SELECT id,prazo,origem,destino FROM core_corp_demanda WHERE id=?",[id]);
    if(!d||!ve(req.corp,d))return null;
    return {titulo:"Acompanhar demanda interna #"+id,data:d.prazo||undefined,observacoes:referencia(url("corp_detalhe",id))};
  }
  if(origem==="cartao"&&req.veAba("demandas")){
    if(!await acessoPeloCartao(banco,req.usuario,id))return null;
    const c=await banco.um("SELECT id,prazo FROM core_cartao WHERE id=?",[id]);
    return c?{titulo:"Acompanhar demanda #"+id,data:c.prazo||undefined,observacoes:referencia(url("cartao_detalhe",id))}:null;
  }
  return null;
}
export async function rascunhoDeOrigem(banco,req){
  if(req.query.origem==="chamado"){
    if(!req.veAba("demandas"))return null;
    const c=await chamadoOrigem(banco,req,req.query.registro);
    if(!c)return null;
    return {titulo:"Acompanhar chamado TI-"+String(c.id).padStart(5,"0"),texto:"Descreva apenas a ação que pode ser compartilhada com o quadro escolhido. Não copie notas internas, evidências ou dados pessoais.\n\n"+referencia(url("chamado_detalhe",c.id))};
  }
  if(req.query.origem==="chat"&&req.veAba("chat")){
    const cid=positivo(req.query.conversa),mid=positivo(req.query.mensagem);
    if(!cid||!mid||!await acessoAConversa(banco,req.usuario,cid))return null;
    const membro=await banco.um("SELECT apagado_em FROM core_conversamembro WHERE conversa_id=? AND usuario_id=?",[cid,req.usuario.id]);
    const corte=membro?.apagado_em;
    const m=await banco.um("SELECT id FROM core_mensagem WHERE id=? AND conversa_id=?"+(corte?" AND criado_em>?":""),corte?[mid,cid,corte]:[mid,cid]);
    if(!m)return null;
    return {titulo:"Ação a partir da conversa",texto:"Descreva a ação combinada, sem reproduzir conteúdo privado.\n\n"+referencia(url("conversa",cid))+"\nMensagem de origem: #"+mid};
  }
  if(req.query.origem==="reuniao"&&req.veAba("chat")){
    const id=req.query.sala;
    if(typeof id!=="string"||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id))return null;
    const r=await banco.um("SELECT a.id FROM core_meet_agenda a JOIN core_meet_convite c ON c.reuniao_id=a.id WHERE a.id=? AND c.usuario_id=?",[id,req.usuario.id]);
    if(!r)return null;
    return {titulo:"Ação definida em reunião",texto:"Decisão:\n\nResponsável e próximos passos:\n\nReunião de origem: "+id};
  }
  return null;
}

// A ata é um modelo vazio, não uma transcrição. O identificador da sala não entra no artigo.
export async function modeloAtaDeReuniao(banco,req){
  if(!req.veAba("chat")||!req.veAba("mural")||!podeGerirWiki(req.wikiPerfil??req.corp))return null;
  if(req.query.origem!=="reuniao")return null;
  const origem=await rascunhoDeOrigem(banco,req);
  if(!origem)return null;
  return {titulo:"Ata de reunião",categoria:"procedimento",conteudo:"# Pauta\n\n## Decisões autorizadas para publicação\n\n## Ações e responsáveis\n\n## Prazos\n\n## Próxima revisão\n"};
}
