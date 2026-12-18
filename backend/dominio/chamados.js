// A autorização de suporte NÃO é o grupo de edição/administração da Central.
// Têm gestão automática (a fila da empresa toda) o superusuário e todo o pessoal
// do setor de T.I. (18/12/2026). Prestadores de fora de T.I. recebem concessões
// explícitas por fila, independentemente do cargo ou grupo administrativo.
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
export async function papeisTI(banco,usuario){
 if(!usuario?.id||usuario.is_active===false||usuario.is_active===0)return [];
 if(usuario.is_superuser)return ["gestao_ti"];
 // Quem é de T.I. vê a fila de toda a empresa, mesmo sem concessão por fila. Conta de TV não opera.
 if(await banco.um("SELECT p.usuario_id FROM core_corp_perfil p LEFT JOIN core_insights_tv t ON t.usuario_id=p.usuario_id WHERE p.usuario_id=? AND p.setor='ti' AND t.usuario_id IS NULL",[usuario.id]))return ["gestao_ti"];
 return acessosTI(banco,usuario.id);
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
async function acessosTI(banco,id){
  return (await banco.consultar("SELECT setor FROM core_ti_acesso WHERE usuario_id = ?",[id])).map(x=>x.setor);
}
export function filtroVisivel(usuario,acessos){
  const setores=SETORES.filter(s=>atende(acessos,s.id)).map(s=>s.id);
  const own="(c.solicitante_id = ? AND c.tipo <> 'problema')";
  return setores.length?{sql:own+" OR c.setor IN ("+setores.map(()=>"?").join(",")+")",args:[usuario.id,...setores]}:{sql:own,args:[usuario.id]};
}

/** Escalonamento informativo. SLA permanece em horas corridas, inclusive aguardando usuário. */
export function motivosEscalonamento(c,agora=Date.now()){
 if(!c||c.tipo==="problema"||finalizado(c)||!["triagem","em_atendimento","aguardando_usuario"].includes(c.status))return [];
 const motivos=[];
 const vencido=p=>typeof p==="string"&&Number.isFinite(Date.parse(p))&&Date.parse(p)<agora;
 if(c.prioridade==="P1"&&c.criado_em)motivos.push({etapa:"p1",marco:c.criado_em,nome:"P1 crítico"});
 if(!c.primeira_resposta_em&&vencido(c.prazo_resposta))motivos.push({etapa:"resposta",marco:c.prazo_resposta,nome:"Primeira resposta vencida"});
 if(vencido(c.prazo_solucao))motivos.push({etapa:"solucao",marco:c.prazo_solucao,nome:"Solução vencida"});
 return motivos;
}
