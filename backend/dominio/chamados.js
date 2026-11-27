// A autorização de suporte NÃO é o grupo de edição/administração da Central.
// Cada conta pode prestar suporte em vários setores. Gestão TI, quando concedida,
// cobre todos os setores. Nem o administrador global ganha fila automaticamente.
export const SETORES=[
  {id:"suporte",nome:"Suporte técnico",ajuda:"Equipamentos, instalações de plugins, acessos e movimentações."},
  {id:"desenvolvimento",nome:"Desenvolvimento",ajuda:"Sistemas internos, erros de aplicações e melhorias."},
  {id:"infraestrutura",nome:"Infraestrutura",ajuda:"Internet, rede, servidores e conectividade."},
  {id:"seguranca",nome:"Segurança da informação",ajuda:"Incidentes de segurança, acessos suspeitos e proteção de dados."}
];
export const ACESSOS=[...SETORES,{id:"gestao_ti",nome:"Gestão de TI (todos os setores)"}];
export const ESTADOS={triagem:"Em triagem",em_atendimento:"Em atendimento",aguardando_usuario:"Aguardando usuário",resolvido:"Resolvido",fechado:"Fechado",cancelado:"Cancelado"};
export const TIPOS={solicitacao:"Solicitação",incidente:"Incidente",problema:"Problema"};
export const FINALIZADOS=["resolvido","fechado","cancelado"];
export const finalizado=c=>FINALIZADOS.includes(c.status);
export const setorValido=s=>SETORES.some(x=>x.id===s);
export const atende=(acessos,setor)=>acessos.includes("gestao_ti")||acessos.includes(setor);
export const podeVer=(u,acessos,c)=>atende(acessos,c.setor)||(c.tipo!=="problema"&&Number(c.solicitante_id)===Number(u.id));
export const prioridade=(i,u)=>i==="alto"&&u==="alto"?"P1":(i==="alto"&&u==="medio")||(i==="medio"&&u==="alto")?"P2":i==="baixo"&&u==="baixo"?"P4":"P3";
export const SLA={P1:[1,4],P2:[4,8],P3:[8,24],P4:[24,72]};
export const prazo=(data,h)=>new Date(Date.parse(data)+h*3600000).toISOString();
export async function acessosTI(banco,id){
  return (await banco.consultar("SELECT setor FROM core_ti_acesso WHERE usuario_id = ?",[id])).map(x=>x.setor);
}
export function filtroVisivel(usuario,acessos){
  const setores=SETORES.filter(s=>atende(acessos,s.id)).map(s=>s.id);
  const own="(c.solicitante_id = ? AND c.tipo <> 'problema')";
  return setores.length?{sql:own+" OR c.setor IN ("+setores.map(()=>"?").join(",")+")",args:[usuario.id,...setores]}:{sql:own,args:[usuario.id]};
}
