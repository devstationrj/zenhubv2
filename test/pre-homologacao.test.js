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

test("05.8.9: demanda entre setores, conversa privada e agenda pessoal com perfis da demo",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await popularDemoCorporativa(s.banco,{senha:SENHA,senhaAdmin:SENHA,umaVez:true});
 const nomes=["demo.marketing","demo.financeiro","demo.suporte","demo.diretoria","demo.dev","demo.admin"];
 const navs=[];
 for(const nome of nomes){
  const nav=s.navegador();assert.ok([302,303].includes((await nav.entrar(nome)).status));
  // A sessão tem CSRF obtido da página autenticada.
  assert.equal((await nav.get("/chamados/")).status,200);
  navs.push(nav);
 }
 const [marketing,finance,support,dir,dev,admin]=navs;
 const financeId=(await s.banco.um("SELECT id FROM auth_user WHERE username=?",["demo.financeiro"])).id;
 const titulo="Conferência de orçamento fictício";
 const r=await marketing.post("/trabalho/nova/",{origem:"ti",destino:"financeiro",titulo,descricao:"Conferência interna de orçamento fictício para homologação.",categoria:"Conferência",prioridade:"normal"});
 assert.equal(r.status,303);
 const target=r.local;
 // T.I. (demo.suporte) vê as demandas de todos os setores desde 17/12/2026, como a Diretoria.
 for(const nav of [marketing,finance,dir,dev,support])assert.equal((await nav.get(target)).status,200);
 for(const nav of [admin])assert.equal((await nav.get(target)).status,404);
 assert.equal((await marketing.post(target+"atualizar/",{acao:"estado",versao:"1",estado:"execucao",mensagem:"Tentativa sem autorização"})).status,403);
 assert.equal((await finance.post(target+"atualizar/",{acao:"atribuir",versao:"1",responsavel_id:financeId})).status,303);
 assert.equal((await finance.post(target+"atualizar/",{acao:"estado",versao:"1",estado:"execucao",mensagem:"Versão obsoleta"})).status,409);
 assert.equal((await finance.post(target+"atualizar/",{acao:"estado",versao:"2",estado:"execucao",mensagem:"Iniciada conferência"})).status,303);
 assert.equal((await finance.post(target+"atualizar/",{acao:"estado",versao:"3",estado:"concluida",mensagem:"Conferência concluída"})).status,303);
 assert.match((await marketing.get(target)).texto,/Concluída/);
 const registro=await s.banco.um("SELECT origem,estado FROM core_corp_demanda WHERE titulo=?",[titulo]);
 assert.equal(registro.origem,"marketing");assert.equal(registro.estado,"concluida");
 const fundo={cabecalhos:{"X-Requested-With":"fetch"}};
 const direta=await marketing.post("/chat/rapido/direta/",{conta:financeId},fundo);
 assert.equal(direta.status,200);
 const id=JSON.parse(direta.texto).id;assert.ok(id);
 const mensagem="Retorno privado fictício da conferência";
 const envio=await marketing.post("/chat/"+id+"/enviar/",{texto:mensagem},fundo);
 assert.ok([200,204].includes(envio.status), "Envio deve ser aceito");
 const leitura=await finance.get("/chat/rapido/"+id+"/");
 assert.equal(leitura.status,200);
 assert.ok(JSON.parse(leitura.texto).mensagens.some(m=>m.texto===mensagem&&!m.minha));
 for(const nav of [support,dir,dev,admin]){
  assert.equal((await nav.get("/chat/rapido/"+id+"/")).status,404);
  assert.equal((await nav.get("/chat/"+id+"/")).status,404);
  assert.equal((await nav.post("/chat/rapido/"+id+"/lida/",{},fundo)).status,404);
 }
 assert.equal((await finance.post("/chat/rapido/"+id+"/lida/",{},fundo)).status,204);
 const evento="Compromisso particular fictício de homologação";
 const {hojeNoFuso}=await import("../backend/dominio/tempo.js");
 await marketing.get("/agenda/nova/");
 const agenda=await marketing.post("/agenda/nova/",{titulo:evento,data:hojeNoFuso(s.config.fuso),hora:"10:00",tipo:"reuniao",canal:"",observacoes:"",visibilidade:"pessoal",equipe:""});
 assert.equal(agenda.status,302);
 const item=await s.banco.um("SELECT id FROM core_itemagenda WHERE titulo=?",[evento]);assert.ok(item);
 const rota="/agenda/"+item.id+"/";
 assert.equal((await marketing.get(rota)).status,200);
 for(const nav of [finance,support,dir,dev,admin])assert.equal((await nav.get(rota)).status,404);
 console.log("[hml-fluxos] Demanda intersetorial, conflito de versão, chat privado e agenda pessoal exercitados com seis perfis fictícios.");
});


test("09.19: revogação de alcance refletida na WikiZen, busca e onboarding sem apagar leitura",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const nav={},ids={};
 for(const [login,setor,papel] of [["final-gestor","cadastro","gestor"],["final-leitor","cadastro","colaborador"],["final-fora","financeiro","colaborador"]]){
  ids[login]=await s.criarConta(login,"Marketing",{pessoa:login});
  await s.banco.inserir("core_corp_perfil",{usuario_id:ids[login],setor,papel},{retorno:null});
  nav[login]=s.navegador();await nav[login].entrar(login);
  assert.equal((await nav[login].get("/primeiros-passos/")).status,200);
 }
 const gestor=nav["final-gestor"],leitor=nav["final-leitor"],fora=nav["final-fora"],uid=ids["final-leitor"];
 const artigo={categoria:"onboarding",titulo:"Orientação final sigilosa",conteudo:"## Procedimento\n\nInstrução exclusiva com marcador homologacaofinal9919.",confirmar:"1"};
 const novo=await gestor.post("/conhecimento/novo/",artigo);assert.equal(novo.status,303);
 const path=novo.local,id=Number(path.split("/").filter(Boolean).at(-1));
 const busca="/busca/?q=homologacaofinal9919&modulo=wiki&formato=json";
 async function conferir(browser,permitido){
  const detalhe=await browser.get(path);assert.equal(detalhe.status,permitido?200:404);
  const b=await browser.get(busca);assert.equal(b.status,200);assert.match(b.cabecalhos.get("cache-control"),/no-store/);
  const itens=JSON.parse(b.texto).grupos.flatMap(g=>g.itens);assert.equal(itens.some(x=>x.href===path),permitido);
  const guia=await browser.get("/primeiros-passos/");assert.equal(guia.status,200);assert.match(guia.cabecalhos.get("cache-control"),/no-store/);
  assert.equal(guia.texto.includes('data-onboarding-artigo="'+id+'"'),permitido);
 }
 await conferir(leitor,true);await conferir(fora,false);
 assert.equal((await leitor.post(path+"leitura/",{versao:"1"},{comCsrf:false})).status,403);
 assert.equal((await leitor.post(path+"leitura/",{versao:"1"})).status,303);
 await s.banco.executar("UPDATE core_corp_perfil SET setor=? WHERE usuario_id=?",["financeiro",uid]);
 await conferir(leitor,false);
 assert.equal((await leitor.post(path+"leitura/",{versao:"1"})).status,404);
 assert.ok(await s.banco.um("SELECT 1 AS sim FROM core_zen_conhecimento_leitura WHERE artigo_id=? AND versao=1 AND usuario_id=?",[id,uid]));
 await s.banco.executar("UPDATE core_corp_perfil SET setor=? WHERE usuario_id=?",["cadastro",uid]);
 await conferir(leitor,true);
 assert.match((await leitor.get("/primeiros-passos/")).texto,new RegExp('data-onboarding-artigo="'+id+'" data-concluida="1"'));
 assert.equal((await gestor.post(path+"editar/",{...artigo,versao:"1",titulo:"Orientação final revisada"})).status,303);
 assert.match((await leitor.get("/primeiros-passos/")).texto,new RegExp('data-onboarding-artigo="'+id+'" data-concluida="0"'));
 await conferir(fora,false);
 assert.equal((await gestor.post(path+"editar/",{acao:"arquivar",versao:"2",confirmar:"1"})).status,303);
 await conferir(leitor,false);
});
