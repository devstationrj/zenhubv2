import test from "node:test";
import assert from "node:assert/strict";
import { subir } from "./apoio-web.js";
import { temposChamados, qualidadeChamados, painelChamados, alertasChamados } from "../backend/dominio/insights-chamados.js";

test("Insights agrega chamados sem duplicar problemas e respeita o escopo de leitura",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const ids={},b={};
 for(const [login,setor,papel] of [["fin","financeiro","colaborador"],["cad","cadastro","colaborador"],["gestor","financeiro","gestor"],["diretor",null,"diretoria"],["prestador","sucesso","colaborador"],["dev","ti","desenvolvimento"]]){
  const nome="insights-ti-"+login;
  ids[login]=await s.criarConta(nome,"Marketing",{pessoa:nome});
  await s.banco.inserir("core_corp_perfil",{usuario_id:ids[login],setor,papel},{retorno:null});
  b[login]=s.navegador();await b[login].entrar(nome);
 }
 await s.banco.inserir("core_ti_acesso",{usuario_id:ids.prestador,setor:"infraestrutura"},{retorno:null});
 const registros=[["fin","incidente","infraestrutura","triagem","2026-12-01"],["fin","solicitacao","suporte","resolvido","2026-12-02"],["cad","incidente","infraestrutura","fechado","2026-12-03"],["cad","solicitacao","suporte","cancelado","2026-12-04"],["cad","problema","infraestrutura","triagem","2026-12-04"],["cad","incidente","infraestrutura","triagem","2026-11-30"]];
 for(const [i,[quem,tipo,setor,status,dia]] of registros.entries()){
  const stamp=dia+"T12:00:00.000Z";
  await s.banco.inserir("core_ti_chamado",{solicitante_id:ids[quem],tipo,setor,status,titulo:"Título privado da fixture "+i,descricao:"Descrição privada da fixture "+i,categoria:"internet",prioridade:"P2",criado_em:stamp,atualizado_em:stamp,prazo_resposta:stamp});
 }
 const periodo="/insights/?inicio=2026-12-01&fim=2026-12-31";
 const conferir=async(quem,esperado,path=periodo)=>{
  const r=await b[quem].get(path);assert.equal(r.status,200);
  assert.match(r.texto,/data-insights-chamados/);
  for(const [k,n] of Object.entries(esperado))assert.ok(r.texto.includes('data-ti-kpi="'+k+'">'+n+'</strong>'),quem+" "+k+" deveria ser "+n);
  assert.doesNotMatch(r.texto,/Título privado da fixture|Descrição privada da fixture/);
 };
 await conferir("fin",{total:2,ativos:1,resolvidos:1,fechados:0,cancelados:0});
 await conferir("gestor",{total:2,ativos:1,resolvidos:1});
 await conferir("cad",{total:2,fechados:1,cancelados:1});
 await conferir("diretor",{total:4,ativos:1,resolvidos:1,fechados:1,cancelados:1});
 await conferir("diretor",{total:2},periodo+"&setor=cadastro");
 await conferir("prestador",{total:2,ativos:1,fechados:1,cancelados:0});
 // Quem é de T.I. vê a fila da empresa toda (18/12/2026); o prestador de fora, só a fila concedida.
 await conferir("dev",{total:4,ativos:1,resolvidos:1,fechados:1,cancelados:1});
 for(const [quem,total] of [["fin",2],["gestor",2],["diretor",4],["prestador",2],["dev",4]]){
  const r=await b[quem].get(periodo+"&exportar=csv");assert.equal(r.status,200);assert.ok(r.texto.includes('"Chamados";"Chamados registrados";'+total+';'));assert.doesNotMatch(r.texto,/Título privado da fixture|Descrição privada da fixture/);
 }
 assert.equal((await b.gestor.get(periodo+"&setor=cadastro&exportar=csv")).status,404);
 assert.equal((await b.diretor.get(periodo+"&exportar=pdf")).status,400);
 assert.equal((await b.diretor.get("/insights/?inicio=2026-12-01extra&exportar=csv")).status,400);
 assert.equal((await b.diretor.get("/insights/?setor=financeiro&setor=cadastro&exportar=csv")).status,400);
 assert.equal((await b.diretor.get(periodo+"&modo=tv&exportar=xlsx")).status,400);
 const xlsx=await b.diretor.get(periodo+"&exportar=xlsx");assert.equal(xlsx.status,200);assert.ok(xlsx.texto.startsWith("PK"));assert.doesNotMatch(xlsx.texto,/Título privado da fixture/);
 assert.match((await b.diretor.get(periodo)).texto,/data-insights-export="xlsx"/);
 assert.match((await b.diretor.get(periodo)).texto,/data-insights-alertas/);
 assert.doesNotMatch((await b.cad.get(periodo)).texto,/data-alerta="resposta-vencida"/);
 assert.match((await b.dev.get(periodo)).texto,/data-alerta="resposta-vencida"/,"T.I. vê os alertas da fila da empresa toda");
 for(const [quem,modo] of [["fin","individual"],["gestor","setorial"],["diretor","executivo"],["prestador","prestador"],["dev","gestao-ti"]]){
  const r=await b[quem].get(periodo);assert.match(r.texto,new RegExp('data-insights-perfil="'+modo+'"'));assert.match(r.texto,/Volume mensal/);
  if(quem==="diretor"||quem==="dev")assert.match(r.texto,/Setores solicitantes/);else assert.doesNotMatch(r.texto,/Setores solicitantes/);
 }
 const tv=periodo+"&modo=tv";
 for(const quem of ["diretor","gestor","prestador"]){
  const r=await b[quem].get(tv);assert.equal(r.status,200);assert.match(r.texto,/data-tv-payload/);assert.match(r.texto,/data-tv-slide="sla"/);assert.match(r.texto,/data-tv-slide="alertas"/);assert.doesNotMatch(r.texto,/Título privado da fixture|Descrição privada da fixture|meta name="usuario-id"|chat-rapido/);
 }
 assert.equal((await b.fin.get(tv)).status,403);
 assert.equal((await b.gestor.get(tv+"&setor=cadastro")).status,404);
 assert.match((await b.diretor.get(periodo)).texto,/data-insights-tv-link/);
 assert.doesNotMatch((await b.fin.get(periodo)).texto,/data-insights-tv-link/);
 assert.equal((await b.gestor.get(periodo+"&setor=cadastro")).status,404);
 assert.equal((await b.diretor.get("/chamados/?aba=pendentes")).status,403);
 assert.equal((await b.prestador.get("/chamados/?aba=pendentes")).status,200);
 await s.banco.executar("DELETE FROM core_ti_acesso WHERE usuario_id=?",[ids.prestador]);
 await conferir("prestador",{total:0});
 assert.equal((await b.prestador.get(tv)).status,403);
});

test("tempos e SLA usam amostras válidas, prazo inclusivo, atraso ativo e horas corridas",()=>{
 const dt=h=>new Date(Date.UTC(2026,11,1,h)).toISOString();
 const base={tipo:"incidente",criado_em:dt(0),prazo_resposta:dt(4),prazo_solucao:dt(8)};
 const r=temposChamados([
  {...base,status:"fechado",primeira_resposta_em:dt(4),resolvido_em:dt(8)},
  {...base,status:"resolvido",primeira_resposta_em:dt(6),resolvido_em:dt(12)},
  {...base,status:"triagem",total:2},
  {...base,status:"aguardando_usuario",primeira_resposta_em:dt(2)},
  {...base,status:"em_atendimento",primeira_resposta_em:dt(1),resolvido_em:dt(3)},
  {...base,status:"cancelado",primeira_resposta_em:dt(1),resolvido_em:dt(1)},
  {...base,status:"fechado",criado_em:"invalido",resolvido_em:dt(1)},
  {...base,status:"fechado",prazo_resposta:null,prazo_solucao:null,primeira_resposta_em:dt(2),resolvido_em:dt(5)},
  {...base,tipo:"problema",status:"triagem"}
 ],Date.parse(dt(24)));
 assert.deepEqual(r.resposta,{media:3,amostra:5,avaliados:4,noPrazo:3,percentual:75,vencidos:2});
 assert.deepEqual(r.solucao,{media:8.3,amostra:3,avaliados:2,noPrazo:1,percentual:50,vencidos:4});
 assert.equal(r.aguardando,1);
 const vazio=temposChamados([],Date.parse(dt(24)));
 assert.equal(vazio.resposta.media,null);assert.equal(vazio.solucao.percentual,null);
 const aindaNoPrazo=temposChamados([{...base,status:"triagem"}],Date.parse(dt(4)));
 assert.equal(aindaNoPrazo.resposta.vencidos,0);
});

test("qualidade: CSAT, adesão, reabertura e vínculos sem notas inventadas",()=>{
 const rows=[
 {tipo:"incidente",status:"fechado",avaliacao:5,reaberturas:1,problema_vinculado:1},
 {tipo:"solicitacao",status:"fechado",avaliacao:2,reaberturas:0},
 {tipo:"incidente",status:"fechado",avaliacao:null,reaberturas:0},
 {tipo:"incidente",status:"em_atendimento",reaberturas:2,problema_vinculado:1},
 {tipo:"incidente",status:"cancelado",reaberturas:4},
 {tipo:"problema",status:"fechado",avaliacao:5,reaberturas:1}
 ];
 assert.deepEqual(qualidadeChamados(rows),{fechados:3,avaliados:2,satisfeitos:1,csat:50,notaMedia:3.5,adesao:67,reabertos:2,reaberturas:3,baseReabertura:4,taxaReabertura:50,vinculados:2,incidentes:4});
 assert.equal(qualidadeChamados([]).csat,null);
});

test("painel usa o mesmo escopo, agrega meses e não divulga identificadores",()=>{
 const rows=[{tipo:"incidente",status:"fechado",origem:"financeiro",setor:"suporte",criado_em:"2026-11-01T00:00:00Z",avaliacao:5,total:2},{tipo:"solicitacao",status:"triagem",origem:"",setor:"infraestrutura",criado_em:"2026-12-01T00:00:00Z",total:1}];
 const p=painelChamados(rows,{executivo:true});assert.equal(p.modo,"executivo");assert.deepEqual(p.serie,[{mes:"2026-11",total:2},{mes:"2026-12",total:1}]);assert.equal(p.notas[0].total,2);assert.equal(p.setores[0].total,2);assert.equal(p.setores[1].nome,"Sem setor identificado");assert.equal(p.filas.length,2);
 assert.equal(painelChamados(rows).setores.length,0);assert.equal(painelChamados(rows).filas.length,0);assert.equal(painelChamados(rows,{prestador:true}).filas.length,2);assert.equal(painelChamados([]).maxMes,1);
});

test("conta TV dedicada tem setor fixo, bloqueia rotas e não recupera privilégios após revogação",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const adminId=await s.criarConta("tv-admin","Administracao",{superusuario:true});
 const tvId=await s.criarConta("tv-fin","Diretoria");
 const fin=await s.criarConta("tv-origem-fin","Marketing");
 const cad=await s.criarConta("tv-origem-cad","Marketing");
 for(const [usuario_id,setor] of [[fin,"financeiro"],[cad,"cadastro"]])await s.banco.inserir("core_corp_perfil",{usuario_id,setor,papel:"colaborador"},{retorno:null});
 const stamp="2026-12-01T12:00:00.000Z";
 for(const [id,n] of [[fin,1],[cad,2]])for(let j=0;j<n;j++)await s.banco.inserir("core_ti_chamado",{solicitante_id:id,tipo:"incidente",setor:"suporte",titulo:"Privado TV "+id,descricao:"Descrição privada para a fixture.",status:"triagem",criado_em:stamp,atualizado_em:stamp,prazo_resposta:stamp});
 const admin=s.navegador(),tv=s.navegador();await admin.entrar("tv-admin");
 await admin.get("/administracao/perfis-setoriais/");
 const rota="/administracao/perfis-setoriais/tv/";
 assert.equal((await admin.post(rota,{usuario_id:String(adminId),setor:"financeiro",acao:"ativar"})).status,400);
 assert.equal((await admin.post(rota,{usuario_id:String(tvId),setor:"financeiro",acao:"ativar"})).status,303);
 await tv.entrar("tv-fin");
 const r=await tv.get("/insights/?modo=tv");assert.equal(r.status,200);assert.match(r.texto,/data-tv-payload/);assert.match(r.texto,/Financeiro/);assert.match(r.texto,/Registrados<\/span><strong>1<\/strong>/);assert.doesNotMatch(r.texto,/Privado TV|Descrição privada|Cadastro/);
 assert.equal((await tv.get("/insights/?modo=tv&setor=cadastro")).status,404);
 assert.equal((await tv.get("/insights/")).status,303);
 assert.equal((await tv.get("/insights/?modo=tv&exportar=xlsx")).status,403);
 assert.equal((await tv.get("/insights/?modo=tv&exportar=csv")).status,403);
 for(const p of ["/chamados/","/trabalho/","/chat/","/administracao/","/eventos/?assuntos=online","/busca/?q=teste","/contas/perfil/","/sessao/status/"])assert.equal((await tv.get(p)).status,403,p);
 assert.equal((await tv.post("/chamados/novo/",{tipo:"incidente"})).status,403);
 assert.equal((await admin.post(rota,{usuario_id:String(tvId),acao:"revogar"})).status,303);
 const outro=s.navegador();await outro.entrar("tv-fin");
 assert.equal((await outro.get("/insights/?modo=tv")).status,403);
 assert.equal((await outro.get("/chamados/")).status,403);
});

test("alertas operacionais distinguem vencidos, próximos e concentração sem duplicar fila",()=>{
 const agora=Date.parse("2026-12-10T12:00:00Z"),dt=h=>new Date(agora+h*3600000).toISOString();
 const base={tipo:"incidente",categoria:"internet",setor:"infraestrutura",status:"triagem",prioridade:"P1",criado_em:dt(-24),prazo_resposta:dt(-1),prazo_solucao:dt(-2)};
 const r=alertasChamados([{...base,total:3},{...base,total:2,prioridade:"P3",prazo_resposta:dt(1),prazo_solucao:dt(4)},{...base,status:"cancelado",total:20},{...base,tipo:"problema",total:20},{...base,status:"resolvido",criado_em:dt(-72),resolvido_em:dt(-48),total:1},{...base,status:"fechado",criado_em:dt(-200),total:10}],agora);
 const m=Object.fromEntries(r.sinais.map(x=>[x.id,x.total]));
 assert.deepEqual(m,{p1:3,"resposta-vencida":3,"solucao-vencida":3,"resposta-proxima":2,"solucao-proxima":2,triagem:5,fechamento:1});
 assert.deepEqual(r.gargalos,[{nome:"Infraestrutura",ativos:5,vencidos:3}]);
 assert.deepEqual(r.concentracoes,[{nome:"Internet e rede",total:6}]);
 assert.deepEqual(alertasChamados([],agora),{sinais:[],gargalos:[],concentracoes:[]});
});
