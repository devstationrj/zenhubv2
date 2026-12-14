// O sino acompanha a agenda compartilhada; o chat aparece so como contagem.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { liberarAba } from "../backend/dominio/configuracao.js";
import * as equipes from "../backend/dominio/equipes.js";
import * as repo from "../backend/dominio/repositorio.js";
import * as notificacoes from "../backend/dominio/notificacoes.js";
import { hojeNoFuso, somarDias } from "../backend/dominio/tempo.js";
import { abrirEventos, subir } from "./apoio-web.js";

let app, ana, bia, caio, contas, design, hoje, direta;
const fundo = { cabecalhos: { "X-Requested-With": "fetch" } };
const de = (conta) => app.banco.consultar("SELECT * FROM core_notificacao WHERE usuario_id = ? ORDER BY id", [conta]);
const ITEM = { titulo: "", data: "", hora: "09:00", tipo: "reuniao", canal: "", visibilidade: "equipe", equipe: "", observacoes: "" };
async function criar(dados = {}) {
  await ana.get("/agenda/nova/");
  assert.equal((await ana.post("/agenda/nova/", { ...ITEM, data: hoje, equipe: design.id, ...dados })).status, 302);
  return app.banco.um("SELECT * FROM core_itemagenda WHERE titulo = ?", [dados.titulo]);
}
async function editar(item, dados = {}) {
  await ana.get(`/agenda/${item.id}/editar/`);
  return ana.post(`/agenda/${item.id}/editar/`, { ...ITEM, titulo: item.titulo, data: item.data, equipe: design.id, versao: item.atualizado_em, ...dados });
}
before(async () => {
  app = await subir(); hoje = hojeNoFuso(app.config.fuso);
  // O Mural e de todos; publicar nele pede o Corporativo (perfis).
  for (const aba of ["chat", "perfis"]) await liberarAba(app.banco, aba, true);
  contas = {};
  for (const [login, pessoa] of [["ana", "Ana Lima"], ["bia", "Bia Costa"], ["caio", "Caio Reis"]]) contas[login] = await app.criarConta(login, "Marketing", { pessoa });
  const pessoa = async (login) => (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [contas[login]])).id;
  design = await equipes.salvarEquipe(app.banco, { nome: "Design", cor: "rosa", descricao: "", lider: await pessoa("ana"), membros: [await pessoa("bia")] });
  [ana, bia, caio] = await Promise.all(["ana", "bia", "caio"].map(async (u) => { const n = app.navegador(); await n.entrar(u); return n; }));
});
after(() => app.encerrar());

test("mensagens e mencoes ficam no chat; o sino mostra um unico resumo sem conteudo", async () => {
  await ana.get("/chat/1/");
  await ana.post("/chat/1/enviar/", { texto: "Mensagem geral reservada" }, fundo);
  const r = await ana.post(`/chat/com/${contas.caio}/`);
  direta = Number(/\/chat\/(\d+)\//.exec(r.local)[1]);
  for (const texto of ["Texto privado da conversa", "Ei @Caio Reis, confira o arquivo"]) assert.equal((await ana.post(`/chat/${direta}/enviar/`, { texto }, fundo)).status, 204);
  assert.equal((await de(contas.caio)).length, 0);
  const sino = (await caio.get("/notificacoes/?parcial=sino")).texto;
  assert.match(sino, /data-resumo-chat="3"/);
  assert.match(sino, /3 mensagens não lidas no chat/);
  assert.equal((sino.match(/tipo-chat/g) ?? []).length, 1);
  assert.doesNotMatch(sino, /Texto privado|Ei @Caio|Mensagem geral/);
  assert.match((await caio.get(`/chat/${direta}/`)).texto, /<mark class="mencao">@Caio Reis<\/mark>/);
  assert.match((await caio.get("/notificacoes/?parcial=sino")).texto, /data-resumo-chat="1"/);
  await caio.get("/chat/1/");
  assert.doesNotMatch((await caio.get("/notificacoes/?parcial=sino")).texto, /data-resumo-chat/);
});

test("o resumo conta apenas conversas acessiveis, inclusive as equipes", async () => {
  await bia.get("/chat/");
  const conversa = await app.banco.um("SELECT id FROM core_conversa WHERE equipe_id = ?", [design.id]);
  await bia.get(`/chat/${conversa.id}/`);
  assert.equal((await bia.post(`/chat/${conversa.id}/enviar/`, { texto: "@Caio Reis nao participa desta equipe" }, fundo)).status, 204);
  assert.match((await ana.get("/notificacoes/?parcial=sino")).texto, /data-resumo-chat="1"/);
  assert.doesNotMatch((await caio.get("/notificacoes/?parcial=sino")).texto, /data-resumo-chat/);
  assert.equal((await de(contas.caio)).length, 0);
  assert.equal((await caio.get(`/chat/${conversa.id}/`)).status, 404);
});

test("trabalhos, aprovacao e mural continuam funcionando sem alimentar o sino", async () => {
  const pessoa = (await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id = ?", [contas.caio])).id;
  const projeto = await repo.inserir(app.banco, "projeto", { nome: "Campanha", status: "andamento", equipe: await app.equipeDeTeste("Marketing", ["ana", "bia", "caio"]) });
  const etapas = await app.banco.consultar("SELECT id FROM core_etapa WHERE projeto_id = ? ORDER BY posicao", [projeto]);
  await app.banco.executar("UPDATE core_etapa SET equipe_id = ? WHERE id = ?", [design.id, etapas[3].id]);
  await ana.get(`/esteira/novo/?projeto=${projeto}`);
  assert.equal((await ana.post(`/esteira/novo/?projeto=${projeto}`, { titulo: "Post de Natal", tipo: "post", etapa: etapas[0].id, prioridade: "media", responsavel: pessoa })).status, 302);
  const t = await app.banco.um("SELECT id FROM core_trabalho WHERE titulo = 'Post de Natal'");
  await caio.get(`/esteira/${t.id}/`);
  assert.equal((await caio.post(`/esteira/${t.id}/mover/`, { etapa: etapas[3].id, de: etapas[0].id }, fundo)).status, 204);
  assert.equal((await ana.post(`/esteira/${t.id}/aprovacao/`, { valor: "aprovado" }, fundo)).status, 204);
  await caio.get("/mural/novo/");
  assert.equal((await caio.post("/mural/novo/", { titulo: "Festa", texto: "Dia 20.", equipe: "" })).status, 302);
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_notificacao")).n, 0);
});

test("agenda: criacao e edicao avisam os membros, excluindo autor e pessoas de fora", async () => {
  const item = await criar({ titulo: "Reunião de pauta" });
  const n = (await de(contas.bia)).at(-1);
  assert.match(n.texto, /^Ana Lima adicionou na agenda: Reunião de pauta/);
  assert.equal(n.link, `/agenda/${item.id}/`);
  assert.equal((await de(contas.ana)).length, 0);
  assert.equal((await de(contas.caio)).length, 0);
  assert.equal((await editar(item, { hora: "11:00", titulo: "Reunião atualizada" })).status, 302);
  assert.match((await de(contas.bia)).at(-1).texto, /alterou na agenda: Reunião atualizada.*11:00/);
  const antes = (await de(contas.bia)).length;
  assert.equal((await editar(item, { titulo: "Versão antiga" })).status, 200);
  assert.equal((await de(contas.bia)).length, antes, "edicao em conflito nao gera aviso");
});

test("reagendar e excluir geram avisos com destino valido; tentativas falhas nao duplicam", async () => {
  const item = await criar({ titulo: "Entrega da campanha" }); const para = somarDias(hoje, 2);
  assert.equal((await ana.post(`/agenda/${item.id}/mover/`, { data: para, de: hoje }, fundo)).status, 204);
  assert.match((await de(contas.bia)).at(-1).texto, /reagendou na agenda: Entrega da campanha/);
  const antes = (await de(contas.bia)).length;
  assert.equal((await ana.post(`/agenda/${item.id}/mover/`, { data: para, de: hoje }, fundo)).status, 409);
  assert.equal((await de(contas.bia)).length, antes);
  assert.equal((await ana.post(`/agenda/${item.id}/excluir/`)).status, 302);
  const aviso = (await de(contas.bia)).at(-1);
  assert.match(aviso.texto, /excluiu na agenda: Entrega da campanha/);
  assert.equal(aviso.link, "/agenda/");
  assert.equal((await bia.get(`/notificacoes/${aviso.id}/abrir/`)).local, "/agenda/");
});

test("agenda pessoal nao notifica; restringir acesso remove titulos dos avisos anteriores", async () => {
  const antes = (await de(contas.bia)).length;
  await criar({ titulo: "Dentista particular", visibilidade: "pessoal", equipe: "" });
  assert.equal((await de(contas.bia)).length, antes);
  const item = await criar({ titulo: "Agora é pessoal" });
  assert.match((await bia.get("/notificacoes/?parcial=sino")).texto, /Agora é pessoal/);
  assert.equal((await editar(item, { visibilidade: "pessoal", equipe: "" })).status, 302);
  assert.doesNotMatch((await bia.get("/notificacoes/?parcial=sino")).texto, /Agora é pessoal/);
  assert.match((await de(contas.bia)).at(-1).texto, /retirou um item/);
  assert.equal((await bia.get(`/agenda/${item.id}/`)).status, 404);
});

test("agenda de todos notifica as outras contas ativas", async () => {
  await criar({ titulo: "Reunião geral", visibilidade: "todos", equipe: "" });
  for (const conta of [contas.bia, contas.caio]) assert.match((await de(conta)).at(-1).texto, /Reunião geral/);
  assert.equal((await de(contas.ana)).length, 0);
});

test("avisos antigos de mensagens e outros tipos nao aparecem nem contam", async () => {
  const antes = await notificacoes.naoLidas(app.banco, contas.caio);
  const velho = await app.banco.inserir("core_notificacao", { usuario_id: contas.caio, tipo: "mensagem", texto: "Mensagem antiga que deve sumir", link: `/chat/${direta}/`, lida: 0, criado_em: "2026-10-01 10:00:00" });
  assert.equal(await notificacoes.notificar(app.banco, app.hub, [contas.caio], { tipo: "mural", texto: "Aviso fora do escopo" }), 0);
  assert.equal(await notificacoes.naoLidas(app.banco, contas.caio), antes);
  assert.doesNotMatch((await caio.get("/notificacoes/")).texto, /Mensagem antiga|Aviso fora do escopo/);
  assert.equal((await caio.get(`/notificacoes/${velho}/abrir/`)).status, 404);
});

test("contador inclui mais de oito avisos; ler avisos nao marca mensagens como lidas", async () => {
  for (let i = 0; i < 12; i++) await notificacoes.notificar(app.banco, null, [contas.caio], { tipo: "agenda", texto: `Alteração ${i}`, link: "/agenda/" });
  await ana.post(`/chat/${direta}/enviar/`, { texto: "Outra mensagem privada" }, fundo);
  const naoLidas = await notificacoes.naoLidas(app.banco, contas.caio);
  const sino = (await caio.get("/notificacoes/?parcial=sino")).texto;
  assert.match(sino, new RegExp(`data-contador-valor="${naoLidas + 1}"`));
  assert.equal((sino.match(/tipo-agenda/g) ?? []).length, 8);
  assert.match((await caio.get("/")).texto, new RegExp(`data-contador >${naoLidas + 1}</span>`));
  assert.match((await caio.get("/")).texto, new RegExp(`data-vivo-assunto="notificacoes:${contas.caio} chat:${contas.caio}"`));
  const primeira = (await notificacoes.listar(app.banco, contas.caio))[0];
  assert.equal((await caio.get(`/notificacoes/${primeira.id}/abrir/`)).local, primeira.link);
  assert.equal((await ana.get(`/notificacoes/${primeira.id}/abrir/`)).status, 404);
  assert.equal((await caio.post("/notificacoes/ler-todas/", {}, fundo)).status, 204);
  assert.equal(await notificacoes.naoLidas(app.banco, contas.caio), 0);
  assert.match((await caio.get("/notificacoes/?parcial=sino")).texto, /data-contador-valor="1"/);
  await caio.get(`/chat/${direta}/`);
  assert.match((await caio.get("/notificacoes/?parcial=sino")).texto, /data-contador-valor="0"/);
});

test("so a propria conta acompanha seu sino por SSE", async () => {
  const intruso = await abrirEventos(ana.base, ana.cookies, `assuntos=notificacoes:${contas.caio}`);
  const dono = await abrirEventos(caio.base, caio.cookies, `assuntos=notificacoes:${contas.caio}`);
  try {
    await notificacoes.notificar(app.banco, app.hub, [contas.caio], { tipo: "agenda", texto: "Agenda alterada", link: "/agenda/" });
    assert.ok(await dono.esperar((ev) => ev.some((e) => e.evento === "mudou" && e.dados.assunto === `notificacoes:${contas.caio}`), 3000));
    assert.ok(!intruso.eventos.some((e) => e.dados?.assunto === `notificacoes:${contas.caio}`));
  } finally { await intruso.fechar(); await dono.fechar(); }
});


test("05.7.5: ler todas preserva aviso após perda temporária do vínculo com a equipe",async()=>{
  const item=await criar({titulo:"Agenda com acesso restaurável"});
  const aviso=(await de(contas.bia)).find(n=>n.link===`/agenda/${item.id}/`);
  assert.ok(aviso);assert.equal(Number(aviso.lida),0);
  const pessoa=await app.banco.um("SELECT id FROM core_responsavel WHERE usuario_id=?",[contas.bia]);
  // Simula a retirada temporária do vínculo, não a conversão do item em pessoal:
  // a segunda ação apaga deliberadamente avisos antigos por privacidade.
  await app.banco.executar("DELETE FROM core_equipemembro WHERE equipe_id=? AND pessoa_id=?",[design.id,pessoa.id]);
  try{
    assert.equal((await bia.get(`/agenda/${item.id}/`)).status,404);
    assert.equal((await bia.get(`/notificacoes/${aviso.id}/abrir/`)).status,404);
    assert.doesNotMatch((await bia.get("/notificacoes/")).texto,/Agenda com acesso restaurável/);
    assert.equal((await bia.post("/notificacoes/ler-todas/",{},fundo)).status,204);
    const preservado=await app.banco.um("SELECT lida FROM core_notificacao WHERE id=?",[aviso.id]);
    assert.ok(preservado);assert.equal(Number(preservado.lida),0);
  }finally{
    await app.banco.inserir("core_equipemembro",{equipe_id:design.id,pessoa_id:pessoa.id},{retorno:null});
  }
  assert.equal((await bia.get(`/agenda/${item.id}/`)).status,200);
  assert.match((await bia.get("/notificacoes/")).texto,/Agenda com acesso restaurável/);
  assert.equal((await bia.get(`/notificacoes/${aviso.id}/abrir/`)).status,302);
  assert.equal(Number((await app.banco.um("SELECT lida FROM core_notificacao WHERE id=?",[aviso.id])).lida),1);
});

test("09.14: adiamento respeita titularidade, preserva não lida e reaparece após expirar",async()=>{
 const item=await criar({titulo:"Aviso temporariamente adiado 09.14"});
 const aviso=(await de(contas.bia)).find(n=>n.link===`/agenda/${item.id}/`);
 await bia.get("/notificacoes/");
 assert.equal((await caio.post(`/notificacoes/${aviso.id}/adiar/`,{minutos:"30"},fundo)).status,404);
 assert.equal((await bia.post(`/notificacoes/${aviso.id}/adiar/`,{minutos:"30"},fundo)).status,204);
 assert.doesNotMatch((await bia.get("/notificacoes/?parcial=sino")).texto,/Aviso temporariamente adiado 09.14/);
 const adiada=await bia.get("/notificacoes/?estado=adiadas&categoria=agenda");
 assert.equal(adiada.status,200);
 assert.match(adiada.texto,/Aviso temporariamente adiado 09.14/);
 assert.match(adiada.texto,/<small>Adiada<\/small>/);
 assert.match(adiada.texto,new RegExp('action="/notificacoes/'+aviso.id+'/adiar/"[^>]*>[\\s\\S]*?name="minutos" value="0"[\\s\\S]*?Reativar'));
 assert.equal((await bia.post("/notificacoes/ler-todas/",{},fundo)).status,204);
 assert.equal(Number((await app.banco.um("SELECT lida FROM core_notificacao WHERE id=?",[aviso.id])).lida),0);
 await app.banco.executar("UPDATE core_notificacao SET adiada_ate=? WHERE id=?",[Date.now()-1,aviso.id]);
 const ativa=await bia.get("/notificacoes/?estado=nao_lidas&parcial=principal");
 assert.equal(ativa.status,200);assert.match(ativa.texto,/Aviso temporariamente adiado 09.14/);assert.match(ativa.texto,/<small>Não lida<\/small>/);
 assert.match(ativa.texto,new RegExp('action="/notificacoes/'+aviso.id+'/adiar/"'));
 assert.equal((await bia.get(`/notificacoes/${aviso.id}/abrir/`)).status,302);
 const lida=await bia.get("/notificacoes/?estado=lidas&parcial=principal");
 assert.equal(lida.status,200);assert.match(lida.texto,/Aviso temporariamente adiado 09.14/);assert.match(lida.texto,/<small>Lida<\/small>/);
 assert.doesNotMatch(lida.texto,new RegExp('action="/notificacoes/'+aviso.id+'/adiar/"'));
 assert.equal((await bia.post("/notificacoes/preferencias/",{minutos:"60",agrupar:"0"},fundo)).status,204);
 assert.equal((await notificacoes.preferencias(app.banco,contas.bia)).agrupar,false);
 assert.ok((await notificacoes.preferencias(app.banco,contas.bia)).silencio_ate>Date.now());
 assert.equal((await notificacoes.preferencias(app.banco,contas.caio)).silencio_ate,0);
 assert.equal((await bia.post("/notificacoes/preferencias/",{minutos:"99999"},fundo)).status,422);
 assert.equal((await bia.post("/notificacoes/preferencias/",{minutos:"0"},fundo)).status,204);
});
test("09.14: agrupamento apenas por registro e situação, prioridade por tipo",()=>{
 const base={tipo:"agenda",link:"/agenda/1/",lida:false};
 const linhas=[{...base,id:1},{...base,id:2},{...base,id:3,lida:true},{...base,id:4,link:"/agenda/"},{...base,id:5,link:"/agenda/"},{...base,id:6,tipo:"ti_escalonamento",link:"/chamados/1/"}];
 const grupos=notificacoes.organizarCentral(linhas);
 assert.equal(grupos[0].id,6);assert.equal(grupos.length,5);
 assert.deepEqual(grupos.find(g=>g.id===2).itens.map(n=>n.id),[2,1]);
 assert.equal(notificacoes.organizarCentral(linhas,{agrupar:false}).length,6);
});


test("09.18: listagem limitada por lotes atravessa avisos revogados e preserva ordem e contagem",async()=>{
 const uid=await app.criarConta("perf-sino","Marketing");
 const base={usuario_id:uid,tipo:"agenda",criado_em:"2026-12-14 10:00:00",link:"/agenda/",lida:0};
 const inserir=(tx,extra)=>tx.inserir("core_notificacao",{...base,...extra},{retorno:null});
 await app.banco.transacao(async tx=>{
  await inserir(tx,{texto:"Lido antigo",lida:1});
  await inserir(tx,{texto:"Visível antigo"});
  await inserir(tx,{texto:"Visível recente"});
  for(let i=0;i<65;i++)await inserir(tx,{texto:"Revogado "+i,link:"/agenda/999999999/"});
  await inserir(tx,{texto:"Lido recente",lida:1});
  await inserir(tx,{texto:"Adiado",adiada_ate:Date.now()+3600000});
 });
 const lotes=[];
 const banco=new Proxy(app.banco,{get(alvo,chave){
  if(chave==="consultar")return async(sql,args)=>{
   const rows=await alvo.consultar(sql,args);
   if(sql.startsWith("SELECT * FROM core_notificacao WHERE usuario_id")){
    assert.match(sql,/ORDER BY lida, id DESC LIMIT \?/);assert.ok(rows.length<=args.at(-1));lotes.push(rows.length);
   }
   return rows;
  };
  const v=alvo[chave];return typeof v==="function"?v.bind(alvo):v;
 }});
 const lista=await notificacoes.listar(banco,uid,{limite:3,tipos:["agenda"]});
 assert.deepEqual(lista.map(n=>n.texto),["Visível recente","Visível antigo","Lido recente"]);
 assert.ok(lotes.length>=3,"Busca precisa ultrapassar os 65 avisos revogados");
 assert.equal(await notificacoes.naoLidas(app.banco,uid,{tipos:["agenda"]}),2);
 assert.deepEqual((await notificacoes.listar(app.banco,uid,{estado:"adiadas",tipos:["agenda"]})).map(n=>n.texto),["Adiado"]);
});
