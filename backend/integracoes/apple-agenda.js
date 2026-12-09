import { createHash, createHmac, randomBytes } from "node:crypto";
import { acessoAgendaExportacao, eventosAgendaExportacao } from "../dominio/agenda-exportacao.js";

const hash=s=>createHash("sha256").update(s).digest("hex");
const escapar=s=>String(s??"").replace(/\\/g,"\\\\").replace(/\r\n|\r|\n/g,"\\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,"").replace(/;/g,"\\;").replace(/,/g,"\\,");
// RFC 5545: fold at 75 octets, without splitting a Unicode code point.
function dobrar(linha){
 let out="",n=0;
 for(const c of linha){const b=Buffer.byteLength(c);if(n+b>75){out+="\r\n ";n=1;}out+=c;n+=b;}
 return out;
}
const carimbo=s=>new Date(s).toISOString().replace(/[-:]/g,"").replace(/\.\d{3}Z$/,"Z");
function calendario(eventos,uid,chave){
 const linhas=["BEGIN:VCALENDAR","VERSION:2.0","PRODID:-//Zen Plus//Agenda//PT-BR","CALSCALE:GREGORIAN","METHOD:PUBLISH","X-WR-CALNAME:Zen Plus","X-WR-TIMEZONE:America/Sao_Paulo"];
 const dt=carimbo(Date.now());
 for(const [origem,e] of eventos){
  linhas.push("BEGIN:VEVENT","UID:"+createHmac("sha256",chave).update("zen-ics-event:"+uid+":"+origem).digest("hex")+"@zen-plus","DTSTAMP:"+dt,"SUMMARY:"+escapar(e.summary),"CLASS:PRIVATE");
  if(e.start.date)linhas.push("DTSTART;VALUE=DATE:"+e.start.date.replace(/-/g,""),"DTEND;VALUE=DATE:"+e.end.date.replace(/-/g,""));
  else linhas.push("DTSTART:"+carimbo(e.start.dateTime),"DTEND:"+carimbo(e.end.dateTime));
  if(e.transparency==="transparent")linhas.push("TRANSP:TRANSPARENT");
  for(const regra of e.recurrence||[])if(/^RRULE:FREQ=YEARLY;BYMONTH=\d{1,2};BYMONTHDAY=(?:-1|\d{1,2})$/.test(regra))linhas.push(regra);
  for(const alerta of e.reminders?.overrides||[]){
   if(alerta.method==="popup"&&Number.isInteger(alerta.minutes)&&alerta.minutes>0){
    linhas.push("BEGIN:VALARM","TRIGGER:-PT"+alerta.minutes+"M","ACTION:DISPLAY","DESCRIPTION:"+escapar("Zen Plus: "+e.summary),"END:VALARM");
   }
  }
  linhas.push("END:VEVENT");
 }
 return linhas.concat("END:VCALENDAR").map(dobrar).join("\r\n")+"\r\n";
}
export function criarAppleAgenda({banco,config}){
 const origem=config.appleAgendaOrigem,ativo=Boolean(origem),chave=config.segredo;
 const token=(uid,nonce)=>createHmac("sha256",chave).update("zen-apple-agenda:v1:"+uid+":"+nonce).digest("base64url");
 const row=uid=>banco.um("SELECT * FROM core_apple_agenda WHERE usuario_id=?",[uid]);
 return {ativo,
  async estado(uid){
   const r=await row(uid);if(!r)return null;
   if(!ativo)return {};
   const t=token(uid,r.nonce);if(hash(t)!==r.token_hash)return {};
   const link=origem+"/calendario/assinatura/"+t+"/zen-plus.ics";
   return {link};
  },
  async ativar(uid){
   if(!ativo||!await acessoAgendaExportacao(banco,uid))return false;
   await banco.transacao(async tx=>{
    const atual=await tx.um("SELECT * FROM core_apple_agenda WHERE usuario_id=?",[uid]);
    if(atual&&hash(token(uid,atual.nonce))===atual.token_hash)return;
    const nonce=randomBytes(32).toString("base64url"),h=hash(token(uid,nonce));
    await tx.executar("DELETE FROM core_apple_agenda WHERE usuario_id=?",[uid]);
    await tx.executar("INSERT INTO core_apple_agenda(usuario_id,nonce,token_hash) VALUES (?,?,?)",[uid,nonce,h]);
   });return true;
  },
  async revogar(uid){await banco.executar("DELETE FROM core_apple_agenda WHERE usuario_id=?",[uid]);},
  async feed(t){
   if(!ativo||typeof t!=="string"||! /^[A-Za-z0-9_-]{43}$/.test(t))return null;
   const r=await banco.um("SELECT usuario_id,nonce FROM core_apple_agenda WHERE token_hash=?",[hash(t)]);
   if(!r||hash(token(r.usuario_id,r.nonce))!==hash(t)||!await acessoAgendaExportacao(banco,r.usuario_id))return null;
   const eventos=await eventosAgendaExportacao(banco,r.usuario_id,config.fuso);
   // Recheck revocation after reading events; no persistent public export.
   if(!await banco.um("SELECT usuario_id FROM core_apple_agenda WHERE usuario_id=? AND token_hash=?",[r.usuario_id,hash(t)]))return null;
   return calendario(eventos,r.usuario_id,chave);
  }
 };
}
