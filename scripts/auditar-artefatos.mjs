// Verificação de nomes de arquivos rastreados, não scanner de conteúdo/histórico.
import {execFileSync} from "node:child_process";
const files=execFileSync("git",["ls-files","-z"],{encoding:"utf8",maxBuffer:16*1024*1024}).split("\0").filter(Boolean);
const bloqueados=files.filter(p=>{
 const nome=p.split("/").at(-1).toLowerCase();
 if(nome===".env.example")return false;
 return /^\.env(?:\.|$)/.test(nome)||/\.(?:sqlite3?|db)(?:-(?:wal|shm|journal))?$/.test(nome)||/\.(?:dump|zenbackup|pem|key|p12|pfx)$/.test(nome)||/\.sql\.gz$/.test(nome)||nome==="arquivo.restaurado";
});
if(bloqueados.length){
 console.error("[audit-artifacts] "+bloqueados.length+" arquivo(s) potencialmente sensível(is) rastreado(s). Revisar no Git local; não imprimir conteúdo.");
 process.exitCode=1;
}else console.log("[audit-artifacts] Nenhum nome proibido encontrado nos arquivos rastreados.");
