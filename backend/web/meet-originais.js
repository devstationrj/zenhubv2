import {cifrarOriginal,decifrarOriginal} from "./meet-crypto.js";
import {createHash,randomUUID} from "node:crypto";
import {crc32,inflateRawSync} from "node:zlib";
import {perfilCorporativo,setorValido} from "../dominio/corporativo.js";
import {instanteParaBanco} from "../dominio/tempo.js";
export const ORIGINAL_MAX=2097152;
const extPaths={pdf:null,docx:"word/document.xml",pptx:"ppt/presentation.xml",xlsx:"xl/workbook.xml"};
const err=(erro,status=400)=>({erro,status}),idOk=id=>typeof id==="string"&&/^[0-9a-f-]{36}$/.test(id),sha=b=>createHash("sha256").update(b).digest("hex");
class Refusal extends Error{constructor(result){super(result.erro);this.result=result;}}
const reject=(m,s)=>{throw new Refusal(err(m,s));};
export function validarOriginal(nome,b){
 if(typeof nome!=="string"||!Buffer.isBuffer(b)||b.length<5||b.length>ORIGINAL_MAX)return null;
 nome=nome.normalize("NFC").trim();if(nome.length<5||nome.length>160||/[\\/\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(nome)||nome.startsWith("."))return null;
 const ext=nome.split(".").at(-1).toLowerCase();if(!Object.hasOwn(extPaths,ext))return null;
 if(ext==="pdf"){if(b.subarray(0,5).toString()!=="%PDF-"||!b.subarray(Math.max(0,b.length-1024)).includes(Buffer.from("%%EOF")))return null;}
 else{
  if(b.length<22||b.readUInt32LE(0)!==0x04034b50)return null;
  let end=-1;for(let i=b.length-22;i>=Math.max(0,b.length-65557);i--)if(b.readUInt32LE(i)===0x06054b50&&i+22+b.readUInt16LE(i+20)===b.length){end=i;break;}
  if(end<0||b.readUInt16LE(end+4)||b.readUInt16LE(end+6))return null;
  const count=b.readUInt16LE(end+10),size=b.readUInt32LE(end+12),start=b.readUInt32LE(end+16);
  if(count<1||count>1500||b.readUInt16LE(end+8)!==count||start+size!==end)return null;
  let at=start,total=0;const names=new Set(),ranges=[];let contentTypes=null;
  for(let i=0;i<count;i++){
   if(at+46>end||b.readUInt32LE(at)!==0x02014b50)return null;
   const flags=b.readUInt16LE(at+8),method=b.readUInt16LE(at+10),crc=b.readUInt32LE(at+16),len=b.readUInt32LE(at+24),compressed=b.readUInt32LE(at+20),n=b.readUInt16LE(at+28),next=at+46+n+b.readUInt16LE(at+30)+b.readUInt16LE(at+32),offset=b.readUInt32LE(at+42);
   total+=len;if(next>end||!n||(flags&~0x080e)||![0,8].includes(method)||len>8388608||total>16777216||len>Math.max(65536,compressed*250)||offset+30>start||b.readUInt32LE(offset)!==0x04034b50)return null;
   const ln=b.readUInt16LE(offset+26),le=b.readUInt16LE(offset+28),name=b.subarray(at+46,at+46+n).toString("utf8"),key=name.toLowerCase(),dataStart=offset+30+ln+le,dataEnd=dataStart+compressed;
   if(b.readUInt16LE(offset+6)!==flags||b.readUInt16LE(offset+8)!==method||dataEnd>start||!b.subarray(offset+30,offset+30+ln).equals(b.subarray(at+46,at+46+n))||name.startsWith("/")||name.includes("\\")||name.split("/").some(x=>x===".."||x===".")||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(name)||names.has(key)||/vbaProject|vbaData|activeX|(?:^|\/)embeddings\/|\.exe$|\.dll$/i.test(name))return null;
   if((b.readUInt32LE(at+38)>>>16&0xf000)===0xa000)return null;
   let finish=dataEnd;
   if(flags&8){
    const marker=dataEnd+4<=start&&b.readUInt32LE(dataEnd)===0x08074b50?4:0;finish+=marker+12;
    if(finish>start||b.readUInt32LE(dataEnd+marker)!==crc||b.readUInt32LE(dataEnd+marker+4)!==compressed||b.readUInt32LE(dataEnd+marker+8)!==len)return null;
   }else if(b.readUInt32LE(offset+14)!==crc||b.readUInt32LE(offset+18)!==compressed||b.readUInt32LE(offset+22)!==len)return null;
   let plain;try{const data=b.subarray(dataStart,dataEnd);plain=method===0?data:inflateRawSync(data,{maxOutputLength:Math.max(1,len)});}catch{return null;}
   if(plain.length!==len||crc32(plain)!==crc)return null;
   if(key==="[content_types].xml"){if(len>262144)return null;contentTypes=plain.toString("utf8");}
   ranges.push([offset,finish]);names.add(key);at=next;
  }
  ranges.sort((a,b)=>a[0]-b[0]);if(ranges[0]?.[0]!==0||ranges.some((r,i)=>i&&r[0]<ranges[i-1][1]))return null;
  if(at!==end||!names.has("[content_types].xml")||!names.has(extPaths[ext])||!contentTypes||/macroEnabled|vbaProject|activeX|<!DOCTYPE|<!ENTITY/i.test(contentTypes))return null;
 }
 return {nome,ext,tamanho:b.length,hash:sha(b)};
}
export async function salvarOriginal(banco,uid,nome,bytes,{id=null,esperada=null,sessaoHash=null,ring=null}={}){
 const f=validarOriginal(nome,bytes);if(!f)return err("Arquivo inválido ou acima de 2 MiB.",422);
 if(id!==null&&(!idOk(id)||!Number.isInteger(esperada)||esperada<1||esperada>=3))return err("Versão inválida ou limite de três versões.",409);
 try{return await banco.transacao(async tx=>{
  let doc=id,version=1;const now=Date.now();
  const active=await tx.um("SELECT id FROM auth_user WHERE id=? AND is_active=1 AND senha_provisoria=0",[uid]);
  if(!active)reject("Conta indisponível.",403);
  if(sessaoHash!==null&&!await tx.um("SELECT id_hash FROM sessoes WHERE id_hash=? AND usuario_id=? AND expira_em>?",[sessaoHash,uid,instanteParaBanco(new Date(now))]))reject("Sessão expirada.",403);
  if(doc){
   const old=await tx.um("SELECT versoes,ext FROM core_meet_original_salvo WHERE id=? AND owner_id=?",[doc,uid]);
   if(!old)reject("Documento indisponível.",404);
   if(old.ext!==f.ext||Number(old.versoes)!==esperada)reject("Tipo diferente ou versão atualizada.",409);
   version=esperada+1;
   if((await tx.executar("UPDATE core_meet_original_salvo SET versoes=?,tamanho=? WHERE id=? AND owner_id=? AND versoes=?",[version,f.tamanho,doc,uid,esperada])).alterados!==1)reject("Documento atualizado.",409);
  }else{
   doc=randomUUID();const rows=await tx.consultar("SELECT slot FROM core_meet_original_salvo WHERE owner_id=?",[uid]),used=new Set(rows.map(x=>Number(x.slot))),slot=[1,2,3].find(j=>!used.has(j));
   if(!slot)reject("Limite de três documentos próprios.",409);
   if((await tx.executar("INSERT INTO core_meet_original_salvo(id,owner_id,slot,titulo,setor,tamanho,versoes,ext,criado) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_id,slot) DO NOTHING",[doc,uid,slot,f.nome,null,f.tamanho,1,f.ext,now])).alterados!==1)reject("Biblioteca ocupada. Tente novamente.",409);
  }
  const rows=await tx.consultar("SELECT global_slot FROM core_meet_original_versao"),used=new Set(rows.map(x=>Number(x.global_slot))),slot=Array.from({length:100},(_,j)=>j+1).find(j=>!used.has(j));
  if(!slot)reject("Limite global de armazenamento atingido.",409);
  const stored=ring?cifrarOriginal(bytes,doc,version,ring):{conteudo:bytes,keyId:null};
  if((await tx.executar("INSERT INTO core_meet_original_versao(item_id,versao,global_slot,nome,tamanho,hash,conteudo,criado,chave_id) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT(global_slot) DO NOTHING",[doc,version,slot,f.nome,f.tamanho,f.hash,stored.conteudo,now,stored.keyId])).alterados!==1)reject("Biblioteca ocupada. Tente novamente.",409);
  return {id:doc,versao:version};
 });}catch(e){if(e instanceof Refusal)return e.result;throw e;}
}
export async function baixarOriginal(banco,uid,id,versao,{ring=null,permitirLegado=!ring}={}){
 if(!idOk(id)||!Number.isInteger(versao)||versao<1||versao>3)return err("Documento indisponível.",404);
 const p=await perfilCorporativo(banco,uid),setor=setorValido(p?.setor)?p.setor:null;
 const row=await banco.um("SELECT v.nome,v.tamanho,v.hash,v.conteudo,v.chave_id FROM core_meet_original_versao v JOIN core_meet_original_salvo a ON a.id=v.item_id JOIN auth_user u ON u.id=? AND u.is_active=1 AND u.senha_provisoria=0 WHERE v.item_id=? AND v.versao=? AND (a.owner_id=? OR (a.setor=? AND EXISTS (SELECT 1 FROM core_corp_perfil p WHERE p.usuario_id=u.id AND p.setor=a.setor)) OR EXISTS (SELECT 1 FROM core_meet_original_acesso g WHERE g.item_id=a.id AND g.usuario_id=?))",[uid,id,versao,uid,setor,uid]);
 if(!row)return err("Documento indisponível.",404);
 try{return {nome:row.nome,bytes:decifrarOriginal(row,id,versao,ring,{permitirLegado})};}catch{return err("Integridade ou chave indisponível. Contate a administração.",409);}
}
export async function listarVersoesOriginais(banco,ids){
 if(!ids.length)return [];
 return banco.consultar("SELECT item_id,versao,nome,tamanho,criado FROM core_meet_original_versao WHERE item_id IN ("+ids.map(()=>"?").join(",")+") ORDER BY versao DESC",ids);
}
