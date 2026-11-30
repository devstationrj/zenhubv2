// RFC 6238: TOTP SHA-1/6 dígitos/30 segundos, interoperável com autenticadores.
// AES-256-GCM com chave exclusiva e AAD por conta; nunca registra o segredo.
import { randomBytes, createHmac, createHash, createCipheriv, createDecipheriv, timingSafeEqual } from "node:crypto";
const ALFABETO="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes){
  let acc=0,bits=0,out="";
  for(const x of bytes){acc=(acc<<8)|x;bits+=8;while(bits>=5){bits-=5;out+=ALFABETO[(acc>>>bits)&31];}}
  if(bits)out+=ALFABETO[(acc<<(5-bits))&31];
  return out;
}
export function chaveMfa(valor){
  if(typeof valor!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(valor))return null;
  const k=Buffer.from(valor,"base64url");return k.length===32&&k.toString("base64url")===valor?k:null;
}
export function gerarSegredo(){return randomBytes(20);}
const aad=id=>Buffer.from("central-zen:totp:v1:"+id);
export function cifrarSegredo(segredo,chave,id){
  const iv=randomBytes(12),c=createCipheriv("aes-256-gcm",chave,iv);c.setAAD(aad(id));
  const enc=Buffer.concat([c.update(segredo),c.final()]);
  return ["v1",iv.toString("base64url"),enc.toString("base64url"),c.getAuthTag().toString("base64url")].join(".");
}
export function abrirSegredo(valor,chave,id){
  if(!chave||typeof valor!=="string")throw Error("Chave 2FA indisponível.");
  const [v,i,e,t,...resto]=valor.split(".");
  if(v!=="v1"||resto.length||!i||!e||!t)throw Error("Segredo 2FA inválido.");
  const iv=Buffer.from(i,"base64url"),tag=Buffer.from(t,"base64url"),enc=Buffer.from(e,"base64url");
  if(iv.length!==12||tag.length!==16||enc.length!==20)throw Error("Segredo 2FA inválido.");
  const d=createDecipheriv("aes-256-gcm",chave,iv);d.setAAD(aad(id));d.setAuthTag(tag);
  return Buffer.concat([d.update(enc),d.final()]);
}
export function codigoTotp(segredo,passo,digitos=6){
  const contador=Buffer.alloc(8);contador.writeBigUInt64BE(BigInt(passo));
  const h=createHmac("sha1",segredo).update(contador).digest();
  const n=h.readUInt32BE(h[h.length-1]&15)&0x7fffffff;
  return String(n%10**digitos).padStart(digitos,"0");
}
export function verificarTotp(segredo,codigo,ultimo=-1,agora=Date.now()){
  if(typeof codigo!=="string"||!/^\d{6}$/.test(codigo))return null;
  const atual=Math.floor(agora/30000);
  for(const passo of [atual,atual-1,atual+1]){
    if(passo<0||passo<=Number(ultimo))continue;
    if(timingSafeEqual(Buffer.from(codigoTotp(segredo,passo)),Buffer.from(codigo)))return passo;
  }
  return null;
}
export function gerarRecuperacao(){
  return Array.from({length:8},()=>randomBytes(16).toString("hex").match(/.{1,8}/g).join("-"));
}
export function hashRecuperacao(codigo){
  const s=String(codigo||"").toLowerCase().replaceAll("-","");
  return /^[0-9a-f]{32}$/.test(s)?createHash("sha256").update("zen-recovery:v1:"+s).digest("hex"):null;
}
export function provaSenha(conta,chave){
  return createHmac("sha256",chave).update(JSON.stringify([conta.id,conta.password,Number(conta.versao_passe||0),conta.mfa_secret||""])).digest("hex");
}
