import test from "node:test";
import assert from "node:assert/strict";
import {subir,SENHA} from "./apoio-web.js";
import {popularDemoCorporativa} from "../backend/banco/popular-demo-corporativa.js";
test("05.8.9: ensaio corporativo isolado, chamado e perfis reais da demonstração",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await popularDemoCorporativa(s.banco,{senha:SENHA,senhaAdmin:SENHA,umaVez:true});
 assert.equal(await popularDemoCorporativa(s.banco,{senha:SENHA,senhaAdmin:SENHA,umaVez:true}),false);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_corp_demanda")).n),50);
 const names=["demo.marketing","demo.suporte","demo.financeiro","demo.diretoria","demo.dev","demo.admin"],browsers=[];
 for(const name of names){const nav=s.navegador();assert.ok([302,303].includes((await nav.entrar(name)).status));assert.equal((await nav.get("/chamados/")).status,200);browsers.push(nav);}
 const [user,support,finance,dir,dev,admin]=browsers;
 const ticket=await user.post("/chamados/novo/",{tipo:"incidente",setor:"suporte",titulo:"Falha fictícia de demonstração",descricao:"Simulação de solicitação interna para validação do fluxo completo."});assert.equal(ticket.status,302);
 const target=ticket.local;assert.equal((await finance.get(target)).status,404);assert.equal((await user.post(target+"atualizar/",{acao:"assumir"})).status,403);
 assert.equal((await support.get(target)).status,200);
 for(const body of [{acao:"classificar",impacto:"alto",urgencia:"alto",motivo:"Validação do atendimento de demonstração."},{acao:"assumir"},{acao:"status",status:"resolvido",solucao:"Ambiente fictício restaurado para demonstração."}])assert.equal((await support.post(target+"atualizar/",body)).status,302);
 assert.equal((await user.post(target+"atualizar/",{acao:"confirmar"})).status,302);
 assert.match((await user.get(target)).texto,/Fechado/);
 assert.equal((await dir.get("/insights/")).status,200);assert.equal((await dev.get("/insights/")).status,200);assert.equal((await admin.get("/administracao/monitoramento/dados/")).status,200);
 assert.ok([403,404].includes((await user.get("/administracao/monitoramento/dados/")).status));
});
