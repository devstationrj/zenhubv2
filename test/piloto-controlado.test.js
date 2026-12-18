import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";

// Apenas fixtures locais; a mesma jornada roda em SQLite e PostgreSQL do CI.
// Perfis iniciais são preparados em banco, mas concessão/revogação, publicação,
// atendimento e confirmação passam pelas rotas reais com sessões distintas.
test("10.08: piloto de atendimento e conhecimento com isolamento intersetorial",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={};
 for(const [login,grupo,setor,papel,superusuario] of [
  ["piloto-admin","Administracao",null,null,true],
  ["piloto-tecnico","Marketing","ti","gestor",false],
  ["piloto-leitor","Marketing","ti","colaborador",false],
  ["piloto-solicitante","Marketing","cadastro","colaborador",false],
  ["piloto-financeiro","Marketing","financeiro","gestor",false]
 ]){
  const id=ids[login]=await s.criarConta(login,grupo,{pessoa:login,superusuario});
  if(papel)await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  const nav=n[login]=s.navegador();
  assert.ok([302,303].includes((await nav.entrar(login)).status));
  assert.equal((await nav.get("/chamados/")).status,200);
 }
 const admin=n["piloto-admin"],tec=n["piloto-tecnico"],leitor=n["piloto-leitor"],sol=n["piloto-solicitante"],fora=n["piloto-financeiro"];
 const grant={usuario_id:String(ids["piloto-tecnico"]),setor:"infraestrutura"};
 const artigo={categoria:"onboarding",titulo:"Rotina sintética de conectividade",conteudo:"## Orientação\n\nProcedimento de treinamento exclusivo com marcador pilotowiki1008.",confirmar:"1"};
 // Todo o pessoal de T.I. opera a fila da empresa toda, com ou sem concessão (18/12/2026).
 assert.equal((await tec.get("/chamados/fila/")).status,200);
 assert.equal((await fora.post("/chamados/permissoes/",{...grant,acao:"conceder"})).status,403);
 assert.equal((await admin.post("/chamados/permissoes/",{...grant,acao:"conceder"})).status,302);
 assert.equal((await tec.get("/chamados/fila/")).status,200);
 assert.equal((await leitor.get("/chamados/fila/")).status,200);
 assert.equal((await fora.get("/chamados/fila/")).status,403);
 // Super Admin pode publicar globalmente na Wiki; a fixture independente não interfere na busca do piloto.
 const adminPub=await admin.post("/conhecimento/novo/",{...artigo,setor:"ti",titulo:"Manual administrativo do piloto",conteudo:"Documento sintético de controle da publicação administrativa."});
 assert.equal(adminPub.status,303);
 assert.equal((await sol.get(adminPub.local)).status,404);
 assert.equal((await admin.post(adminPub.local+"editar/",{acao:"arquivar",versao:"1",confirmar:"1"})).status,303);
 assert.equal((await leitor.post("/conhecimento/novo/",artigo)).status,403);
 assert.equal((await tec.post("/conhecimento/rascunho/",artigo)).status,303);
 const busca="/busca/?q=pilotowiki1008&modulo=wiki&formato=json";
 async function resultados(nav){
  const r=await nav.get(busca);assert.equal(r.status,200);assert.match(r.cabecalhos.get("cache-control"),/no-store/);
  return JSON.parse(r.texto).grupos.flatMap(g=>g.itens);
 }
 assert.equal((await resultados(leitor)).length,0);
 const publ=await tec.post("/conhecimento/novo/",artigo);assert.equal(publ.status,303);
 const wiki=publ.local,wid=Number(wiki.split("/").filter(Boolean).at(-1));
 assert.ok(wid);
 assert.ok((await resultados(leitor)).some(x=>x.href===wiki));
 for(const nav of [sol,fora]){
  assert.equal((await nav.get(wiki)).status,404);
  assert.ok(!(await resultados(nav)).some(x=>x.href===wiki));
 }
 assert.equal((await leitor.post(wiki+"leitura/",{versao:"1"})).status,303);
 assert.equal((await leitor.post(wiki+"editar/",{...artigo,versao:"1"})).status,403);
 const chamado=await sol.post("/chamados/novo/",{tipo:"incidente",categoria:"internet",impacto_informado:"medio",titulo:"Conectividade no piloto sintético",descricao:"Falha fictícia de conexão para o ensaio de atendimento entre setores."});
 assert.equal(chamado.status,302);
 const ticket=chamado.local,tid=Number(ticket.match(/\d+/)[0]),fila="/chamados/fila/"+tid+"/",atualizar=ticket+"atualizar/";
 assert.equal((await fora.get(ticket)).status,404);
 assert.equal((await leitor.get(ticket)).status,200,"T.I. vê o chamado aberto por outro setor");
 assert.equal((await sol.post(atualizar,{acao:"assumir"})).status,403);
 assert.equal((await tec.post(atualizar,{acao:"assumir"})).status,302);
 assert.equal((await tec.post(ticket+"conhecimento/",{artigo_id:String(wid)})).status,403);
 assert.equal((await tec.post(ticket+"mensagem/?contexto=fila",{mensagem:"Nota interna sintética pilotointerno1008.",interno:"1"})).status,302);
 assert.doesNotMatch((await sol.get(ticket)).texto,/pilotointerno1008/);
 assert.match((await tec.get(fila)).texto,/pilotointerno1008/);
 assert.equal((await tec.post(atualizar,{acao:"status",status:"resolvido",solucao:"Conexão fictícia restabelecida após diagnóstico."})).status,302);
 assert.equal((await tec.post(ticket+"conhecimento/",{artigo_id:String(wid)})).status,303);
 assert.match((await tec.get(fila)).texto,/Procedimento relacionado: Rotina sintética de conectividade/);
 const acompanhamento=await sol.get(ticket);
 assert.equal(acompanhamento.status,200);assert.doesNotMatch(acompanhamento.texto,/Rotina sintética de conectividade|pilotointerno1008/);
 assert.equal((await sol.post(atualizar,{acao:"reabrir",feedback:"Ainda ocorre falha na estação fictícia."})).status,302);
 assert.equal((await tec.post(atualizar,{acao:"status",status:"resolvido",solucao:"Configuração fictícia corrigida e conferida."})).status,302);
 assert.equal((await sol.post(atualizar,{acao:"confirmar",feedback:"O cenário fictício foi resolvido."})).status,302);
 assert.equal((await sol.post(atualizar,{acao:"avaliar",avaliacao:"5"})).status,302);
 const fechado=await s.banco.um("SELECT status,avaliacao,reaberturas,artigo_conhecimento_id FROM core_ti_chamado WHERE id=?",[tid]);
 assert.equal(fechado.status,"fechado");assert.equal(Number(fechado.avaliacao),5);assert.equal(Number(fechado.reaberturas),1);assert.equal(Number(fechado.artigo_conhecimento_id),wid);
 assert.equal((await tec.post(wiki+"editar/",{...artigo,titulo:"Rotina sintética revisada",versao:"1"})).status,303);
 assert.equal((await leitor.post(wiki+"leitura/",{versao:"1"})).status,409);
 assert.match((await leitor.get("/primeiros-passos/")).texto,new RegExp('data-onboarding-artigo="'+wid+'" data-concluida="0"'));
 assert.equal((await leitor.post(wiki+"leitura/",{versao:"2"})).status,303);
 assert.match((await leitor.get("/primeiros-passos/")).texto,new RegExp('data-onboarding-artigo="'+wid+'" data-concluida="1"'));
 assert.equal((await tec.post(wiki+"editar/",{acao:"arquivar",versao:"2",confirmar:"1"})).status,303);
 assert.equal((await leitor.get(wiki)).status,404);
 assert.doesNotMatch((await tec.get(fila)).texto,/Rotina sintética revisada/);
 assert.ok(!(await resultados(leitor)).some(x=>x.href===wiki));
 assert.equal((await admin.post("/chamados/permissoes/",{...grant,acao:"revogar"})).status,302);
 // Revogar a concessão não tira de quem é de T.I. a fila da empresa toda.
 assert.equal((await tec.get("/chamados/fila/")).status,200);
 assert.equal((await tec.get(ticket)).status,200);
 assert.equal((await sol.get(ticket)).status,200);
 assert.equal(Number((await s.banco.um("SELECT COUNT(*) AS n FROM core_zen_conhecimento_leitura WHERE artigo_id=? AND usuario_id=?",[wid,ids["piloto-leitor"]])).n),2);
});
