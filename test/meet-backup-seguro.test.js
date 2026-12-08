import test from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtemp,readFile,writeFile,stat,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomBytes} from "node:crypto";
import {spawnSync} from "node:child_process";
test("05.3: backup SQLite cifrado, restauração isolada e rejeição de adulteração",async t=>{
 const dir=await mkdtemp(path.join(tmpdir(),"zen-backup-test-"));t.after(()=>rm(dir,{recursive:true,force:true}));
 const src=path.join(dir,"source.sqlite3"),db=new DatabaseSync(src);
 db.exec("PRAGMA journal_mode=WAL; CREATE TABLE fixture (value TEXT); INSERT INTO fixture VALUES ('dados-ficticios-zen');");
 t.after(()=>db.close());
 const key=randomBytes(32).toString("base64url"),run=(mode,source,out,k=key)=>spawnSync(process.execPath,["scripts/meet-backup-seguro.mjs",mode,source,out],{env:{PATH:process.env.PATH||"",ZEN_BACKUP_KEY:k},encoding:"utf8"});
 const dest=path.join(dir,"backup"),restored=path.join(dir,"restore"),file=path.join(dest,"snapshot.zenbackup");
 assert.equal(run("backup",src,dest).status,0);const bytes=await readFile(file);assert.equal(bytes.subarray(0,8).toString(),"ZENBAK01");assert.equal(bytes.includes(Buffer.from("dados-ficticios-zen")),false);
 await assert.rejects(stat(path.join(dest,".snapshot.tmp")));
 assert.equal(run("restore",file,restored).status,0);const check=new DatabaseSync(path.join(restored,"snapshot.sqlite3"),{readOnly:true});try{assert.equal(check.prepare("SELECT value FROM fixture").get().value,"dados-ficticios-zen");}finally{check.close();}
 assert.notEqual(run("restore",file,restored).status,0);
 const wrong=path.join(dir,"wrong");assert.notEqual(run("restore",file,wrong,randomBytes(32).toString("base64url")).status,0);await assert.rejects(stat(wrong));
 const damaged=path.join(dir,"damaged");bytes[25]^=1;await writeFile(damaged,bytes);const invalid=path.join(dir,"invalid");assert.notEqual(run("restore",damaged,invalid).status,0);await assert.rejects(stat(invalid));
});
