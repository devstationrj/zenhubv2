import test from "node:test";
import assert from "node:assert/strict";
import {criarMonitoramento} from "../backend/web/meet-monitoramento.js";
import {subir} from "./apoio-web.js";

test("05.4: diagnóstico agregado, cache, CPU por núcleo e indisponibilidade parcial",async()=>{
 let now=100000000,tick=0,calls=0,failed=false,auditFailed=false;
 const banco={async um(){calls++;if(failed)throw Error("postgres://credencial-secreta");return {ok:1};},async consultar(){if(auditFailed)throw Error("segredo");return [{evento:"sala_entrada",status:200,quantidade:"5"},{evento:"sala_midia_revogacao_falha",status:503,quantidade:"2"}];}};
 const snapshot=criarMonitoramento({banco,capacidade:()=>({ativas:1,residentes:1,reservadas:0,limites:{salas:12,presentes:80,presentesP2P:36},presentes:64,presentesP2P:30,presentesSFU:34,cacheBytes:1048576,draftBytes:0,sinais:2,signalBytes:0,objetosQuadro:0}),configurado:()=>({sfu:true,turn:false,limiteSalaSfu:60,secret:"nunca-expor"}),pendencias:()=>1,clock:()=>now,monotonic:()=>tick,cpu:()=>({user:tick*500,system:0}),memory:()=>({rss:104857600,heapUsed:1048576}),uptime:()=>60});
 const [a,b]=await Promise.all([snapshot(),snapshot()]);assert.equal(calls,1);assert.equal(a,b);assert.equal(a.processo.cpuPercent,null);assert.equal(a.auditoria.total,7);assert.equal(a.auditoria.rejeitados,2);assert.equal(a.auditoria.falhasMidia,2);assert.equal(a.reunioes.ocupacao,80);assert.equal(a.reunioes.cacheMiB,1);assert.equal(a.alertas.length,4);assert.equal(a.backup.estado,"nao_verificado");assert.ok(!JSON.stringify(a).includes("nunca-expor"));
 await snapshot();assert.equal(calls,1);
 now+=11000;tick+=11000;auditFailed=true;const c=await snapshot();assert.equal(c.processo.cpuPercent,50);assert.equal(c.banco.estado,"respondendo");assert.equal(c.auditoria.total,null);
 now+=11000;tick+=11000;failed=true;const d=await snapshot();assert.equal(d.banco.estado,"indisponivel");assert.equal(d.auditoria.estado,"indisponivel");assert.ok(!JSON.stringify(d).includes("credencial-secreta"));
});

test("05.4: somente superusuário abre painel e JSON; resposta não cacheável",async t=>{
 const s=await subir();t.after(()=>s.encerrar());await s.criarConta("monitor-dono",null,{superusuario:true});await s.criarConta("monitor-admin","Administracao");await s.criarConta("monitor-colaborador","Marketing");
 const path="/administracao/monitoramento/",api=path+"dados/",headers={Accept:"application/json","X-Requested-With":"XMLHttpRequest"};
 const anon=s.navegador();assert.equal((await anon.get(api,{cabecalhos:headers})).status,401);
 for(const user of ["monitor-admin","monitor-colaborador"]){const n=s.navegador();await n.entrar(user);for(const route of [path,api]){const response=await n.get(route,{cabecalhos:headers});assert.ok([403,404].includes(response.status));assert.ok(!response.texto.includes("memoriaMiB"));}}
 const owner=s.navegador();await owner.entrar("monitor-dono");assert.match((await owner.get("/administracao/")).texto,/Monitoramento da TI/);
 const page=await owner.get(path);assert.equal(page.status,200);assert.match(page.texto,/data-monitor-cost/);
 const response=await owner.get(api,{cabecalhos:headers});assert.equal(response.status,200);assert.match(response.cabecalhos.get("cache-control"),/no-store/);
 const data=JSON.parse(response.texto);assert.equal(data.banco.estado,"respondendo");assert.equal(data.reunioes.presencas,0);assert.equal(data.provedores.sfuConfigurado,false);assert.equal(data.provedores.turnConfigurado,false);assert.equal(data.consumo.estado,"nao_medido");assert.ok(data.operacional.http.total>=1);assert.equal(data.operacional.rotinas.length,5);assert.equal(data.operacional.rotinas.find(j=>j.nome==="recorrencias").estado,"desativada");
 for(const forbidden of ["SECRET_KEY","DATABASE_URL","credential","token","participantes","username"])assert.ok(!response.texto.includes(forbidden));
});
