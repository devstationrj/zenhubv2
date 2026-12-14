import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,mkdir,writeFile,readFile,readdir,realpath,rm,symlink} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomBytes} from "node:crypto";
import {execFileSync} from "node:child_process";
import {verificarMidiaProducao} from "../backend/midia-producao.js";
import {criarManifesto,verificarManifesto} from "../scripts/backup-conjunto.mjs";

test("10.05: mídia PROD exige montagem exata e gravável, sem criar diretório ausente",async t=>{
 const dir=await realpath(await mkdtemp(path.join(tmpdir(),"zen-midia-")));t.after(()=>rm(dir,{recursive:true,force:true}));
 const media=path.join(dir,"media");await mkdir(media);
 const mont=alvo=>"1 2 0:1 / "+alvo+" rw,relatime - ext4 /dev/fixture rw";
 const op={escrita:true,lerMontagens:async()=>mont(media)};
 await verificarMidiaProducao(media,op);
 assert.deepEqual(await readdir(media),[]);
 await assert.rejects(verificarMidiaProducao(media,{lerMontagens:async()=>mont(dir)}),/MEDIA_ROOT/);
 await assert.rejects(verificarMidiaProducao(media,{lerMontagens:async()=>mont(media).replace("rw,relatime","ro,relatime")}),/MEDIA_ROOT/);
 await assert.rejects(verificarMidiaProducao(path.join(dir,"ausente"),op),/MEDIA_ROOT/);
 const alias=path.join(dir,"alias");await symlink(media,alias,"dir");
 await assert.rejects(verificarMidiaProducao(alias,{lerMontagens:async()=>mont(alias)}),/MEDIA_ROOT/);
});
test("10.05: manifesto autenticado vincula envelopes, ambiente e versão; não sobrescreve",async t=>{
 const dir=await realpath(await mkdtemp(path.join(tmpdir(),"zen-conjunto-")));t.after(()=>rm(dir,{recursive:true,force:true}));
 const env={ZEN_BACKUP_KEY:randomBytes(32).toString("base64url")};
 const op={pasta:dir,ambiente:"hml",commit:"a".repeat(40),env};
 for(const nome of ["db","media"]){
  const raw=path.join(dir,nome+".fixture");await writeFile(raw,"fixture "+nome);
  execFileSync(process.execPath,["scripts/backup-arquivo-seguro.mjs","selar",raw,path.join(dir,nome)],{env,stdio:"pipe"});
 }
 await assert.rejects(criarManifesto(op),/Confirme/);
 const p=await criarManifesto({...op,confirmacao:"--captura-coordenada"});
 assert.deepEqual(await verificarManifesto(op),p);
 await assert.rejects(criarManifesto({...op,confirmacao:"--captura-coordenada"}));
 await assert.rejects(verificarManifesto({...op,ambiente:"prod"}),/Ambiente/);
 await assert.rejects(verificarManifesto({...op,commit:"b".repeat(40)}),/commit/);
 await assert.rejects(verificarManifesto({...op,env:{ZEN_BACKUP_KEY:randomBytes(32).toString("base64url")}}),/Autenticação/);
 const arquivo=path.join(dir,"media","arquivo.zenbackup"),original=await readFile(arquivo);
 await writeFile(arquivo,await readFile(path.join(dir,"db","arquivo.zenbackup")));
 await assert.rejects(verificarManifesto(op),/Integridade/);
 await writeFile(arquivo,original);assert.deepEqual(await verificarManifesto(op),p);
 const manifest=path.join(dir,"manifesto.json"),doc=JSON.parse(await readFile(manifest,"utf8"));
 doc.payload.criado_em="2026-01-01T00:00:00.000Z";await writeFile(manifest,JSON.stringify(doc));
 await assert.rejects(verificarManifesto(op),/Autenticação/);
});
