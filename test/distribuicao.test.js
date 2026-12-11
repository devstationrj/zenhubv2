import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {sugerirResponsaveis} from "../backend/dominio/distribuicao.js";
import {hojeNoFuso,somarDias} from "../backend/dominio/tempo.js";
test("08.6: carga ponderada do destino, aprovação, elegibilidade e decisão manual",async t=>{
 const s=await subir();t.after(()=>s.encerrar());const ids={},nav={};
 for(const [login,setor] of [["dist-origem","cac"],["dist-a","ti"],["dist-b","ti"],["dist-outro","financeiro"],["dist-inativo","ti"],["dist-provisorio","ti"]]){
  const id=await s.criarConta(login,"Marketing");ids[login]=id;
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel:"colaborador"},{retorno:null});
  nav[login]=s.navegador();await nav[login].entrar(login);await nav[login].get("/trabalho/");
 }
 await s.banco.executar("UPDATE auth_user SET is_active=0 WHERE id=?",[ids["dist-inativo"]]);
 await s.banco.executar("UPDATE auth_user SET senha_provisoria=1 WHERE id=?",[ids["dist-provisorio"]]);
 const origem=nav["dist-origem"],a=nav["dist-a"],b=nav["dist-b"];
 const hoje=hojeNoFuso(s.config.fuso),base={destino:"ti",titulo:"Demanda para distribuição",descricao:"Uma descrição fictícia para testar a distribuição.",categoria:"Documentação",prioridade:"normal"};
 const criar=async(extra={})=>{const r=await origem.post("/trabalho/nova/",{...base,...extra});assert.equal(r.status,303);return r.local;};
 const atribuir=(browser,p,id,versao="1")=>browser.post(p+"atualizar/",{acao:"atribuir",versao,responsavel_id:String(id)});
 const alta=await criar({titulo:"Carga alta vencida",prioridade:"alta",prazo:somarDias(hoje,-1)});
 assert.equal((await atribuir(a,alta,ids["dist-a"])).status,303);
 const baixa=await criar({titulo:"Carga baixa normal",prioridade:"baixa"});
 assert.equal((await atribuir(b,baixa,ids["dist-b"])).status,303);
 const p=await criar(),id=Number(p.match(/\d+/)[0]),d=await s.banco.um("SELECT * FROM core_corp_demanda WHERE id=?",[id]);
 const cargas=await sugerirResponsaveis(s.banco,d,hoje);
 assert.deepEqual(cargas.map(c=>[c.id,c.ativas,c.altas,c.vencidas,c.pontos]),[[ids["dist-b"],1,0,0,1],[ids["dist-a"],1,1,1,4]]);
 const tela=(await a.get(p)).texto;
 assert.match(tela,/data-distribuicao/);
 assert.ok(tela.indexOf('data-candidato="'+ids["dist-b"]+'"')<tela.indexOf('data-candidato="'+ids["dist-a"]+'"'));
 assert.doesNotMatch((await origem.get(p)).texto,/data-distribuicao/);
 assert.doesNotMatch(tela,/dist-inativo|dist-provisorio/);
 assert.ok(!d.responsavel_id);
 for(const nome of ["dist-inativo","dist-provisorio","dist-outro"])assert.equal((await atribuir(a,p,ids[nome])).status,400);
 const pendente=await criar({politica_aprovacao:"diretoria"});
 assert.doesNotMatch((await a.get(pendente)).texto,/data-distribuicao/);
 assert.equal((await atribuir(a,pendente,ids["dist-b"])).status,409);
 // A equipe pode escolher outra pessoa; a recomendação não é ordem automática.
 assert.equal((await atribuir(a,p,ids["dist-a"])).status,303);
 const atual=await s.banco.um("SELECT * FROM core_corp_demanda WHERE id=?",[id]);
 assert.equal(Number(atual.responsavel_id),ids["dist-a"]);
 assert.deepEqual((await sugerirResponsaveis(s.banco,atual,hoje)).map(c=>c.pontos),[1,4]);
 assert.equal((await atribuir(b,p,ids["dist-b"])).status,409);
});
