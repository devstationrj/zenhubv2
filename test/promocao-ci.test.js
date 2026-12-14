import test from "node:test";
import assert from "node:assert/strict";
import {verificarPromocao} from "../scripts/verificar-promocao.mjs";
const sha="a".repeat(40),branch="release/10",ok={status:"completed",conclusion:"success"};
const fixture=()=>{
 const specs=[
 [448508863,[["Segurança e dependências de produção",["Bloquear artefatos sensíveis versionados","Auditar dependências de produção (bloqueia alta/crítica ou resultado inconclusivo)"]],["Auditoria e testes (SQLite)",["Auditoria (lint, Knip e recursos)","Testes"]],["Testes no PostgreSQL 16 (o mesmo do Render)",["Testes","Ensaio de dump e restore PostgreSQL isolado"]]]],
 [448634443,[["chromium",["Testes no navegador"]]]],
 [448634437,[["interface-pdf",["PDF raster de 250 MiB","PDF raster de 500 MiB","Auditoria visual dos módulos (gate estrito)"]],["estabilidade",["80 contas fictícias durante 120 segundos"]]]],
 [448767095,[["visual",["Navegador, TV Full HD e 4K, exportação","Navegação e responsividade Design 3.0","Abrir XLSX com leitor independente (somente CI)"]]]]
 ];
 const runs=specs.map(([workflow_id],i)=>({workflow_id,id:100+i,head_sha:sha,head_branch:branch,event:"push",run_attempt:1,...ok}));
 const jobs=Object.fromEntries(specs.map(([,j],i)=>[100+i,j.map(([name,passos])=>({name,run_id:100+i,head_sha:sha,...ok,steps:passos.map(name=>({name,...ok}))}))]));
 const op={branch,sha,lerHead:async()=>sha,lerRuns:async()=>runs,lerJobs:async id=>jobs[id]};
 return {runs,jobs,op};
};
test("10.03: promoção exige quatro workflows do HEAD e todos os jobs/passos obrigatórios",async()=>{
 const f=fixture();assert.equal((await verificarPromocao(f.op)).workflows.length,4);
 f.runs[0].head_sha="b".repeat(40);await assert.rejects(verificarPromocao(f.op),/não aprovada/);
});
test("10.03: falha, pendência, skip ou novo run bloqueiam mesmo com sucesso anterior",async()=>{
 for(const status of [{status:"in_progress",conclusion:null},{status:"completed",conclusion:"failure"},{status:"completed",conclusion:"skipped"}]){
  const f=fixture();f.runs.push({...f.runs[0],id:999,...status});await assert.rejects(verificarPromocao(f.op),/não aprovada/);
 }
 const f=fixture();f.jobs[100][2].steps[1].conclusion="skipped";await assert.rejects(verificarPromocao(f.op),/dump e restore/);
 const g=fixture();g.jobs[102].pop();await assert.rejects(verificarPromocao(g.op),/estabilidade/);
});
test("10.03: mudança concorrente de HEAD ou tentativa impede promoção",async()=>{
 const f=fixture();let n=0;f.op.lerHead=async()=>++n===1?sha:"b".repeat(40);await assert.rejects(verificarPromocao(f.op),/HEAD mudou/);
 const g=fixture();let chamadas=0;g.op.lerRuns=async()=>{if(++chamadas===2)g.runs[0].run_attempt++;return g.runs;};await assert.rejects(verificarPromocao(g.op),/mudaram/);
 await assert.rejects(verificarPromocao({...fixture().op,branch:"main"}),/branch autorizada/);
});
