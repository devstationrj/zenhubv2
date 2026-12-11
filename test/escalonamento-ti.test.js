import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {motivosEscalonamento} from "../backend/dominio/chamados.js";
import {processarEscalonamentoTI} from "../backend/dominio/escalonamento-ti.js";
import {listar,naoLidas} from "../backend/dominio/notificacoes.js";

test("08.4: classificação, SLA e exclusão de problemas e chamados resolvidos",()=>{
 const agora=Date.parse("2026-12-11T12:00:00Z"),c={tipo:"incidente",status:"triagem",prioridade:"P1",criado_em:"2026-12-11T06:00:00Z",prazo_resposta:"2026-12-11T07:00:00Z",prazo_solucao:"2026-12-11T10:00:00Z"};
 assert.deepEqual(motivosEscalonamento(c,agora).map(x=>x.etapa),["p1","resposta","solucao"]);
 assert.deepEqual(motivosEscalonamento({...c,primeira_resposta_em:c.criado_em},agora).map(x=>x.etapa),["p1","solucao"]);
 assert.equal(motivosEscalonamento({...c,status:"resolvido"},agora).length,0);
 assert.equal(motivosEscalonamento({...c,tipo:"problema"},agora).length,0);
});
test("08.4: notifica gestão autorizada uma vez, fila setorial e revogação sem assumir chamado",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const adm=await s.criarConta("esc-admin","Administracao",{superusuario:true}),gestor=await s.criarConta("esc-gestor","Marketing"),tec=await s.criarConta("esc-tec","Marketing"),outro=await s.criarConta("esc-outro","Marketing"),sol=await s.criarConta("esc-user","Diretoria");
 for(const [id,setor] of [[gestor,"gestao_ti"],[tec,"infraestrutura"],[outro,"suporte"]])await s.banco.executar("INSERT INTO core_ti_acesso(usuario_id,setor) VALUES (?,?)",[id,setor]);
 const u=s.navegador();await u.entrar("esc-user");await u.get("/chamados/");
 const r=await u.post("/chamados/novo/",{tipo:"incidente",categoria:"internet",impacto_informado:"alto",titulo:"Internet geral indisponível",descricao:"Indisponibilidade de rede para todos os setores."});assert.equal(r.status,302);
 const id=Number(r.local.match(/\d+/)[0]);
 const antes=await s.banco.um("SELECT * FROM core_ti_chamado WHERE id=?",[id]);
 const futuro=Date.now()+5*3600000;
 const rodar=()=>processarEscalonamentoTI({banco:s.banco,hub:s.hub,agora:futuro});
 const resultados=await Promise.all([rodar(),rodar()]);assert.equal(resultados.reduce((a,b)=>a+b,0),6);assert.equal(await rodar(),0);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) n FROM core_ti_escalonamento")).n),6);
 assert.deepEqual(await s.banco.um("SELECT * FROM core_ti_chamado WHERE id=?",[id]),antes);
 assert.equal(await naoLidas(s.banco,tec),0);assert.equal(await naoLidas(s.banco,sol),0);
 const a=s.navegador(),b=s.navegador(),c=s.navegador();await a.entrar("esc-admin");await b.entrar("esc-tec");await c.entrar("esc-outro");
 assert.match((await a.get("/chamados/?aba=escalonados")).texto,/Internet geral indisponível/);
 assert.match((await b.get("/chamados/?aba=escalonados")).texto,/Internet geral indisponível/);
 assert.doesNotMatch((await c.get("/chamados/?aba=escalonados")).texto,/Internet geral indisponível/);
 assert.equal((await u.get("/chamados/?aba=escalonados")).status,403);
 // A leitura usa o relógio atual: apenas P1 está ativo antes dos vencimentos reais.
 const aviso=(await listar(s.banco,adm)).find(n=>n.texto.includes("P1 crítico"));assert.ok(aviso);
 assert.equal((await a.get("/notificacoes/"+aviso.id+"/abrir/")).local,r.local);
 assert.equal((await b.get("/notificacoes/"+aviso.id+"/abrir/")).status,404);
 assert.ok(await naoLidas(s.banco,gestor)>0);
 await s.banco.executar("DELETE FROM core_ti_acesso WHERE usuario_id=?",[gestor]);
 assert.equal(await naoLidas(s.banco,gestor),0);
 await s.banco.executar("UPDATE core_ti_chamado SET status='resolvido' WHERE id=?",[id]);
 assert.equal(await naoLidas(s.banco,adm),0);assert.equal(await rodar(),0);
});
