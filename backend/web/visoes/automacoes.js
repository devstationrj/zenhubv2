import {exigirAdministracao} from "../seguranca.js";
import {ROTAS,url} from "../rotas.js";
import {criarRegra,simularRegra,arquivarRegra,painelAutomacoes} from "../../dominio/automacoes.js";
import {criarRecorrencia,pausarRecorrencia,painelRecorrencias} from "../../dominio/recorrencias.js";
import {auditoriaAutomacoes} from "../../dominio/automacoes-auditoria.js";

export function registrarAutomacoes(app,{banco,config}){
 const acesso=(req,res,next)=>req.usuario?.is_superuser&&!req.tvDedicada?next():res.sendStatus(403);
 const responder=(res,r)=>{
  if(r.negado)return res.sendStatus(403);
  if(r.inexistente)return res.sendStatus(404);
  if(r.conflito)return res.sendStatus(409);
  if(!r.ok)return res.status(400).type("text/plain").send("Regra ou simulação inválida. Use as opções do catálogo.");
  return res.redirect(303,url("automacoes"));
 };
 app.get(ROTAS.automacoes,exigirAdministracao,acesso,async(req,res)=>{
  const painel=await painelAutomacoes(banco,req.usuario.id);
  if(!painel)return res.sendStatus(403);
  res.set("Cache-Control","private, no-store");
  const recorrencias=await painelRecorrencias(banco,req.usuario.id,config.fuso);
  if(!recorrencias)return res.sendStatus(403);
  return res.renderizar("paginas/automacoes.html",{aba:"administracao",titulo:"Automações",...painel,recorrencias});
 });
 app.get(ROTAS.automacoes_auditoria,exigirAdministracao,acesso,async(req,res)=>{
  const painel=await auditoriaAutomacoes(banco,req.usuario.id,req.query.tipo,config.fuso);
  if(painel.negado)return res.sendStatus(403);
  if(painel.invalido)return res.sendStatus(400);
  res.set("Cache-Control","private, no-store");
  return res.renderizar("paginas/automacoes-auditoria.html",{aba:"administracao",titulo:"Auditoria de automações",...painel});
 });
 app.post(ROTAS.recorrencia_criar,exigirAdministracao,acesso,async(req,res)=>responder(res,await criarRecorrencia(banco,req.usuario.id,req.body,config.fuso)));
 app.post(ROTAS.recorrencia_pausar,exigirAdministracao,acesso,async(req,res)=>responder(res,await pausarRecorrencia(banco,req.usuario.id,req.params.pk)));
 app.post(ROTAS.automacao_criar,exigirAdministracao,acesso,async(req,res)=>{
  const {nome,gatilho,condicao,proposta}=req.body??{};
  if(typeof condicao!=="string"||typeof proposta!=="string"||condicao.split(":").length!==2||proposta.split(":").length!==2)return res.sendStatus(400);
  const [campo,valor]=condicao.split(":"),[acao,alvo]=proposta.split(":");
  return responder(res,await criarRegra(banco,req.usuario.id,{nome,gatilho,campo,valor,acao,alvo}));
 });
 app.post(ROTAS.automacao_simular,exigirAdministracao,acesso,async(req,res)=>responder(res,await simularRegra(banco,req.usuario.id,req.params.pk,req.body?.chave,req.body?.valor)));
 app.post(ROTAS.automacao_arquivar,exigirAdministracao,acesso,async(req,res)=>responder(res,await arquivarRegra(banco,req.usuario.id,req.params.pk)));
}
