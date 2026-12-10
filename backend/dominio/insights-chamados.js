import { papeisTI, atende, SETORES, CATEGORIAS, ESTADOS, TIPOS } from "./chamados.js";
import { setorValido, SETORES as SETORES_CORP } from "./corporativo.js";

const ativosTI=new Set(["triagem","em_atendimento","aguardando_usuario"]);
const instante=v=>typeof v==="string"&&v.trim()?Date.parse(v):NaN;
const media=(s,n)=>n?Math.round(s/n*10)/10:null;
const pct=(s,n)=>n?Math.round(s/n*100):null;

// Só usa prazos e eventos persistidos; não estima valores ausentes. A meta
// pode ser recalculada por reclassificação e não representa SLA contratual.
export function temposChamados(rows,agora=Date.now()){
  const resposta={soma:0,amostra:0,avaliados:0,noPrazo:0,vencidos:0};
  const solucao={soma:0,amostra:0,avaliados:0,noPrazo:0,vencidos:0};
  let aguardando=0;
  for(const r of rows){
    if(r.status==="cancelado"||r.tipo==="problema")continue;
    const n=Number(r.total??1),inicio=instante(r.criado_em);
    if(r.status==="aguardando_usuario")aguardando+=n;
    if(!Number.isFinite(inicio)||inicio>agora)continue;
    const ativa=ativosTI.has(r.status);
    const registrar=(k,evento,prazo,pendente)=>{
      const e=instante(evento),p=instante(prazo);
      const medido=Number.isFinite(e)&&e>=inicio&&e<=agora;
      const prazoValido=Number.isFinite(p)&&p>=inicio;
      if(medido){
        k.soma+=(e-inicio)/3600000*n;k.amostra+=n;
        if(prazoValido){k.avaliados+=n;if(e<=p)k.noPrazo+=n;}
      }else if(pendente&&!evento&&prazoValido&&agora>p){k.vencidos+=n;}
    };
    registrar(resposta,r.primeira_resposta_em,r.prazo_resposta,ativa);
    registrar(solucao,["resolvido","fechado"].includes(r.status)?r.resolvido_em:null,r.prazo_solucao,ativa);
  }
  const resumo=k=>({media:media(k.soma,k.amostra),amostra:k.amostra,avaliados:k.avaliados,noPrazo:k.noPrazo,percentual:pct(k.noPrazo,k.avaliados),vencidos:k.vencidos});
  return {resposta:resumo(resposta),solucao:resumo(solucao),aguardando};
}

// CSAT: avaliações 4 ou 5 entre avaliações válidas de chamados fechados.
export function qualidadeChamados(rows){
  let fechados=0,avaliados=0,satisfeitos=0,somaNotas=0,reabertos=0,reaberturas=0,baseReabertura=0,vinculados=0,incidentes=0;
  for(const r of rows){
    if(r.tipo==="problema")continue;
    const n=Number(r.total??1),nota=Number(r.avaliacao),vezes=Number(r.reaberturas??0);
    if(r.tipo==="incidente"){incidentes+=n;if(r.problema_vinculado) vinculados+=n;}
    if(r.status==="fechado"){
      fechados+=n;
      if(Number.isInteger(nota)&&nota>=1&&nota<=5){
        avaliados+=n;somaNotas+=nota*n;if(nota>=4)satisfeitos+=n;
      }
    }
    if(r.status!=="cancelado"&&(["resolvido","fechado"].includes(r.status)||vezes>0)){
      baseReabertura+=n;
      if(vezes>0){reabertos+=n;reaberturas+=vezes*n;}
    }
  }
  return {fechados,avaliados,satisfeitos,csat:pct(satisfeitos,avaliados),notaMedia:media(somaNotas,avaliados),adesao:pct(avaliados,fechados),reabertos,reaberturas,baseReabertura,taxaReabertura:pct(reabertos,baseReabertura),vinculados,incidentes};
}

// Gráficos e comparações partem do mesmo conjunto autorizado dos KPIs.
export function painelChamados(rows,{executivo=false,gestao=false,gestor=false,prestador=false}={}){
  const soma=(lista,fn=()=>true)=>lista.reduce((n,r)=>n+(fn(r)?Number(r.total??1):0),0);
  const resumo=(id,nome,lista)=>({id,nome,total:soma(lista),ativos:soma(lista,r=>ativosTI.has(r.status)),fechados:soma(lista,r=>r.status==="fechado"),csat:qualidadeChamados(lista).csat,sla:temposChamados(lista).solucao.percentual});
  const modo=executivo?"executivo":gestao?"gestao-ti":gestor?"setorial":prestador?"prestador":"individual";
  const rotulos={executivo:"Visão executiva","gestao-ti":"Gestão de TI",setorial:"Gestão setorial",prestador:"Filas autorizadas",individual:"Meu atendimento"};
  const notas=[5,4,3,2,1].map(nota=>({nota,total:soma(rows,r=>r.status==="fechado"&&Number(r.avaliacao)===nota)}));
  const meses=new Map();
  for(const r of rows){
    const data=instante(r.criado_em);if(!Number.isFinite(data))continue;
    const mes=new Date(data).toISOString().slice(0,7);
    meses.set(mes,(meses.get(mes)??0)+Number(r.total??1));
  }
  const serie=[...meses.entries()].sort(([a],[b])=>a.localeCompare(b)).slice(-12).map(([mes,total])=>({mes,total}));
  const comparar=(defs,key)=>defs.map(s=>resumo(s.id,s.nome,rows.filter(r=>r[key]===s.id))).filter(s=>s.total>0).sort((a,b)=>b.total-a.total||a.nome.localeCompare(b.nome));
  const setores=executivo||gestao?comparar([...SETORES_CORP,{id:"",nome:"Sem setor identificado"}],"origem"):[];
  const filas=executivo||gestao||prestador?comparar(SETORES,"setor"):[];
  return {modo,rotulo:rotulos[modo],notas,serie,setores,filas,maxMes:Math.max(1,...serie.map(x=>x.total)),totalNotas:Math.max(1,notas.reduce((n,r)=>n+r.total,0))};
}

// Sinais determinísticos no mesmo escopo dos KPIs. Limiares iniciais.
export function alertasChamados(rows,agora=Date.now()){
  const cont={p1:0,respostaVencida:0,solucaoVencida:0,respostaProxima:0,solucaoProxima:0,triagem:0,aguardando:0,fechamento:0,semPrazo:0};
  const filas=new Map(),incidentes=new Map(),hora=3600000;
  for(const r of rows){
    if(!["solicitacao","incidente"].includes(r.tipo)||r.status==="cancelado")continue;
    const n=Number(r.total??1),inicio=instante(r.criado_em);
    if(!Number.isFinite(n)||n<=0||!Number.isFinite(inicio)||inicio>agora)continue;
    if(r.tipo==="incidente"&&inicio>=agora-7*24*hora)incidentes.set(r.categoria,(incidentes.get(r.categoria)??0)+n);
    if(r.status==="resolvido"){
      const resolvido=instante(r.resolvido_em);
      if(Number.isFinite(resolvido)&&resolvido>=inicio&&agora-resolvido>=48*hora)cont.fechamento+=n;
    }
    if(!ativosTI.has(r.status))continue;
    if(r.prioridade==="P1")cont.p1+=n;
    if(r.status==="triagem")cont.triagem+=n;
    if(r.status==="aguardando_usuario")cont.aguardando+=n;
    const fila=filas.get(r.setor)??{ativos:0,vencidos:0};
    fila.ativos+=n;
    let vencido=false,ausente=false;
    for(const [tipo,pendente,prazo,janela] of [["resposta",!r.primeira_resposta_em,r.prazo_resposta,1],["solucao",true,r.prazo_solucao,4]]){
      if(!pendente)continue;
      const p=instante(prazo);
      if(!Number.isFinite(p)||p<inicio){ausente=true;continue;}
      if(p<agora){cont[tipo+"Vencida"]+=n;vencido=true;}
      else if(p-agora<=janela*hora)cont[tipo+"Proxima"]+=n;
    }
    if(vencido)fila.vencidos+=n;
    if(ausente)cont.semPrazo+=n;
    filas.set(r.setor,fila);
  }
  const gargalos=SETORES.map(s=>({nome:s.nome,...(filas.get(s.id)??{ativos:0,vencidos:0})})).filter(s=>s.ativos>=5||s.vencidos>0).sort((a,b)=>b.vencidos-a.vencidos||b.ativos-a.ativos||a.nome.localeCompare(b.nome));
  const concentracoes=CATEGORIAS.map(c=>({nome:c.nome,total:incidentes.get(c.id)??0})).filter(c=>c.total>=3).sort((a,b)=>b.total-a.total||a.nome.localeCompare(b.nome));
  const sinais=[
    ["p1","critico","Chamados P1 ativos",cont.p1,"Priorizar coordenação do atendimento."],
    ["resposta-vencida","critico","Primeiro atendimento vencido",cont.respostaVencida,"Revisar chamados sem primeiro atendimento."],
    ["solucao-vencida","critico","Solução vencida",cont.solucaoVencida,"Reavaliar bloqueios e prazos."],
    ["resposta-proxima","atencao","Primeiro atendimento vence em até 1 h",cont.respostaProxima,"Organizar a fila antes do vencimento."],
    ["solucao-proxima","atencao","Solução vence em até 4 h",cont.solucaoProxima,"Acompanhar conclusão e dependências."],
    ["sem-prazo","atencao","Chamados ativos sem meta válida",cont.semPrazo,"Revisar classificação e prazos ausentes."],
    ["triagem","atencao","Triagem acumulada",cont.triagem>=5?cont.triagem:0,"Distribuir chamados pendentes."],
    ["aguardando","atencao","Aguardando usuário",cont.aguardando>=5?cont.aguardando:0,"Revisar retornos pendentes."],
    ["fechamento","atencao","Aguardando fechamento há 48 h ou mais",cont.fechamento,"Solicitar confirmação da solução."]
  ].filter(x=>x[3]>0).map(([id,nivel,titulo,total,acao])=>({id,nivel,titulo,total,acao}));
  return {sinais,gargalos,concentracoes};
}

// Indicadores agregados: não concedem acesso a títulos, anexos ou operação de filas.
// O setor de origem é o perfil atual do solicitante, não um snapshot histórico.
export async function indicadoresChamados(banco,usuario,perfil,{inicio="",fim="",setor="",tvDedicada=false}={}){
  const roles=tvDedicada?[]:await papeisTI(banco,usuario);
  const global=roles.includes("gestao_ti")||perfil?.papel==="diretoria";
  const filas=SETORES.filter(s=>atende(roles,s.id));
  const gestor=perfil?.papel==="gestor"&&setorValido(perfil.setor);
  const args=[],where=["c.tipo IN ('solicitacao','incidente')"];
  if(!global){
    const escopo=["c.solicitante_id=?"];args.push(usuario.id);
    if(gestor){escopo.push("p.setor=?");args.push(perfil.setor);}
    if(filas.length){escopo.push("c.setor IN ("+filas.map(()=>"?").join(",")+")");args.push(...filas.map(s=>s.id));}
    where.push("("+escopo.join(" OR ")+")");
  }
  if(setor){where.push("p.setor=?");args.push(setor);}
  // Datas ISO UTC, mesma convenção de recorte dos indicadores corporativos.
  if(inicio){where.push("substr(c.criado_em,1,10)>=?");args.push(inicio);}
  if(fim){where.push("substr(c.criado_em,1,10)<=?");args.push(fim);}
  const rows=await banco.consultar(
    "SELECT c.status,c.tipo,c.prioridade,c.categoria,c.setor,c.criado_em,c.primeira_resposta_em,c.prazo_resposta,c.resolvido_em,c.prazo_solucao,c.avaliacao,c.reaberturas,COALESCE(p.setor,'') AS origem,CASE WHEN c.problema_id IS NULL THEN 0 ELSE 1 END AS problema_vinculado,COUNT(*) AS total FROM core_ti_chamado c LEFT JOIN core_corp_perfil p ON p.usuario_id=c.solicitante_id WHERE "+
    where.join(" AND ")+" GROUP BY c.status,c.tipo,c.prioridade,c.categoria,c.setor,c.criado_em,c.primeira_resposta_em,c.prazo_resposta,c.resolvido_em,c.prazo_solucao,c.avaliacao,c.reaberturas,COALESCE(p.setor,''),CASE WHEN c.problema_id IS NULL THEN 0 ELSE 1 END",args);
  const soma=fn=>rows.reduce((n,r)=>n+(fn(r)?Number(r.total):0),0);
  const grupos=(defs,key)=>defs.map(({id,nome})=>({id,nome,total:soma(r=>r[key]===id)}));
  const ativos=soma(r=>ativosTI.has(r.status));
  const escopo=global?"Visão consolidada":gestor&&filas.length?"Meu setor, meus chamados e filas autorizadas":gestor?"Meu setor e meus chamados":filas.length?"Meus chamados e filas autorizadas":"Meus chamados";
  return {escopo,alertas:alertasChamados(rows),painel:painelChamados(rows,{executivo:perfil?.papel==="diretoria",gestao:roles.includes("gestao_ti"),gestor,prestador:filas.length>0}),tempos:temposChamados(rows),qualidade:qualidadeChamados(rows),total:soma(()=>true),ativos,fechados:soma(r=>r.status==="fechado"),
    resolvidos:soma(r=>r.status==="resolvido"),cancelados:soma(r=>r.status==="cancelado"),
    estados:grupos(Object.entries(ESTADOS).map(([id,nome])=>({id,nome})),"status"),
    tipos:grupos(Object.entries(TIPOS).filter(([id])=>id!=="problema").map(([id,nome])=>({id,nome})),"tipo"),
    categorias:grupos(CATEGORIAS,"categoria"),
    prioridades:grupos(["P1","P2","P3","P4","Pendente"].map(id=>({id,nome:id})),"prioridade"),
    filas:grupos(SETORES,"setor")};
}
