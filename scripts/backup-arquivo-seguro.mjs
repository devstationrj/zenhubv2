// Envelope offline para pg_dump (custom), arquivos de mídia ou manifestos.
// Não conecta ao banco, não faz upload e não executa a restauração.
import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
import {createReadStream,createWriteStream} from "node:fs";
import {mkdir,realpath,lstat,open,rm,rename} from "node:fs/promises";
import {pipeline} from "node:stream/promises";
import path from "node:path";
const [modo,src,out]=process.argv.slice(2);
if(!["selar","abrir"].includes(modo)||!src||!out||process.argv.length!==5)throw Error("Uso: selar|abrir arquivo pasta-nova");
const raw=process.env.ZEN_BACKUP_KEY||"",key=Buffer.from(raw,"base64url");
if(!/^[A-Za-z0-9_-]{43}$/.test(raw)||key.length!==32||key.toString("base64url")!==raw||new Set(key).size<8||[process.env.SECRET_KEY,process.env.MFA_KEY].includes(raw))throw Error("Configure chave independente de backup.");
const source=await realpath(src),info=await lstat(source);
if(!info.isFile()||info.size===0)throw Error("Arquivo de origem inválido.");
const dir=path.resolve(out),temp=path.join(dir,".incompleto"),magic=Buffer.from("ZENFILE1"),headerSize=20;
await mkdir(dir,{mode:0o700});
try{
 if(modo==="selar"){
  const nonce=randomBytes(12),header=Buffer.concat([magic,nonce]),cipher=createCipheriv("aes-256-gcm",key,nonce);
  cipher.setAAD(header);
  const f=await open(temp,"wx",0o600);try{await f.writeFile(header);}finally{await f.close();}
  await pipeline(createReadStream(source),cipher,createWriteStream(temp,{flags:"a",mode:0o600}));
  const tag=await open(temp,"a");try{await tag.writeFile(cipher.getAuthTag());await tag.sync();}finally{await tag.close();}
  await rename(temp,path.join(dir,"arquivo.zenbackup"));
 }else{
  if(info.size<=headerSize+16)throw Error("Envelope inválido.");
  const f=await open(source,"r"),header=Buffer.alloc(headerSize),tag=Buffer.alloc(16);
  try{
   const a=await f.read(header,0,headerSize,0),b=await f.read(tag,0,16,info.size-16);
   if(a.bytesRead!==headerSize||b.bytesRead!==16||!header.subarray(0,8).equals(magic))throw Error("Envelope inválido.");
  }finally{await f.close();}
  const decipher=createDecipheriv("aes-256-gcm",key,header.subarray(8));
  decipher.setAAD(header);decipher.setAuthTag(tag);
  await pipeline(createReadStream(source,{start:headerSize,end:info.size-17}),decipher,createWriteStream(temp,{flags:"wx",mode:0o600}));
  const fSync=await open(temp,"r+");try{await fSync.sync();}finally{await fSync.close();}
  await rename(temp,path.join(dir,"arquivo.restaurado"));
 }
 console.log("Operação de arquivo concluída. Valide o conteúdo em ambiente isolado.");
}catch{
 await rm(dir,{recursive:true,force:true});
 throw Error("Falha de backup/restauração: nenhum arquivo final publicado.");
}finally{key.fill(0);}
