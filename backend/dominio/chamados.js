// A autorização de suporte NÃO é o grupo de edição/administração da Central.
// O setor corporativo TI e o superusuário têm fila completa. Demais prestadores
// recebem escopos explícitos; administrador comum não ganha fila automaticamente.
export const SETORES=[
  {id:"suporte",nome:"Suporte técnico",ajuda:"Equipamentos, instalações de plugins, acessos e movimentações."},
  {id:"desenvolvimento",nome:"Desenvolvimento",ajuda:"Sistemas internos, erros de aplicações e melhorias."},
  {id:"infraestrutura",nome:"Infraestrutura",ajuda:"Internet, rede, servidores e conectividade."},
  {id:"seguranca",nome:"Segurança da informação",ajuda:"Incidentes de segurança, acessos suspeitos e proteção de dados."}
];
export const CATEGORIAS=[
 {id:"internet",nome:"Internet e rede",setor:"infraestrutura"},
 {id:"sistemas",nome:"Sistemas",setor:"desenvolvimento"},
 {id:"zenplus",nome:"Zen Plus",setor:"desenvolvimento"},
 {id:"acessos",nome:"Acessos e permissões",setor:"suporte"},
 {id:"equipamentos",nome:"Equipamentos",setor:"suporte"},
 {id:"software",nome:"Software e instalações",setor:"suporte"},
 {id:"email",nome:"E-mail e comunicação",setor:"suporte"},
 {id:"seguranca",nome:"Segurança da informação",setor:"seguranca"},
 {id:"outros",nome:"Outros",setor:"suporte"}
];
export const IMPACTOS={baixo:"Individual (solo)",medio:"Setor ou equipe",alto:"Empresa / vários setores"};
export const TRANSICOES_TI={triagem:["em_atendimento","cancelado"],em_atendimento:["aguardando_usuario","resolvido","cancelado"],aguardando_usuario:["em_atendimento","resolvido","cancelado"],resolvido:["em_atendimento","fechado"],fechado:[],cancelado:[]};
export async function papeisTI(banco,usuario,perfil){
 if(!usuario?.id)return [];
 // Superusuário e integrantes do setor corporativo TI atendem a fila completa.
 // Concessões explícitas para prestadores fora do setor continuam restritas.
 if(usuario.is_superuser)return ["gestao_ti"];
 const concedidos=await acessosTI(banco,usuario.id);
 return perfil?.setor==="ti"?[...new Set([...SETORES.map(s=>s.id),...concedidos,...(perfil.papel==="gestor"?["gestao_ti"]:[])])]:concedidos;
}
export const ACESSOS=[...SETORES,{id:"gestao_ti",nome:"Gestão de TI (todos os setores)"}];
export const ESTADOS={triagem:"Em triagem",em_atendimento:"Em atendimento",aguardando_usuario:"Aguardando usuário",resolvido:"Resolvido",fechado:"Fechado",cancelado:"Cancelado"};
export const TIPOS={solicitacao:"Solicitação",incidente:"Incidente",problema:"Problema"};
const FINALIZADOS=["resolvido","fechado","cancelado"];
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
