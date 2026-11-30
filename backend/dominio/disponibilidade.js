// Disponibilidade de reuniões internas. Nunca devolve títulos, IDs de reuniões
// ou dados dos compromissos particulares. Convite conta como potencial ocupação.
export function intervaloAgendado(inicioTexto,duracao,ttl,now=Date.now()){
  if(typeof inicioTexto!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(inicioTexto))return null;
  const inicio=Date.parse(inicioTexto+":00-03:00"),minutos=Number(duracao||60);
  if(!Number.isFinite(inicio)||new Date(inicio-10800000).toISOString().slice(0,16)!==inicioTexto||inicio<=now||inicio>now+90*86400000)return null;
  if(![30,60,120,240,480].includes(minutos)||minutos*60000>ttl)return null;
  return {inicio,fim:inicio+minutos*60000};
}
export const sobrepoe=(a,b,c,d)=>a<d&&b>c;
export function resumirDisponibilidade(ids,registros,inicio,fim){
  const ocupados=new Set(registros.filter(r=>sobrepoe(inicio,fim,Number(r.inicio),Number(r.fim))).map(r=>Number(r.usuario_id)));
  return ids.map(id=>({id,ocupado:ocupados.has(id)}));
}
export async function disponibilidadeReunioes(banco,ids,inicio,fim){
  if(!ids.length||ids.length>100||ids.some(id=>!Number.isSafeInteger(id)||id<=0))throw Error("Lista de convidados inválida");
  // Até quatro horas depois do início: alternativas no mesmo dia, sem supor expediente.
  const dia=new Date(inicio-10800000).toISOString().slice(0,10);
  const fimDia=Date.parse(dia+"T00:00:00-03:00")+86400000;
  const horizonte=Math.max(fim,Math.min(fimDia,fim+4*3600000));
  const rows=await banco.consultar("SELECT c.usuario_id,a.inicio,a.fim FROM core_meet_convite c JOIN core_meet_agenda a ON a.id=c.reuniao_id WHERE a.encerrada=0 AND a.inicio<? AND a.fim>? AND c.usuario_id IN ("+ids.map(()=>"?").join(",")+")",[horizonte,inicio,...ids]);
  const pessoas=resumirDisponibilidade(ids,rows,inicio,fim);
  const alternativas=[];
  if(pessoas.some(p=>p.ocupado)){
    const duracao=fim-inicio;
    for(let i=inicio+30*60000;i+duracao<=horizonte&&alternativas.length<3;i+=30*60000){
      if(!resumirDisponibilidade(ids,rows,i,i+duracao).some(p=>p.ocupado))alternativas.push(new Date(i-10800000).toISOString().slice(0,16));
    }
  }
  return {pessoas,alternativas};
}
