import { dataValida,somarDias } from "./tempo.js";

export function aniversarioValido(dia,mes){
 return Number.isInteger(dia)&&Number.isInteger(mes)&&dataValida("2000-"+String(mes).padStart(2,"0")+"-"+String(dia).padStart(2,"0"));
}
export async function aniversarioDoPerfil(banco,uid){
 const r=await banco.um("SELECT dia,mes,compartilhar FROM core_perfil_aniversario WHERE usuario_id=?",[uid]);
 return r?{dia:Number(r.dia),mes:Number(r.mes),compartilhar:Number(r.compartilhar)===1}:null;
}
export async function salvarAniversario(banco,uid,dia,mes,compartilhar){
 if(dia===""&&mes===""){
  await banco.executar("DELETE FROM core_perfil_aniversario WHERE usuario_id=?",[uid]);return true;
 }
 if(!/^\d{1,2}$/.test(String(dia))||!/^\d{1,2}$/.test(String(mes))||!aniversarioValido(Number(dia),Number(mes)))return false;
 await banco.executar("INSERT INTO core_perfil_aniversario(usuario_id,dia,mes,compartilhar) VALUES (?,?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET dia=excluded.dia,mes=excluded.mes,compartilhar=excluded.compartilhar",[uid,Number(dia),Number(mes),compartilhar?1:0]);
 return true;
}
async function aniversariantes(banco,alcance){
 if(!alcance?.conta)return [];
 const uid=alcance.conta,equipes=alcance.equipes||[],pessoas=alcance.colaboradores||[];
 let sql="SELECT u.id,r.nome,a.dia,a.mes FROM core_perfil_aniversario a JOIN auth_user u ON u.id=a.usuario_id JOIN core_responsavel r ON r.usuario_id=u.id WHERE u.is_active=1 AND r.ativo=1 AND (a.compartilhar=1 OR u.id=?)";
 const args=[uid];
 if(alcance.modo==="equipe"&&!equipes.length)return [];
 if(equipes.length){sql+=" AND EXISTS (SELECT 1 FROM core_equipemembro em WHERE em.pessoa_id=r.id AND em.equipe_id IN ("+equipes.map(()=>"?").join(",")+"))";args.push(...equipes);}
 if(pessoas.length){sql+=" AND u.id IN ("+pessoas.map(()=>"?").join(",")+")";args.push(...pessoas);}
 return banco.consultar(sql+" ORDER BY r.nome,u.id",args);
}
function dataAniversario(ano,mes,dia){
 // Aniversariantes de 29/02 aparecem no último dia de fevereiro nos anos comuns.
 if(mes===2&&dia===29)dia=new Date(Date.UTC(ano,2,0)).getUTCDate();
 return ano+"-"+String(mes).padStart(2,"0")+"-"+String(dia).padStart(2,"0");
}
export async function aniversariosEntre(banco,inicio,fim,alcance){
 const out=[];
 for(const a of await aniversariantes(banco,alcance)){
  for(let ano=Number(inicio.slice(0,4));ano<=Number(fim.slice(0,4));ano++){
   const data=dataAniversario(ano,Number(a.mes),Number(a.dia));
   if(data<inicio||data>fim)continue;
   out.push({id:"aniversario-"+a.id+"-"+ano,aniversario:true,titulo:"Aniversário de "+a.nome,data,hora:null,tipo:"aniversario",tipo_rotulo:"Aniversário",visibilidade:"aniversario",observacoes:"",imagem:"",anexos:0,responsavel:""});
  }
 }
 return out;
}
export async function aniversariosExportacao(banco,uid){
 const out=new Map();
 for(const a of await aniversariantes(banco,{conta:uid})){
  const mes=Number(a.mes),dia=Number(a.dia);
  // 2026 é o ano de lançamento do calendário, nunca o ano de nascimento.
  // Âncora fixa e ID por colaborador mantêm a série estável a cada sincronização.
  const data=dataAniversario(2026,mes,dia);
  const regra="RRULE:FREQ=YEARLY;BYMONTH="+mes+";BYMONTHDAY="+(mes===2&&dia===29?"-1":dia);
  out.set("aniversario:"+a.id,{summary:"Aniversário de "+a.nome,start:{date:data},end:{date:somarDias(data,1)},recurrence:[regra],transparency:"transparent",visibility:"private",reminders:{useDefault:false,overrides:[]}});
 }
 return out;
}
