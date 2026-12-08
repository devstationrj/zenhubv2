// Offline encrypted SQLite backup/restore. No network, no real database implicit.
import {DatabaseSync,backup} from "node:sqlite";
import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {createReadStream,createWriteStream} from "node:fs";
import {mkdir,realpath,lstat,open,rm,rename,chmod} from "node:fs/promises";
import {pipeline} from "node:stream/promises";
import path from "node:path";
const [mode,src,out]=process.argv.slice(2);
if(!["backup","restore"].includes(mode)||!src||!out||process.argv.length!==5)throw Error("Uso: backup|restore origem pasta-nova");
const raw=process.env.ZEN_BACKUP_KEY||"",key=Buffer.from(raw,"base64url");
if(!/^[A-Za-z0-9_-]{43}$/.test(raw)||key.length!==32||key.toString("base64url")!==raw||new Set(key).size<8||[process.env.SECRET_KEY,process.env.MFA_KEY].includes(raw))throw Error("Configure chave independente de backup.");
const source=await realpath(src),info=await lstat(source);if(!info.isFile())throw Error("Origem inválida.");
const dir=path.resolve(out);await mkdir(dir,{mode:0o700});
const temp=path.join(dir,".snapshot.tmp"),sealed=path.join(dir,"snapshot.zenbackup"),plain=path.join(dir,"snapshot.sqlite3"),magic=Buffer.from("ZENBAK01"),headerSize=20;
function verify(file){const db=new DatabaseSync(file,{readOnly:true});try{const rows=db.prepare("PRAGMA quick_check").all();if(rows.length!==1||Object.values(rows[0])[0]!=="ok")throw Error("Integridade SQLite inválida.");}finally{db.close();}}
try{
 if(mode==="backup"){
  const reserved=await open(temp,"wx",0o600);await reserved.close();
  const db=new DatabaseSync(source,{readOnly:true});try{await backup(db,temp);}finally{db.close();}
  await chmod(temp,0o600);verify(temp);
  const nonce=randomBytes(12),header=Buffer.concat([magic,nonce]),cipher=createCipheriv("aes-256-gcm",key,nonce);cipher.setAAD(header);
  const f=await open(sealed,"wx",0o600);try{await f.writeFile(header);}finally{await f.close();}
  await pipeline(createReadStream(temp),cipher,createWriteStream(sealed,{flags:"a",mode:0o600}));
  const tag=await open(sealed,"a");try{await tag.writeFile(cipher.getAuthTag());await tag.sync();}finally{await tag.close();}
  await rm(temp);console.log("Backup SQLite criptografado criado; faça restauração isolada.");
 }else{
  if(info.size<=headerSize+16)throw Error("Envelope inválido.");
  const f=await open(source,"r"),header=Buffer.alloc(headerSize),tag=Buffer.alloc(16);try{const a=await f.read(header,0,headerSize,0),b=await f.read(tag,0,16,info.size-16);if(a.bytesRead!==headerSize||b.bytesRead!==16||!header.subarray(0,8).equals(magic))throw Error("Envelope inválido.");}finally{await f.close();}
  const decipher=createDecipheriv("aes-256-gcm",key,header.subarray(8));decipher.setAAD(header);decipher.setAuthTag(tag);
  await pipeline(createReadStream(source,{start:headerSize,end:info.size-17}),decipher,createWriteStream(temp,{flags:"wx",mode:0o600}));
  verify(temp);await rename(temp,plain);console.log("Restauração SQLite autenticada e verificada; ambiente permanece desligado.");
 }
}catch{await rm(dir,{recursive:true,force:true});throw Error("Falha na operação de backup/restauração. Nenhum destino foi publicado.");}finally{key.fill(0);}
