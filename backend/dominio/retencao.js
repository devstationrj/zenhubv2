import { instanteParaBanco } from "./tempo.js";

// Lista fechada: apenas credenciais temporárias cuja validade já terminou.
// Nunca inclui tokens de integração ativos, códigos de recuperação ou conteúdo.
const temporarios=[
  {tabela:"core_mfa_pending",coluna:"expira",nome:"Desafios 2FA"},
  {tabela:"core_dispositivo_confiavel",coluna:"expira",nome:"Dispositivos reconhecidos"},
  {tabela:"core_google_agenda_oauth",coluna:"expira",nome:"Autorizações OAuth pendentes"},
  {tabela:"sessoes",coluna:"expira_em",nome:"Sessões"}
];
function limites(agora){
  if(!Number.isSafeInteger(agora)||agora<0)throw Error("Instante inválido.");
  return temporarios.map(t=>({...t,limite:t.coluna==="expira_em"?instanteParaBanco(new Date(agora)):agora}));
}
export async function limparCredenciaisExpiradas(banco,agora=Date.now()){
  return banco.transacao(async tx=>{
    const contagem={};
    for(const t of limites(agora)){
      const r=await tx.executar("DELETE FROM "+t.tabela+" WHERE "+t.coluna+" <= ?",[t.limite]);
      contagem[t.tabela]=Number(r.alterados);
    }
    return contagem;
  });
}
export async function preverRetencao(banco,dias=365,agora=Date.now()){
  if(![90,180,365,730].includes(dias))return null;
  const expirados=[];
  for(const t of limites(agora)){
    const r=await banco.um("SELECT COUNT(*) AS n FROM "+t.tabela+" WHERE "+t.coluna+" <= ?",[t.limite]);
    expirados.push({nome:t.nome,total:Number(r.n)});
  }
  const corte=new Date(agora-dias*86400000).toISOString();
  const r=await banco.um("SELECT COUNT(*) AS n FROM core_auditoria WHERE criado_em < ?",[corte]);
  return {dias,corte,expirados,auditoria:Number(r.n)};
}
