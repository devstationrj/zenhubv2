import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
test("Wiki: publicação setorial, revisão, confirmação e isolamento",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const nav={};
 for(const [login,setor,papel] of [["gestor","cadastro","gestor"],["cad","cadastro","colaborador"],["fin","financeiro","colaborador"]]){
  const id=await s.criarConta(login,"Marketing",{pessoa:login});
  await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  nav[login]=s.navegador();await nav[login].entrar(login);await nav[login].get("/conhecimento/");
 }
 const body={setor:"todos",categoria:"treinamento",titulo:"Treinamento de Cadastro",conteudo:"# Procedimento\n\n**Treinamento** seguro.\n\n- [ ] Revisar\n\n[Link](https://example.com/)\n\n<script>alert(1)</script>\n[Inseguro](javascript:alert%281%29)",confirmar:"1"};
 assert.equal((await nav.cad.post("/conhecimento/novo/",body)).status,403);
 const r=await nav.gestor.post("/conhecimento/novo/",body);assert.equal(r.status,303);
 const path=r.local;
 assert.equal((await nav.fin.get(path)).status,404);assert.equal((await nav.fin.post(path+"leitura/",{versao:"1"})).status,404);assert.doesNotMatch((await nav.fin.get("/conhecimento/")).texto,/Treinamento de Cadastro/);
 const busca=await nav.cad.get("/busca/?q=procedimento&modulo=wiki&formato=json");assert.equal(busca.status,200);assert.match(busca.cabecalhos.get("cache-control"),/no-store/);assert.deepEqual(JSON.parse(busca.texto).grupos[0].itens.map(x=>x.titulo),["Treinamento de Cadastro"]);
 const fora=await nav.fin.get("/busca/?q=procedimento&modulo=wiki&formato=json");assert.deepEqual(JSON.parse(fora.texto).grupos,[]);
 const page=await nav.cad.get(path);assert.match(page.texto,/Treinamento de Cadastro/);assert.match(page.texto,/<h1 id="wiki-secao-1">Procedimento<\/h1>/);assert.match(page.texto,/<strong>Treinamento<\/strong>/);assert.doesNotMatch(page.texto,/<script>alert\(1\)<\/script>|href="javascript:/);assert.doesNotMatch(page.texto,/data-wiki-editor/);
 assert.match((await nav.gestor.get(path)).texto,/data-wiki-editor/);
 assert.equal((await nav.cad.post(path+"leitura/",{versao:"1"})).status,303);
 assert.match((await nav.cad.get(path)).texto,/Leitura confirmada/);
 assert.equal((await nav.cad.post(path+"editar/",{...body,versao:"1"})).status,403);
 assert.equal((await nav.gestor.post(path+"editar/",{...body,versao:"1",titulo:"Treinamento atualizado"})).status,303);
 assert.match((await nav.cad.get(path)).texto,/Treinamento atualizado/);
 assert.doesNotMatch((await nav.cad.get(path)).texto,/Leitura confirmada nesta versão/);
 assert.equal((await nav.cad.post(path+"leitura/",{versao:"1"})).status,409);
 assert.match((await nav.cad.get(path+"?versao=1")).texto,/Treinamento de Cadastro/);
});

test("WikiZen 2.0: rascunho privado, subpágina com mesmo público e publicação revisada",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const nav={};for(const [login,setor,papel] of [["autor","cadastro","gestor"],["outro","cadastro","gestor"],["leitor","cadastro","colaborador"],["financeiro","financeiro","gestor"]]){
  const id=await s.criarConta(login,"Marketing",{pessoa:login});await s.banco.inserir("core_corp_perfil",{usuario_id:id,setor,papel},{retorno:null});
  nav[login]=s.navegador();await nav[login].entrar(login);await nav[login].get("/conhecimento/");
 }
 const base={categoria:"procedimento",titulo:"Página principal do setor",conteudo:"## Etapas\n\nProcedimento aprovado para uso.",confirmar:"1"};
 const principal=await nav.autor.post("/conhecimento/novo/",base);assert.equal(principal.status,303);
 const pai=principal.local.split("/").filter(Boolean).at(-1);
 const draft={...base,pai_id:pai,titulo:"Rascunho exclusivo",conteudo:"## Revisão\n\nConteúdo ainda não publicado."};
 assert.equal((await nav.financeiro.post("/conhecimento/rascunho/",draft)).status,422);
 assert.equal((await nav.leitor.post("/conhecimento/rascunho/",draft)).status,403);
 assert.equal((await nav.autor.post("/conhecimento/rascunho/",draft)).status,303);
 assert.match((await nav.autor.get("/conhecimento/")).texto,/Rascunho exclusivo/);
 assert.doesNotMatch((await nav.outro.get("/conhecimento/")).texto,/Rascunho exclusivo/);
 assert.deepEqual(JSON.parse((await nav.autor.get("/busca/?q=exclusivo&modulo=wiki&formato=json")).texto).grupos,[]);
 assert.equal((await nav.autor.post("/conhecimento/novo/",{...draft,confirmar:""})).status,422);
 assert.equal((await nav.financeiro.post("/conhecimento/novo/",draft)).status,422);
 const publicado=await nav.autor.post("/conhecimento/novo/",draft);assert.equal(publicado.status,303);
 const child=await nav.leitor.get(publicado.local);assert.match(child.texto,/Página principal do setor/);assert.match(child.texto,/href="#wiki-secao-1"/);
 assert.match((await nav.leitor.get(principal.local)).texto,/Rascunho exclusivo/);
 assert.equal((await nav.financeiro.get(publicado.local)).status,404);
 assert.doesNotMatch((await nav.autor.get("/conhecimento/")).texto,/Rascunho privado salvo/);
 assert.equal((await nav.autor.post("/conhecimento/novo/",{...draft,pai_id:publicado.local.split("/").filter(Boolean).at(-1)})).status,422);
});
