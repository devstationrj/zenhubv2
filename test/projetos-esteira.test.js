import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { BancoSqlite } from "../backend/banco/sqlite.js";
import { MIGRACOES } from "../backend/banco/migracoes.js";
import * as repo from "../backend/dominio/repositorio.js";
import * as esteira from "../backend/dominio/esteira.js";
import { subir } from "./apoio-web.js";

let app, admin, editor, leitor, p1, p2, etapas1, etapas2, trabalho;
before(async()=>{
  app=await subir();
  for(const [u,g] of [["admin","Administracao"],["editor","Marketing"],["leitor","Diretoria"]]) await app.criarConta(u,g);
  [admin,editor,leitor]=await Promise.all(["admin","editor","leitor"].map(async u=>{const n=app.navegador();await n.entrar(u);return n}));
  const equipe=await app.equipeDeTeste("Marketing",["admin","editor","leitor"]);
  p1=await repo.inserir(app.banco,"projeto",{nome:"Campanha A",status:"andamento",equipe});
  p2=await repo.inserir(app.banco,"projeto",{nome:"Campanha B",status:"andamento",equipe});
  etapas1=await esteira.etapas(app.banco,"2026-10-22",p1);
  etapas2=await esteira.etapas(app.banco,"2026-10-22",p2);
});
after(()=>app.encerrar());
const dados=(titulo,etapa)=>({titulo,tipo:"post",etapa,prazo:"",prioridade:"media",equipe:"",responsavel:"",aprovacao:"",descricao:"Briefing"});

test("cada projeto nasce com etapas independentes e os atalhos antigos levam a Projetos",async()=>{
  assert.equal(etapas1.length,6);assert.equal(etapas2.length,6);
  assert.deepEqual(etapas1.map(e=>e.nome),etapas2.map(e=>e.nome));
  assert.ok(etapas1.every(e=>!etapas2.some(x=>x.id===e.id)));
  for(const rota of ["/esteira/","/pauta/","/fluxo/"]){const r=await editor.get(rota);assert.equal(r.status,303);assert.equal(r.local,"/projetos/")}
  const pagina=(await leitor.get("/projetos/")).texto;
  assert.match(pagina,new RegExp(`href="/projetos/${p1}/"`));
  assert.doesNotMatch(pagina,/<a class="aba" href="\/(esteira|pauta|fluxo)\//);
  assert.equal((await leitor.get(`/projetos/${p1}/`)).status,200);
});

test("criar trabalho fixa o projeto, recusa etapa alheia e isola as tres visualizacoes",async()=>{
  await editor.get(`/projetos/${p1}/`);
  const r=await editor.post(`/esteira/novo/?projeto=${p1}`,{...dados("Entrega exclusiva A",etapas1[0].id),projeto:p2});
  assert.equal(r.status,302);
  trabalho=await app.banco.um("SELECT * FROM core_trabalho WHERE titulo = ?",["Entrega exclusiva A"]);
  assert.equal(trabalho.projeto_id,p1);
  const invalido=await editor.post(`/esteira/novo/?projeto=${p1}`,dados("Etapa errada",etapas2[0].id));
  assert.equal(invalido.status,200);assert.match(invalido.texto,/Sua escolha não é uma das disponíveis/);
  assert.equal(await app.banco.um("SELECT id FROM core_trabalho WHERE titulo = ?",["Etapa errada"]),undefined);
  for(const fim of ["","pauta/","fluxo/"]){
    const a=await editor.get(`/projetos/${p1}/${fim}?parcial=principal&projeto=${p2}`);
    assert.equal(a.status,200);
    if(fim!=="fluxo/")assert.match(a.texto,/Entrega exclusiva A/);
    assert.ok(!(await editor.get(`/projetos/${p2}/${fim}?parcial=principal`)).texto.includes("Entrega exclusiva A"));
  }
  const detalhe=(await leitor.get(`/esteira/${trabalho.id}/`)).texto;
  assert.match(detalhe,new RegExp(`href="/projetos/${p1}/"`));
  assert.equal((await leitor.post(`/esteira/${trabalho.id}/mover/`,{etapa:etapas1[1].id})).status,403);
});

test("arrastar recusa outra esteira e aprova etapa do mesmo projeto",async()=>{
  await editor.get(`/projetos/${p1}/`);
  const fundo={cabecalhos:{"X-Requested-With":"fetch"}};
  assert.equal((await editor.post(`/esteira/${trabalho.id}/mover/`,{de:etapas1[0].id,etapa:etapas2[1].id},fundo)).status,409);
  assert.equal((await app.banco.um("SELECT etapa_id FROM core_trabalho WHERE id = ?",[trabalho.id])).etapa_id,etapas1[0].id);
  assert.equal((await editor.post(`/esteira/${trabalho.id}/mover/`,{de:etapas1[0].id,etapa:etapas1[1].id},fundo)).status,204);
  assert.equal((await esteira.detalheDoTrabalho(app.banco,trabalho.id,"2026-10-22")).progresso,20);
});

test("personalizar etapas, ordenar e excluir altera somente o projeto escolhido",async()=>{
  await admin.get(`/projetos/${p1}/fluxo/`);
  const criar=(p)=>admin.post(`/fluxo/etapas/nova/?projeto=${p}`,{nome:"Conferência",descricao:"",cor:"ciano",equipe:""});
  assert.equal((await criar(p1)).status,302);assert.equal((await criar(p2)).status,302);
  assert.equal((await criar(p1)).status,200);
  const antes=(await esteira.etapas(app.banco,"2026-10-22",p2)).map(e=>e.id);
  assert.equal((await editor.post(`/fluxo/etapas/nova/?projeto=${p1}`,{nome:"Sem permissão"})).status,403);
  const g=esteira.criarGravacoesDaEsteira({banco:app.banco,hub:app.hub});
  await g.moverEtapa(etapas1[1].id,"esquerda");
  assert.equal((await esteira.etapas(app.banco,"2026-10-22",p1))[0].id,etapas1[1].id);
  await g.excluirEtapa(etapas1[1].id);
  assert.equal((await app.banco.um("SELECT projeto_id FROM core_trabalho WHERE id = ?",[trabalho.id])).projeto_id,p1);
  assert.deepEqual((await esteira.etapas(app.banco,"2026-10-22",p2)).map(e=>e.id),antes);
  for(const e of (await esteira.etapas(app.banco,"2026-10-22",p1)).slice(1)) await g.excluirEtapa(e.id);
  assert.equal(await g.excluirEtapa((await esteira.etapas(app.banco,"2026-10-22",p1))[0].id),null);
});

test("excluir projeto confirma a esteira e preserva os outros projetos",async()=>{
  const tela=await admin.get(`/cadastro/projeto/${p1}/excluir/`);
  assert.match(tela.texto,/todos os trabalhos e etapas/);
  assert.equal((await admin.post(`/cadastro/projeto/${p1}/excluir/`)).status,302);
  assert.equal(await repo.obter(app.banco,"trabalho",trabalho.id),undefined);
  assert.equal((await app.banco.um("SELECT COUNT(*) AS n FROM core_etapa WHERE projeto_id = ?",[p1])).n,0);
  assert.ok(await repo.obter(app.banco,"projeto",p2));
});

test("migracao preserva trabalhos existentes e organiza os sem projeto sem violar referencias",async()=>{
  const banco=new BancoSqlite(":memory:");
  try{
    for(const m of MIGRACOES.filter(m=>m.id<"0020")) await banco.transacao(tx=>m.aplicar(tx));
    const agora="2026-10-22 12:00:00.000000";
    const antigo=await banco.inserir("core_projeto",{nome:"Antigo",descricao:"",status:"andamento",responsavel_id:null,prazo:null,progresso:0,pasta:"",cor:"azul",borda:"fina",fonte:"padrao",capa:"",criado_em:agora,atualizado_em:agora});
    const etapa=(await banco.um("SELECT id FROM core_etapa ORDER BY posicao LIMIT 1")).id;
    const ids=[];
    for(const projeto of [antigo,null]) ids.push(await repo.inserir(banco,"trabalho",{...dados("Legado",etapa),equipe:null,responsavel:null,projeto,prazo:null,aprovacao:"aprovado"}));
    await banco.transacao(tx=>MIGRACOES.find(m=>m.id.startsWith("0020")).aplicar(tx));
    for(const id of ids){
      const t=await banco.um("SELECT t.*, e.projeto_id AS dono FROM core_trabalho t JOIN core_etapa e ON e.id = t.etapa_id WHERE t.id = ?",[id]);
      assert.equal(t.titulo,"Legado");assert.equal(t.aprovacao,"aprovado");assert.equal(t.projeto_id,t.dono);assert.ok(t.projeto_id);
    }
    assert.deepEqual(await banco.consultar("PRAGMA foreign_key_check"),[]);
    assert.equal((await banco.um("SELECT COUNT(*) AS n FROM core_trabalho")).n,2);
  }finally{await banco.fechar()}
});
