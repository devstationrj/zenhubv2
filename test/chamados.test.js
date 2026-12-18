import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";
import { atende, podeVer, prioridade, filtroVisivel } from "../backend/dominio/chamados.js";

test("autorização TI é setorial e independente do administrador global",()=>{
  const c={solicitante_id:5,setor:"desenvolvimento",tipo:"incidente"};
  assert.equal(podeVer({id:7,is_superuser:true},[],c),false);
  assert.equal(podeVer({id:7},["suporte"],c),false);
  assert.equal(podeVer({id:7},["desenvolvimento"],c),true);
  assert.equal(podeVer({id:5},[],c),true);
  assert.equal(podeVer({id:5},[],{...c,tipo:"problema"}),false);
  assert.equal(atende(["gestao_ti"],"infraestrutura"),true);
  assert.deepEqual(filtroVisivel({id:7},["suporte"]).args,[7,"suporte"]);
  assert.equal(prioridade("alto","alto"),"P1");
});

test("abas nativas, filas restritas por área, problema e histórico",async(t)=>{
  const s=await subir();
  t.after(()=>s.encerrar());
  const adminId=await s.criarConta("admin-ti","Administracao",{superusuario:true});
  const devId=await s.criarConta("dev-ti","Marketing",{pessoa:"Desenvolvedor Demo"});
  const supportId=await s.criarConta("suporte-ti","Marketing",{pessoa:"Suporte Demo"});
  await s.criarConta("solicitante","Diretoria");
  await s.criarConta("outro","Diretoria");
  const admin=s.navegador(),dev=s.navegador(),support=s.navegador(),user=s.navegador(),other=s.navegador();
  for(const [browser,name] of [[admin,"admin-ti"],[dev,"dev-ti"],[support,"suporte-ti"],[user,"solicitante"],[other,"outro"]]){
    await browser.entrar(name);
    assert.equal((await browser.get("/chamados/")).status,200);
  }
  assert.equal((await admin.get("/chamados/?aba=pendentes")).status,200);
  assert.equal((await user.get("/chamados/?aba=pendentes")).status,403);
  assert.equal((await user.get("/chamados/?aba=permissoes")).status,403);
  assert.equal((await user.post("/chamados/permissoes/",{usuario_id:String(devId),setor:"desenvolvimento",acao:"conceder"})).status,403);
  const perf=await admin.get("/chamados/?aba=permissoes");
  assert.equal(perf.status,200);
  for(const [id,area] of [[devId,"desenvolvimento"],[supportId,"suporte"]]){
    const resp=await admin.post("/chamados/permissoes/",{usuario_id:String(id),setor:area,acao:"conceder"});
    assert.equal(resp.status,302);
  }
  const portal=await user.get("/chamados/");
  assert.match(portal.texto,/Solicitação/);
  assert.match(portal.texto,/Incidente/);
  assert.doesNotMatch(portal.texto,/aba=pendentes/);
  assert.match(portal.texto,/data-abrir-chamado href="\/chamados\/\?aba=novo"/);
  assert.doesNotMatch(portal.texto,/data-operacao-chamados/);
  assert.match((await admin.get("/chamados/")).texto,/data-operacao-chamados/);
  assert.equal((await user.get("/chamados/?aba=novo")).status,200);
  const devPortal=await dev.get("/chamados/");
  assert.match(devPortal.texto,/data-abrir-chamado href="\/chamados\/\?aba=novo"/);
  assert.match(devPortal.texto,/data-operacao-chamados href="\/chamados\/fila\/"/);
  const criar=(browser,tipo,setor,titulo)=>browser.post("/chamados/novo/",{tipo,setor,titulo,descricao:"Descrição de demonstração para atendimento de TI."});
  const ticket=await criar(user,"incidente","desenvolvimento","Falha Demo Aplicação");
  assert.equal(ticket.status,302);
  const path=ticket.local;
  const id=Number(path.match(/\d+/)[0]);
  assert.equal((await criar(user,"problema","desenvolvimento","Problema proibido")).status,403);
  assert.equal((await criar(user,"solicitacao","suporte","Instalação Demo Plugin")).status,302);
  const filaDev=await dev.get("/chamados/?aba=pendentes");
  assert.equal(filaDev.status,200);
  assert.match(filaDev.texto,/Falha Demo Aplicação/);
  assert.doesNotMatch(filaDev.texto,/Instalação Demo Plugin/);
  const filaSuporte=await support.get("/chamados/?aba=pendentes");
  assert.match(filaSuporte.texto,/Instalação Demo Plugin/);
  assert.doesNotMatch(filaSuporte.texto,/Falha Demo Aplicação/);
  assert.equal((await support.get(path)).status,404);
  assert.equal((await other.get(path)).status,404);
  assert.equal((await user.post(path+"atualizar/",{acao:"assumir"})).status,403);
  const problem=await criar(dev,"problema","desenvolvimento","Investigação Demo Aplicação");
  assert.equal(problem.status,302);
  const pId=Number(problem.local.match(/\d+/)[0]);
  assert.equal((await dev.post(path+"atualizar/",{acao:"vincular",problema_id:String(pId)})).status,302);
  assert.equal((await user.get(problem.local)).status,404);
  assert.equal((await dev.post(path+"atualizar/",{acao:"classificar",impacto:"alto",urgencia:"alto",motivo:"Indisponibilidade da aplicação demonstrativa"})).status,302);
  assert.equal((await dev.post(path+"atualizar/",{acao:"assumir"})).status,302);
  assert.equal((await s.banco.um("SELECT status FROM core_ti_chamado WHERE id=?",[id])).status,"em_atendimento");
  assert.equal((await admin.post(path+"atualizar/",{acao:"assumir"})).status,409);
  assert.equal((await dev.post(path+"atualizar/",{acao:"status",status:"resolvido",solucao:"Corrigida a falha no ambiente fictício."})).status,302);
  assert.doesNotMatch((await dev.get("/chamados/?aba=pendentes")).texto,/Falha Demo Aplicação/);
  assert.match((await user.get("/chamados/?aba=historico")).texto,/Falha Demo Aplicação/);
  assert.equal((await user.post(path+"atualizar/",{acao:"confirmar"})).status,302);
  const saved=await s.banco.um("SELECT status,problema_id FROM core_ti_chamado WHERE id=?",[id]);
  assert.equal(saved.status,"fechado");
  assert.equal(Number(saved.problema_id),pId);
  await admin.post("/chamados/permissoes/",{usuario_id:String(devId),setor:"desenvolvimento",acao:"revogar"});
  assert.equal((await dev.get("/chamados/?aba=pendentes")).status,403);
  assert.equal((await dev.get(path)).status,404);
  const revogado=await dev.get("/chamados/");
  assert.match(revogado.texto,/data-abrir-chamado/);
  assert.doesNotMatch(revogado.texto,/data-operacao-chamados/);
  // O superusuário mantém acesso integral à fila.
  assert.equal((await admin.get("/chamados/?aba=pendentes")).status,200);
});

test("fluxo revisado: categoria, prints privados, impacto, responsável e feedback",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={};
 // tecnico2 é prestador de fora de T.I.: quem é de T.I. é gestão e poderia resolver o chamado de outro.
 for(const [login,setor] of [["usuario","financeiro"],["tecnico","ti"],["tecnico2","sucesso"],["outro","cadastro"]]){
  const id=await s.criarConta(login,"Marketing",{pessoa:login});
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel:"colaborador"},{retorno:null});
  if(login==="tecnico"||login==="tecnico2")await s.banco.inserir("core_ti_acesso",{usuario_id:id,setor:"infraestrutura"},{retorno:null});
  n[login]=s.navegador();await n[login].entrar(login);await n[login].get("/chamados/");
 }
 const dados={tipo:"incidente",categoria:"internet",impacto_informado:"alto",titulo:"Internet indisponível",descricao:"A conexão está indisponível para toda a empresa."};
 const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jS6sAAAAASUVORK5CYII=","base64");
 const r=await n.usuario.postArquivo("/chamados/novo/",dados,{buffer:png,nome:"print.png"});assert.equal(r.status,302);
 const path=r.local,id=Number(path.match(/\d+/)[0]),a=path+"atualizar/";
 const c=await s.banco.um("SELECT * FROM core_ti_chamado WHERE id=?",[id]);
 assert.equal(c.prioridade,"P1");assert.equal(c.setor,"infraestrutura");assert.equal(c.impacto_informado,"alto");
 const ev=await s.banco.um("SELECT id FROM core_ti_evidencia WHERE chamado_id=?",[id]);
 assert.ok(ev);assert.equal((await n.outro.get(path+"evidencia/"+ev.id+"/")).status,404);
 assert.equal((await n.usuario.get(path+"evidencia/"+ev.id+"/")).status,200);
 assert.match((await n.tecnico.get(path)).texto,/Assumir chamado/);
 assert.equal((await n.tecnico.post(a,{acao:"assumir"})).status,302);
 assert.equal((await n.tecnico2.post(a,{acao:"assumir"})).status,409);
 assert.equal((await n.tecnico2.post(a,{acao:"status",status:"resolvido",solucao:"Tentativa de resolver sem responsabilidade."})).status,403);
 assert.equal((await n.tecnico.post(a,{acao:"status",status:"resolvido",solucao:""})).status,400);
 assert.equal((await n.tecnico.post(a,{acao:"status",status:"resolvido",solucao:"Conexão restabelecida após diagnóstico."})).status,302);
 assert.match((await n.usuario.get(path)).texto,/Conexão restabelecida/);
 assert.equal((await n.usuario.post(a,{acao:"reabrir",feedback:"Ainda não funciona na minha estação."})).status,302);
 assert.equal((await n.tecnico.post(a,{acao:"status",status:"resolvido",solucao:"Configuração da estação corrigida."})).status,302);
 assert.equal((await n.usuario.post(a,{acao:"confirmar",feedback:"Funcionou corretamente."})).status,302);
 assert.equal((await s.banco.um("SELECT status FROM core_ti_chamado WHERE id=?",[id])).status,"fechado");
 assert.match((await n.usuario.get(path)).texto,/Funcionou corretamente/);
 assert.match((await n.usuario.get(path)).texto,/data-ti-avaliacao method/);
 assert.doesNotMatch((await n.tecnico.get(path)).texto,/data-ti-avaliacao method/);
 assert.equal((await n.tecnico.post(a,{acao:"avaliar",avaliacao:"5"})).status,403);
 assert.equal((await n.outro.post(a,{acao:"avaliar",avaliacao:"5"})).status,404);
 assert.equal((await n.usuario.post(a,{acao:"avaliar",avaliacao:"6"})).status,400);
 assert.equal((await n.usuario.post(a,{acao:"avaliar",avaliacao:"4"})).status,302);
 assert.equal((await n.usuario.post(a,{acao:"avaliar",avaliacao:"1"})).status,409);
 const q=await s.banco.um("SELECT avaliacao,avaliado_em,reaberturas FROM core_ti_chamado WHERE id=?",[id]);
 assert.equal(Number(q.avaliacao),4);assert.ok(q.avaliado_em);assert.equal(Number(q.reaberturas),1);
 assert.match((await n.usuario.get(path)).texto,/4 de 5/);
});

// Desde 18/12/2026 todo o pessoal de T.I. opera a fila da empresa toda; fora de T.I., segue a concessão explícita.
test("fila exige concessão explícita fora de T.I.; gestor e administrador comum não liberam operação",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const n={},ids={};
 for(const [login,grupo,setor,papel,superusuario] of [["sup","Administracao","ti","desenvolvimento",true],["ti-leitor","Marketing","ti","colaborador",false],["ti-gestor","Marketing","ti","gestor",false],["admin-leitor","Administracao","financeiro","gestor",false],["diretor-leitor","Diretoria",null,"diretoria",false],["sol","Marketing","financeiro","colaborador",false]]){
  const id=ids[login]=await s.criarConta(login,grupo,{pessoa:login,superusuario});
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  n[login]=s.navegador();await n[login].entrar(login);await n[login].get("/chamados/");
 }
 const dados={tipo:"incidente",categoria:"internet",impacto_informado:"medio",titulo:"Conexão exclusiva do teste",descricao:"Falha de conectividade na área financeira."};
 const r=await n.sol.post("/chamados/novo/",dados);assert.equal(r.status,302);
 const path=r.local;
 for(const nome of ["ti-leitor","ti-gestor"]){
  const b=n[nome];
  assert.match((await b.get("/chamados/")).texto,/data-operacao-chamados/,nome+": quem é de T.I. vê a operação");
  assert.match((await b.get("/chamados/fila/?aba=pendentes")).texto,/Conexão exclusiva do teste/,nome+": a fila da empresa toda, sem concessão");
  assert.equal((await b.get(path)).status,200,nome);
 }
 for(const nome of ["admin-leitor","diretor-leitor"]){
  const b=n[nome];
  assert.doesNotMatch((await b.get("/chamados/")).texto,/data-operacao-chamados/);
  for(const aba of ["pendentes","andamento","problemas","indicadores","permissoes"])assert.equal((await b.get("/chamados/?aba="+aba)).status,403);
  assert.equal((await b.get(path)).status,404);
  assert.equal((await b.post(path+"atualizar/",{acao:"assumir"})).status,404);
  // O campo de pesquisa ecoa q; teste o link e o título do resultado, não o input.
  const busca=await b.get("/busca/?q="+encodeURIComponent(dados.titulo));
  assert.equal(busca.status,200);
  assert.ok(!busca.texto.includes('href="'+path+'"'));
  assert.ok(!busca.texto.includes("<b>"+dados.titulo+"</b>"));
  assert.equal((await b.post("/chamados/permissoes/",{usuario_id:String(ids[nome]),setor:"gestao_ti",acao:"conceder"})).status,403);
 }
 assert.doesNotMatch((await n.sol.get(path)).texto,/Assumir chamado|Operação do atendimento|Salvar classificação|Nota interna/);
 assert.equal((await n.sol.post(path+"atualizar/",{acao:"assumir"})).status,403);
 const grant={usuario_id:String(ids["admin-leitor"]),setor:"infraestrutura"};
 assert.equal((await n.sup.post("/chamados/permissoes/",{...grant,acao:"conceder"})).status,302);
 assert.match((await n["admin-leitor"].get("/chamados/?aba=pendentes")).texto,/Conexão exclusiva do teste/);
 const pesquisa="/busca/?q="+encodeURIComponent(dados.titulo);
 const autorizado=await n["admin-leitor"].get(pesquisa);
 assert.equal(autorizado.status,200);
 assert.ok(autorizado.texto.includes('href="'+path+'"'));
 assert.ok(autorizado.texto.includes("<b>"+dados.titulo+"</b>"));
 assert.equal((await n["admin-leitor"].post(path+"atualizar/",{acao:"assumir"})).status,302);
 assert.equal((await n.sup.post("/chamados/permissoes/",{...grant,acao:"revogar"})).status,302);
 assert.equal((await n["admin-leitor"].get(path)).status,404);
 const semAcesso=await n["admin-leitor"].get(pesquisa);
 assert.equal(semAcesso.status,200);
 assert.ok(!semAcesso.texto.includes('href="'+path+'"'));
 assert.ok(!semAcesso.texto.includes("<b>"+dados.titulo+"</b>"));
 const c=await s.banco.um("SELECT status,responsavel_id FROM core_ti_chamado WHERE id=?",[Number(path.match(/\d+/)[0])]);
 assert.equal(c.status,"triagem");assert.equal(c.responsavel_id,null);
 assert.match((await n.sup.get("/chamados/?aba=pendentes")).texto,/Conexão exclusiva do teste/);
});


test("reabertura após revogação do responsável resolvido devolve o chamado à triagem",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const supId=await s.criarConta("sup-reabertura","Administracao",{superusuario:true});
 const tecnicoId=await s.criarConta("tec-reabertura","Marketing",{pessoa:"Técnico"});
 await s.criarConta("sol-reabertura","Marketing",{pessoa:"Solicitante"});
 assert.ok(supId);
 const sup=s.navegador(),tec=s.navegador(),sol=s.navegador();
 for(const [b,n] of [[sup,"sup-reabertura"],[tec,"tec-reabertura"],[sol,"sol-reabertura"]]){await b.entrar(n);await b.get("/chamados/");}
 const grant={usuario_id:String(tecnicoId),setor:"infraestrutura"};
 assert.equal((await sup.post("/chamados/permissoes/",{...grant,acao:"conceder"})).status,302);
 const r=await sol.post("/chamados/novo/",{tipo:"incidente",categoria:"internet",impacto_informado:"medio",titulo:"Conexão instável",descricao:"Conectividade intermitente no setor de origem."});
 assert.equal(r.status,302);
 const id=Number(r.local.match(/\d+/)[0]),a=r.local+"atualizar/";
 assert.equal((await tec.post(a,{acao:"assumir"})).status,302);
 assert.equal((await tec.post(a,{acao:"status",status:"resolvido",solucao:"Conectividade restaurada após diagnóstico."})).status,302);
 assert.equal((await sup.post("/chamados/permissoes/",{...grant,acao:"revogar"})).status,302);
 let c=await s.banco.um("SELECT status,responsavel_id,resolvido_em FROM core_ti_chamado WHERE id=?",[id]);
 assert.equal(c.status,"resolvido");assert.equal(c.responsavel_id,null);assert.ok(c.resolvido_em);
 assert.equal((await sol.post(a,{acao:"reabrir",feedback:"A conexão voltou a apresentar instabilidade."})).status,302);
 c=await s.banco.um("SELECT status,responsavel_id,resolvido_em FROM core_ti_chamado WHERE id=?",[id]);
 assert.equal(c.status,"triagem");assert.equal(c.responsavel_id,null);assert.equal(c.resolvido_em,null);
 assert.match((await sup.get("/chamados/?aba=pendentes")).texto,/Conexão instável/);

 // Novo ciclo: a revogação e a reabertura são disparadas sem aguardar uma à outra.
 // Qualquer ordem deve devolver o chamado à triagem, sem responsável.
 assert.equal((await sup.post("/chamados/permissoes/",{...grant,acao:"conceder"})).status,302);
 assert.equal((await tec.post(a,{acao:"assumir"})).status,302);
 assert.equal((await tec.post(a,{acao:"status",status:"resolvido",solucao:"Nova tentativa de correção da conectividade."})).status,302);
 const [revogacao,reabertura]=await Promise.all([
  sup.post("/chamados/permissoes/",{...grant,acao:"revogar"}),
  sol.post(a,{acao:"reabrir",feedback:"A falha permanece após nova tentativa."})
 ]);
 assert.equal(revogacao.status,302);assert.equal(reabertura.status,302);
 c=await s.banco.um("SELECT status,responsavel_id,resolvido_em FROM core_ti_chamado WHERE id=?",[id]);
 assert.equal(c.status,"triagem");assert.equal(c.responsavel_id,null);assert.equal(c.resolvido_em,null);
 assert.equal((await tec.get(r.local)).status,404);
});


test("indicadores separam fechados, resolvidos e cancelados da mesma fila",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await s.criarConta("sup-indicadores","Administracao",{superusuario:true});
 await s.criarConta("sol-indicadores","Marketing");
 const sup=s.navegador(),sol=s.navegador();
 await sup.entrar("sup-indicadores");await sup.get("/chamados/");
 await sol.entrar("sol-indicadores");await sol.get("/chamados/");
 for(const destino of ["fechado","resolvido","cancelado"]){
  const r=await sol.post("/chamados/novo/",{tipo:"solicitacao",categoria:"internet",impacto_informado:"baixo",titulo:"Indicador "+destino,descricao:"Solicitação de teste dos indicadores da fila."});
  assert.equal(r.status,302);
  const a=r.local+"atualizar/";
  assert.equal((await sup.post(a,{acao:"assumir"})).status,302);
  assert.equal((await sup.post(a,{acao:"status",status:destino==="cancelado"?"cancelado":"resolvido",solucao:"Registro de teste da solução ou do cancelamento."})).status,302);
  if(destino==="fechado")assert.equal((await sol.post(a,{acao:"confirmar"})).status,302);
 }
 const painel=await sup.get("/chamados/?aba=indicadores");
 assert.equal(painel.status,200);
 const trecho=painel.texto.match(/<h2>Infraestrutura<\/h2>[\s\S]*?<\/section>/)?.[0]||"";
 assert.match(trecho,/<dt>Fechados<\/dt>\s*<dd>1<\/dd>/);
 assert.match(trecho,/<dt>Aguardando fechamento<\/dt>\s*<dd>1<\/dd>/);
 assert.match(trecho,/<dt>Cancelados<\/dt>\s*<dd>1<\/dd>/);
});

test("solicitante e fila são áreas independentes, inclusive para quem tem dupla função",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const tecId=await s.criarConta("tec-separado","Marketing",{pessoa:"Técnico separado"});
 await s.criarConta("sol-separado","Marketing",{pessoa:"Solicitante separado"});
 await s.banco.inserir("core_ti_acesso",{usuario_id:tecId,setor:"infraestrutura"},{retorno:null});
 const tec=s.navegador(),sol=s.navegador();
 for(const [b,n] of [[tec,"tec-separado"],[sol,"sol-separado"]]){await b.entrar(n);await b.get("/chamados/");}
 const criar=(b,titulo,categoria="internet")=>b.post("/chamados/novo/",{tipo:"incidente",categoria,impacto_informado:"medio",titulo,descricao:"Registro sintético para teste de separação."});
 const a=await criar(tec,"Meu incidente pessoal");assert.equal(a.status,302);
 const b=await criar(sol,"Incidente de outro colaborador");assert.equal(b.status,302);
 const c=await criar(tec,"Meu chamado fora da fila","software");assert.equal(c.status,302);
 const pessoal=await tec.get("/chamados/?aba=meus");
 assert.match(pessoal.texto,/data-chamados-area="meus"/);
 assert.match(pessoal.texto,/Meu incidente pessoal/);assert.match(pessoal.texto,/Meu chamado fora da fila/);
 assert.doesNotMatch(pessoal.texto,/Incidente de outro colaborador|aria-label="Operação autorizada de chamados"/);
 const fila=await tec.get("/chamados/fila/");
 assert.match(fila.texto,/data-chamados-area="fila"/);
 assert.match(fila.texto,/Incidente de outro colaborador|Meu incidente pessoal/);
 assert.doesNotMatch(fila.texto,/Meu chamado fora da fila|aria-label="Acompanhamento de chamados"/);
 assert.equal((await sol.get("/chamados/fila/")).status,403);
 const id=Number(a.local.match(/\d+/)[0]),operacional="/chamados/fila/"+id+"/";
 assert.equal((await sol.get(operacional)).status,404);
 assert.equal((await tec.get(a.local)).status,200);
 assert.doesNotMatch((await tec.get(a.local)).texto,/Assumir chamado|Salvar classificação|Nota interna/);
 assert.match((await tec.get(operacional)).texto,/Assumir chamado/);
 assert.equal((await tec.post(a.local+"mensagem/?contexto=meus",{mensagem:"Não deve ser nota interna",interno:"1"})).status,403);
 assert.equal((await tec.post(a.local+"atualizar/?contexto=meus",{acao:"assumir"})).status,403);
 assert.equal((await tec.post(a.local+"mensagem/?contexto=fila",{mensagem:"Nota reservada do teste",interno:"1"})).status,302);
 assert.doesNotMatch((await tec.get(a.local)).texto,/Nota reservada do teste/);
 assert.match((await tec.get(operacional)).texto,/Nota reservada do teste/);
 const outroId=Number(b.local.match(/\d+/)[0]);
 await s.banco.executar("UPDATE core_ti_chamado SET status='resolvido' WHERE id IN (?,?)",[id,outroId]);
 assert.doesNotMatch((await tec.get("/chamados/?aba=historico")).texto,/Incidente de outro colaborador/);
 assert.match((await tec.get("/chamados/fila/?aba=historico")).texto,/Incidente de outro colaborador/);
 assert.doesNotMatch((await tec.get("/chamados/?aba=resolvidos")).texto,/Incidente de outro colaborador/);
 assert.match((await tec.get("/chamados/fila/?aba=resolvidos")).texto,/Incidente de outro colaborador/);
});

test("09.15: chamado e artigo exigem acesso independente; vínculo não copia conteúdo",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const adminId=await s.criarConta("integra-ti","Administracao",{superusuario:true});
 const userId=await s.criarConta("integra-user","Marketing",{pessoa:"Solicitante"});
 const foraId=await s.criarConta("integra-fora","Marketing",{pessoa:"Fora"});
 for(const [id,setor,papel] of [[adminId,"ti","gestor"],[userId,"cadastro","colaborador"],[foraId,"financeiro","gestor"]])await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
 const [admin,user,fora]=await Promise.all(["integra-ti","integra-user","integra-fora"].map(async login=>{const n=s.navegador();await n.entrar(login);await n.get("/chamados/");return n;}));
 const artigo=await admin.post("/conhecimento/novo/",{categoria:"procedimento",titulo:"Procedimento reservado TI",conteudo:"Conteúdo exclusivo do setor de TI.",confirmar:"1"});assert.equal(artigo.status,303);
 const idArtigo=artigo.local.split("/").filter(Boolean).at(-1);
 const outro=await fora.post("/conhecimento/novo/",{categoria:"procedimento",titulo:"Procedimento financeiro reservado",conteudo:"Conteúdo exclusivo do setor financeiro.",confirmar:"1"});assert.equal(outro.status,303);
 const chamado=await user.post("/chamados/novo/",{tipo:"incidente",setor:"desenvolvimento",titulo:"Chamado de integração",descricao:"Descrição privada que não deve ser copiada."});assert.equal(chamado.status,302);
 const path=chamado.local,id=Number(path.match(/\d+/)[0]);
 await s.banco.executar("UPDATE core_ti_chamado SET status='resolvido',responsavel_id=? WHERE id=?",[adminId,id]);
 assert.equal((await user.post(path+"conhecimento/",{artigo_id:idArtigo})).status,403);
 assert.equal((await admin.post(path+"conhecimento/",{artigo_id:outro.local.split("/").filter(Boolean).at(-1)})).status,404);
 assert.equal((await admin.post(path+"conhecimento/",{artigo_id:idArtigo})).status,303);
 assert.match((await admin.get("/chamados/fila/"+id+"/")).texto,/Procedimento relacionado: Procedimento reservado TI/);
 assert.doesNotMatch((await user.get(path)).texto,/Procedimento reservado TI/);
 assert.equal((await fora.get(path)).status,404);
 await admin.post(artigo.local+"editar/",{acao:"arquivar",versao:"1",confirmar:"1"});
 assert.doesNotMatch((await admin.get("/chamados/fila/"+id+"/")).texto,/Procedimento reservado TI/);
});
