// Gate operacional somente leitura. Não faz push, merge, deploy, compra ou alteração de regras.
import {execFileSync} from "node:child_process";
import path from "node:path";
import {fileURLToPath} from "node:url";
const REPO="masamunedev/zenhub";
const REGRAS=[
 {id:448508863,nome:"Testes",jobs:[
  {nome:"Segurança e dependências de produção",passos:["Bloquear artefatos sensíveis versionados","Auditar dependências de produção (bloqueia alta/crítica ou resultado inconclusivo)"]},
  {nome:"Auditoria e testes (SQLite)",passos:["Auditoria (lint, Knip e recursos)","Testes"]},
  {nome:"Testes no PostgreSQL 16 (o mesmo do Render)",passos:["Testes","Ensaio de dump e restore PostgreSQL isolado"]}
 ]},
 {id:448634443,nome:"Reuniões — E2E Chromium",jobs:[{nome:"chromium",passos:["Testes no navegador"]}]},
 {id:448634437,nome:"Pré-homologação — ensaios ampliados",jobs:[{nome:"interface-pdf",passos:["PDF raster de 250 MiB","PDF raster de 500 MiB","Auditoria visual dos módulos (gate estrito)"]},{nome:"estabilidade",passos:["80 contas fictícias durante 120 segundos"]}]},
 {id:448767095,nome:"Zen Insights — homologação",jobs:[{nome:"visual",passos:["Navegador, TV Full HD e 4K, exportação","Navegação e responsividade Design 3.0","Abrir XLSX com leitor independente (somente CI)"]}]}
];
const shaValido=sha=>typeof sha==="string"&&/^[a-f0-9]{40}$/.test(sha);
const branchValida=branch=>["demo-ux-ui-2.0","release/10"].includes(branch);
const aprovado=x=>x?.status==="completed"&&x.conclusion==="success";
export async function verificarPromocao({branch,sha,lerHead,lerRuns,lerJobs}){
 if(!branchValida(branch)||!shaValido(sha))throw Error("Informe branch autorizada e SHA completo de 40 caracteres.");
 if(await lerHead(branch)!==sha)throw Error("HEAD diferente do SHA solicitado.");
 const runs=await lerRuns(sha),evidencias=[];
 for(const regra of REGRAS){
  const candidatos=runs.filter(r=>r.workflow_id===regra.id&&r.head_sha===sha&&r.head_branch===branch&&r.event==="push").sort((a,b)=>b.id-a.id||b.run_attempt-a.run_attempt);
  const run=candidatos[0];
  if(!aprovado(run)||!Number.isSafeInteger(run.id)||!Number.isSafeInteger(run.run_attempt)||run.run_attempt<1)throw Error(regra.nome+": execução push mais recente ausente ou não aprovada.");
  const jobs=await lerJobs(run.id,run.run_attempt);
  for(const esperado of regra.jobs){
   const encontrados=jobs.filter(j=>j.name===esperado.nome&&j.run_id===run.id&&j.head_sha===sha);
   if(encontrados.length!==1||!aprovado(encontrados[0]))throw Error(regra.nome+": job obrigatório não aprovado: "+esperado.nome);
   for(const passo of esperado.passos){
    const passos=encontrados[0].steps?.filter(s=>s.name===passo)||[];
    if(passos.length!==1||!aprovado(passos[0]))throw Error(regra.nome+": passo obrigatório não aprovado: "+passo);
   }
  }
  evidencias.push({workflow:regra.nome,runId:run.id,tentativa:run.run_attempt});
 }
 // Revalidar HEAD e última execução de cada workflow; rejeitar rerun durante a checagem.
 if(await lerHead(branch)!==sha)throw Error("HEAD mudou durante a checagem.");
 const finais=await lerRuns(sha);
 for(const [i,regra] of REGRAS.entries()){
  const atual=finais.filter(r=>r.workflow_id===regra.id&&r.head_sha===sha&&r.head_branch===branch&&r.event==="push").sort((a,b)=>b.id-a.id||b.run_attempt-a.run_attempt)[0];
  if(!aprovado(atual)||atual.id!==evidencias[i].runId||atual.run_attempt!==evidencias[i].tentativa)throw Error("Execuções mudaram durante a checagem.");
 }
 return {branch,sha,workflows:evidencias};
}
function api(endpoint,{paginado=false}={}){
 const args=["api",endpoint,...(paginado?["--paginate","--slurp"]:[])];
 try{return JSON.parse(execFileSync("gh",args,{encoding:"utf8",maxBuffer:32*1024*1024,stdio:["ignore","pipe","pipe"]}));}
 catch{throw Error("Falha na consulta GitHub. Verifique autenticação, acesso ao repositório e versão do gh.");}
}
async function principal(){
 const [branch,sha,...resto]=process.argv.slice(2);
 if(resto.length)throw Error("Uso: node scripts/verificar-promocao.mjs <branch> <SHA completo>");
 const raiz="/repos/"+REPO;
 const resultado=await verificarPromocao({branch,sha,
  lerHead:async b=>api(raiz+"/git/ref/heads/"+b).object.sha,
  lerRuns:async s=>api(raiz+"/actions/runs?event=push&head_sha="+s+"&per_page=100",{paginado:true}).flatMap(p=>p.workflow_runs),
  lerJobs:async (id,tentativa)=>api(raiz+"/actions/runs/"+id+"/attempts/"+tentativa+"/jobs?per_page=100",{paginado:true}).flatMap(p=>p.jobs)
 });
 console.log(JSON.stringify({aprovado:true,...resultado},null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 principal().catch(erro=>{console.error("[promoção bloqueada] "+erro.message);process.exitCode=1;});
}
