import {spawnSync} from "node:child_process";
import {existsSync} from "node:fs";
const reportOnly=process.argv.includes("--report-only"),includeSfu=process.argv.includes("--sfu");
const roots=[".","infra/presentations",...(includeSfu?["infra/meetings"]:[])];
let problem=false;
for(const cwd of roots){
 if(!existsSync(cwd+"/package-lock.json")){console.log("[audit-deps]",cwd,"LOCKFILE AUSENTE; resultado inconclusivo");problem=true;continue;}
 const args=["audit","--omit=dev","--json","--audit-level=high"],npm=process.env.npm_execpath;
 const r=spawnSync(npm?process.execPath:"npm",npm?[npm,...args]:args,{cwd,encoding:"utf8",timeout:45000,maxBuffer:4194304});
 let d;try{d=JSON.parse(r.stdout||"");}catch{}
 if(r.error||!d?.metadata?.vulnerabilities||d.error){console.log("[audit-deps]",cwd,"AUDITORIA INCONCLUSIVA (registro/timeout)");problem=true;continue;}
 const v=d.metadata.vulnerabilities;
 if(!["info","low","moderate","high","critical"].every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)){console.log("[audit-deps]",cwd,"AUDITORIA INCONCLUSIVA (contagens inválidas)");problem=true;continue;}
 console.log("[audit-deps]",cwd,JSON.stringify(v));
 for(const [name,item] of Object.entries(d.vulnerabilities||{}))if(["high","critical"].includes(item.severity))console.log("[audit-deps]",cwd,item.severity,name);
 if(v.high||v.critical||r.status!==0)problem=true;
}
if(problem&&!reportOnly)process.exitCode=1;
