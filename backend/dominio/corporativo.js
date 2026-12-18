// Escopo explícito: o nível administrativo legado não concede acesso corporativo pleno.
// A exceção é o setor de T.I. (17/12/2026): mantém o portal e, por isso, vê e opera as
// demandas de todos os setores, como a Diretoria. Ver também superusuario-setor.js.
export const SETORES=[
  {id:"sucesso",nome:"Sucesso do Cliente",categorias:["Retorno interno","Reclamações","Melhoria de procedimentos"],foco:"Tempo de retorno e reincidência"},
  {id:"marketing",nome:"Marketing",categorias:["Peças e materiais","Campanhas","Aprovação de conteúdo"],foco:"Entregas, revisões e tempo de produção"},
  {id:"financeiro",nome:"Financeiro",categorias:["Conferência","Solicitação de pagamento","Aprovação administrativa"],foco:"Pendências e prazo de conferência"},
  {id:"comercial",nome:"Comercial",categorias:["Apoio comercial","Treinamento","Materiais"],foco:"Apoio interno e capacitações"},
  {id:"cadastro",nome:"Cadastro",categorias:["Conferência","Correção","Pendência documental"],foco:"Devoluções e tempo de tratamento"},
  {id:"cac",nome:"CAC",categorias:["Dúvida encaminhada","Procedimento","Treinamento"],foco:"Encaminhamentos e tempo de retorno"},
  {id:"sinistro",nome:"Sinistro",categorias:["Pendência interna","Conferência documental","Alinhamento"],foco:"Pendências por etapa"},
  {id:"faturas",nome:"Faturas",categorias:["Verificação de cobrança","Segunda via","Regularização"],foco:"Demandas por motivo e atraso"},
  {id:"rastreamento",nome:"Rastreamento",categorias:["Alinhamento de instalação","Equipamento","Melhoria de processo"],foco:"Prazos internos e entregas"},
  {id:"ti",nome:"TI",categorias:["Backlog de desenvolvimento","Documentação","Teste e manutenção"],foco:"Backlog, entregas e retrabalho"}
];
export const ESTADOS={recebida:"Recebida",execucao:"Em execução",dependencia:"Aguardando informação",validacao:"Em validação",concluida:"Concluída",cancelada:"Cancelada"};
export const PRIORIDADES={baixa:"Baixa",normal:"Normal",alta:"Alta"};
// Metas iniciais internas, em dias corridos, somente quando o solicitante optar.
// Não são prazos regulatórios, contratuais ou de cobertura de seguros.
export const METAS_PRAZO={alta:3,normal:5,baixa:10};
export const POLITICAS_APROVACAO={unica:"Liderança de origem ou Diretoria",diretoria:"Somente Diretoria",dupla:"Liderança de origem, depois Diretoria"};
export const etapaInicial=politica=>politica==="dupla"?"origem":politica==="diretoria"?"diretoria":"unica";
export function podeAprovar(p,uid,d){
 if(!p||!uid||Number(uid)===Number(d.autor_id)||Number(uid)===Number(d.origem_decisor_id))return false;
 const gestor=p.papel==="gestor"&&p.setor===d.origem,diretor=p.papel==="diretoria";
 const etapa=d.aprovacao_etapa||"unica";
 return etapa==="origem"?gestor:etapa==="diretoria"?diretor:etapa==="unica"&&(gestor||diretor);
}
export const rotuloEtapaAprovacao=d=>d.aprovacao_etapa==="origem"?"Liderança de origem":d.aprovacao_etapa==="diretoria"?"Diretoria":"Liderança de origem ou Diretoria";
export const setorValido=id=>SETORES.some(s=>s.id===id);
export const nomeSetor=id=>SETORES.find(s=>s.id===id)?.nome??id;
const SETOR_PLENO="ti";
// Duas consultas repetem esta regra em SQL: avisos-corporativos.js e lembretes-corporativos.js.
export const pleno=p=>["diretoria","desenvolvimento"].includes(p?.papel)||p?.setor===SETOR_PLENO;
export const opera=(p,d)=>Boolean(p&&(pleno(p)||p.setor===d.destino));
export const ve=(p,d)=>Boolean(p&&(opera(p,d)||p.setor===d.origem));
export const ativo=d=>!["concluida","cancelada"].includes(d.estado);
export const TRANSICOES={recebida:["execucao","dependencia","cancelada"],execucao:["dependencia","validacao","concluida","cancelada"],dependencia:["execucao","validacao","cancelada"],validacao:["execucao","concluida","cancelada"],concluida:["execucao"],cancelada:[]};
export async function perfilCorporativo(banco,id){
  return id?await banco.um("SELECT setor,papel FROM core_corp_perfil WHERE usuario_id=?",[id]):null;
}
export const dataValida=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const dias=(a,b)=>Math.max(0,(Date.parse(b)-Date.parse(a))/86400000);
export function indicadores(lista,hoje,inicio="",fim=""){
  const noPeriodo=x=>x&&(!inicio||x.slice(0,10)>=inicio)&&(!fim||x.slice(0,10)<=fim);
  const entregas=lista.filter(d=>d.estado==="concluida"&&noPeriodo(d.concluido_em));
  const comPrazo=entregas.filter(d=>d.prazo);
  const tempos=entregas.map(d=>dias(d.criado_em,d.concluido_em)).sort((a,b)=>a-b);
  const meio=Math.floor(tempos.length/2);
  const tratadas=lista.filter(d=>noPeriodo(d.criado_em));
  const ab=lista.filter(ativo);
  return {abertas:ab.length,entregas:entregas.length,vencidas:ab.filter(d=>d.prazo&&d.prazo<hoje).length,
    semPrazo:ab.filter(d=>!d.prazo).length, aVencer:ab.filter(d=>d.prazo&&d.prazo>=hoje&&d.prazo<=new Date(Date.parse(hoje)+3*86400000).toISOString().slice(0,10)).length, aprovacaoPendente:ab.filter(d=>d.aprovacao_estado==="pendente").length,prazo:comPrazo.length?Math.round(100*comPrazo.filter(d=>d.concluido_em.slice(0,10)<=d.prazo).length/comPrazo.length):null,
    mediana:tempos.length?Math.round((tempos.length%2?tempos[meio]:(tempos[meio-1]+tempos[meio])/2)*10)/10:null,
    retrabalho:tratadas.length?Math.round(100*tratadas.filter(d=>d.devolucoes>0).length/tratadas.length):null,
    dependencias:ab.filter(d=>d.origem!==d.destino||d.estado==="dependencia").length,
    categorias:[...new Set(lista.map(d=>d.categoria))].map(nome=>({nome,total:lista.filter(d=>d.categoria===nome).length})).sort((a,b)=>b.total-a.total),
    estados:Object.entries(ESTADOS).map(([id,nome])=>({nome,total:lista.filter(d=>d.estado===id).length}))};
}
