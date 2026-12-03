import {createCipheriv,createDecipheriv,randomBytes,createHash} from "node:crypto";
const keyId=/^[a-zA-Z0-9_-]{1,32}$/;
export function configurarChavesMeet(env={}){
 const raw=env.MEET_FILE_KEYS_JSON,active=env.MEET_FILE_ACTIVE_KEY;
 if(!raw&&!active)return null;
 let obj;try{obj=JSON.parse(raw||"");}catch{throw Error("MEET_FILE_KEYS_JSON inválido.");}
 if(!obj||typeof obj!=="object"||Array.isArray(obj)||!keyId.test(active||"")||!Object.hasOwn(obj,active)||Object.keys(obj).length>8)throw Error("Chaves de arquivos Meetings inválidas.");
 const keys=new Map();
 for(const [id,value] of Object.entries(obj)){
  if(!keyId.test(id)||typeof value!=="string"||! /^[A-Za-z0-9_-]{43}$/.test(value))throw Error("Chave de arquivos inválida.");
  const b=Buffer.from(value,"base64url");
  if(b.length!==32||b.toString("base64url")!==value||new Set(b).size<8)throw Error("Chave de arquivos inválida.");
  if([env.SECRET_KEY,env.MFA_KEY].includes(value))throw Error("Use chave independente de autenticação/MFA.");
  keys.set(id,b);
 }
 return {active,keys};
}
const aad=(id,versao,key)=>Buffer.from(JSON.stringify(["zen-meet-original-v1",id,Number(versao),key]),"utf8");
export function cifrarOriginal(bytes,id,versao,ring){
 const key=ring?.keys.get(ring.active);if(!key)throw Error("Chave ativa indisponível.");
 const nonce=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,nonce);cipher.setAAD(aad(id,versao,ring.active));
 const data=Buffer.concat([cipher.update(bytes),cipher.final()]);
 return {keyId:ring.active,conteudo:Buffer.concat([nonce,cipher.getAuthTag(),data])};
}
export function decifrarOriginal(row,id,versao,ring,{permitirLegado=false}={}){
 const b=Buffer.from(row.conteudo);
 let plain;
 if(row.chave_id==null){if(!permitirLegado)throw Error("Arquivo legado sem criptografia.");plain=b;}
 else{
  const key=ring?.keys.get(row.chave_id);if(!key||b.length<28||b.length>2097180)throw Error("Chave indisponível ou envelope inválido.");
  const decipher=createDecipheriv("aes-256-gcm",key,b.subarray(0,12));decipher.setAAD(aad(id,versao,row.chave_id));decipher.setAuthTag(b.subarray(12,28));
  plain=Buffer.concat([decipher.update(b.subarray(28)),decipher.final()]);
 }
 if(plain.length!==Number(row.tamanho)||createHash("sha256").update(plain).digest("hex")!==row.hash)throw Error("Integridade inválida.");
 return plain;
}
// Offline maintenance: never changes data without explicit apply; bounded by pilot quota.
export async function revisarCifrasMeet(banco,ring,{aplicar=false}={}){
 if(!ring)throw Error("Configure as chaves de arquivos antes da manutenção.");
 return banco.transacao(async tx=>{
  const rows=await tx.consultar("SELECT item_id,versao,chave_id,tamanho,hash FROM core_meet_original_versao ORDER BY item_id,versao");
  let convertidos=0,verificados=0;
  for(const m of rows){
   const row=await tx.um("SELECT conteudo,chave_id,tamanho,hash FROM core_meet_original_versao WHERE item_id=? AND versao=?",[m.item_id,m.versao]);
   if(!row)throw Error("Alteração concorrente. Pare o serviço e tente novamente.");
   const bytes=decifrarOriginal(row,m.item_id,m.versao,ring,{permitirLegado:true});verificados++;
   if(row.chave_id===ring.active)continue;
   if(aplicar){
    const out=cifrarOriginal(bytes,m.item_id,m.versao,ring);
    const legacy=row.chave_id==null;
    const result=await tx.executar("UPDATE core_meet_original_versao SET conteudo=?,chave_id=? WHERE item_id=? AND versao=? AND hash=? AND "+(legacy?"chave_id IS NULL":"chave_id=?"),[out.conteudo,out.keyId,m.item_id,m.versao,row.hash,...(legacy?[]:[row.chave_id])]);
    if(result.alterados!==1)throw Error("Alteração concorrente. Operação cancelada.");
   }
   convertidos++;
  }
  return {verificados,pendentesOuConvertidos:convertidos,aplicado:aplicar};
 });
}
