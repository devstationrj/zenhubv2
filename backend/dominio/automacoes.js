// 08.1 — catálogo fechado e avaliação declarativa, exclusivamente em simulação.
// Não executa código arbitrário, não consulta conteúdo de chamados e não dispara ações.
import {randomUUID} from "node:crypto";
import {CATEGORIAS,IMPACTOS,SETORES as FILAS} from "./chamados.js";
import {SETORES,PRIORIDADES} from "./corporativo.js";

const escolhas=o=>Object.entries(o).map(([id,nome])=>({id,nome}));
const opcao=(id,nome,valores)=>({id,nome,valores});
const CATALOGO=[
 {id:"chamado_aberto",nome:"Chamado aberto",campos:[opcao("categoria","Categoria",CATEGORIAS.map(({id,nome})=>({id,nome}))),opcao("impacto","Impacto",escolhas(IMPACTOS)),opcao("tipo","Tipo",escolhas({incidente:"Incidente",solicitacao:"Solicitação"}))],acoes:[opcao("sugerir_prioridade","Sugerir prioridade",["P1","P2","P3","P4"].map(id=>({id,nome:id}))),opcao("sugerir_fila","Sugerir fila de atendimento",FILAS.map(({id,nome})=>({id,nome})))]},
 {id:"demanda_recebida",nome:"Demanda recebida",campos:[opcao("destino","Setor de destino",SETORES.map(({id,nome})=>({id,nome}))),opcao("prioridade","Prioridade informada",escolhas(PRIORIDADES))],acoes:[opcao("sugerir_prioridade","Sugerir prioridade",escolhas(PRIORIDADES))]}
];
const catalogoAutomacoes=()=>structuredClone(CATALOGO);
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const escolha=(itens,id)=>itens?.find(i=>i.id===id);
const definicao=r=>{
 const g=escolha(CATALOGO,r.gatilho),campo=escolha(g?.campos,r.campo),acao=escolha(g?.acoes,r.acao);
 if(!g||!campo||!acao||!escolha(campo.valores,r.valor)||!escolha(acao.valores,r.alvo))return null;
 return {g,campo,acao};
};
const autorizado=async (tx,ator)=>Boolean(Number.isSafeInteger(ator)&&ator>0&&await tx.um("SELECT u.id FROM auth_user u WHERE u.id=? AND u.is_active=1 AND u.senha_provisoria=0 AND u.is_superuser=1 AND NOT EXISTS (SELECT 1 FROM core_insights_tv t WHERE t.usuario_id=u.id)",[ator]));
// Função pura: o evento vem do simulador, não de um webhook ou entrada de código.
export function avaliarAutomacao(regra,evento){
 const d=definicao(regra);
 if(!d||evento?.gatilho!==regra.gatilho||!escolha(d.campo.valores,evento.valor))return {invalido:true};
 return {corresponde:evento.valor===regra.valor,proposta:evento.valor===regra.valor?{acao:regra.acao,alvo:regra.alvo}:null};
}
export async function criarRegra(banco,ator,dados){
 const nome=typeof dados.nome==="string"?dados.nome.trim():"";
 if(!nome||nome.length>100||/[\x00-\x1f\x7f]/.test(nome)||!definicao(dados))return {invalido:true};
 return banco.transacao(async tx=>{
  if(!await autorizado(tx,ator))return {negado:true};
  const id=randomUUID();
  await tx.inserir("core_automacao_regra",{id,nome,gatilho:dados.gatilho,campo:dados.campo,valor:dados.valor,acao:dados.acao,alvo:dados.alvo,criado_por:ator,criado:Date.now()},{retorno:null});
  return {ok:true,id};
 });
}
export async function simularRegra(banco,ator,id,chave,valor){
 if(!uuid(id)||!uuid(chave))return {invalido:true};
 return banco.transacao(async tx=>{
  if(!await autorizado(tx,ator))return {negado:true};
  const existente=await tx.um("SELECT regra_id,ator_id,valor,corresponde FROM core_automacao_simulacao WHERE id=?",[chave]);
  const repeticao=r=>r.regra_id===id&&Number(r.ator_id)===ator&&r.valor===valor?{ok:true,repetido:true,corresponde:Boolean(r.corresponde)}:{conflito:true};
  if(existente)return repeticao(existente);
  // Mesmo bloqueio usado pelo arquivamento: não iniciar uma simulação nova de regra arquivada.
  const lock=await tx.executar("UPDATE core_automacao_regra SET nome=nome WHERE id=? AND arquivado IS NULL",[id]);
  if(!lock.alterados)return {inexistente:true};
  const regra=await tx.um("SELECT * FROM core_automacao_regra WHERE id=?",[id]);
  const r=avaliarAutomacao(regra,{gatilho:regra.gatilho,valor});
  if(r.invalido)return r;
  const inserida=await tx.executar("INSERT INTO core_automacao_simulacao(id,regra_id,ator_id,valor,corresponde,criado) VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING",[chave,id,ator,valor,Number(r.corresponde),Date.now()]);
  if(!inserida.alterados)return repeticao(await tx.um("SELECT regra_id,ator_id,valor,corresponde FROM core_automacao_simulacao WHERE id=?",[chave]));
  return {ok:true,corresponde:r.corresponde};
 });
}
export async function arquivarRegra(banco,ator,id){
 if(!uuid(id))return {invalido:true};
 return banco.transacao(async tx=>{
  if(!await autorizado(tx,ator))return {negado:true};
  const r=await tx.executar("UPDATE core_automacao_regra SET arquivado=?,arquivado_por=? WHERE id=? AND arquivado IS NULL",[Date.now(),ator,id]);
  return r.alterados?{ok:true}:{inexistente:true};
 });
}
export async function painelAutomacoes(banco,ator){
 if(!await autorizado(banco,ator))return null;
 const regras=await banco.consultar("SELECT * FROM core_automacao_regra ORDER BY criado DESC,id DESC LIMIT 100");
 const historico=await banco.consultar("SELECT s.*,r.nome AS regra_nome,r.gatilho,r.campo,r.acao,r.alvo,r.valor AS esperado FROM core_automacao_simulacao s JOIN core_automacao_regra r ON r.id=s.regra_id ORDER BY s.criado DESC,s.id DESC LIMIT 50");
 const rotular=(r,valor=r.valor)=>{
  const d=definicao({...r,valor:r.esperado??r.valor});
  return {gatilho_nome:d?.g.nome,campo_nome:d?.campo.nome,valor_nome:escolha(d?.campo.valores,valor)?.nome,acao_nome:d?.acao.nome,alvo_nome:escolha(d?.acao.valores,r.alvo)?.nome};
 };
 return {catalogo:catalogoAutomacoes(),regras:regras.map(r=>({...r,...rotular(r),valores:definicao(r)?.campo.valores??[],chave:randomUUID()})),historico:historico.map(r=>({...r,...rotular(r),resultado:r.corresponde?"Correspondeu":"Não correspondeu"}))};
}
