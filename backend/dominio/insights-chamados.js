import { papeisTI, atende, SETORES, CATEGORIAS, ESTADOS, TIPOS } from "./chamados.js";
import { setorValido } from "./corporativo.js";

// Indicadores agregados: não concedem acesso a títulos, anexos ou operação de filas.
// O setor de origem é o perfil atual do solicitante, não um snapshot histórico.
export async function indicadoresChamados(banco,usuario,perfil,{inicio="",fim="",setor=""}={}){
  const roles=await papeisTI(banco,usuario);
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
    "SELECT c.status,c.tipo,c.prioridade,c.categoria,c.setor,COUNT(*) AS total FROM core_ti_chamado c LEFT JOIN core_corp_perfil p ON p.usuario_id=c.solicitante_id WHERE "+
    where.join(" AND ")+" GROUP BY c.status,c.tipo,c.prioridade,c.categoria,c.setor",args);
  const soma=fn=>rows.reduce((n,r)=>n+(fn(r)?Number(r.total):0),0);
  const grupos=(defs,key)=>defs.map(({id,nome})=>({id,nome,total:soma(r=>r[key]===id)}));
  const ativos=soma(r=>["triagem","em_atendimento","aguardando_usuario"].includes(r.status));
  const escopo=global?"Visão consolidada":gestor&&filas.length?"Meu setor, meus chamados e filas autorizadas":gestor?"Meu setor e meus chamados":filas.length?"Meus chamados e filas autorizadas":"Meus chamados";
  return {escopo,total:soma(()=>true),ativos,fechados:soma(r=>r.status==="fechado"),
    resolvidos:soma(r=>r.status==="resolvido"),cancelados:soma(r=>r.status==="cancelado"),
    estados:grupos(Object.entries(ESTADOS).map(([id,nome])=>({id,nome})),"status"),
    tipos:grupos(Object.entries(TIPOS).filter(([id])=>id!=="problema").map(([id,nome])=>({id,nome})),"tipo"),
    categorias:grupos(CATEGORIAS,"categoria"),
    prioridades:grupos(["P1","P2","P3","P4","Pendente"].map(id=>({id,nome:id})),"prioridade"),
    filas:grupos(SETORES,"setor")};
}
