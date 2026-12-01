import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {subir} from "./apoio-web.js";
import {guardarPagina,trocarDocumento,paginaDisponivel,paginasDisponiveis} from "../backend/web/meet-biblioteca.js";
import {alterarAnotacoes,estadoAnotacoes} from "../backend/web/meet-anotacoes.js";
import {urlGoogleSlides} from "../backend/web/meet-apresentacoes.js";
test("scripts do presenter têm sintaxe válida",()=>{
 for(const path of ["frontend/static/js/reunioes.js","frontend/static/js/meet-anotacoes.js","frontend/static/js/meet-importar.js","frontend/static/js/meet-exportar.js","frontend/static/js/meet-whiteboard.js"])execFileSync(process.execPath,["--check",path]);
});
test("quadro branco: proporção e coordenadas em diferentes tamanhos e deslocamentos",()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),ctx);
 const {fit,point}=ctx.window.ZenWhiteboard;
 for(const [w,h] of [[1366,600],[1920,800],[375,550],[800,300],[900,900]]){
  const size=fit(w,h);assert.ok(size.width<=w+1e-8&&size.height<=h+1e-8);assert.ok(Math.abs(size.width/size.height-1000/550)<1e-10);
  for(const scale of [0.8,1,1.25,2]){
   const rect={left:24,top:96,width:size.width*scale,height:size.height*scale};
   const sample=(x,y)=>Array.from(point(rect,rect.left+x*rect.width,rect.top+y*rect.height));
   assert.deepEqual(sample(0,0),[0,0]);assert.deepEqual(sample(1,1),[1,1]);
   assert.ok(sample(.5,.5).every(v=>Math.abs(v-.5)<1e-10));
   assert.deepEqual(sample(-1,2),[0,1]);
  }
 }
 assert.equal(fit(0,500),null);assert.equal(point({width:0,height:1},0,0),null);
});
test("biblioteca preserva anotações e restringe navegação; cache limitado",()=>{
 const r={host:1,presentes:new Map([[1,{nome:"Organizador"}],[2,{nome:"Colaborador"}]])};
 const page=(id,indice=0)=>({id,nome:"Arquivo.pdf",indice,total:2,bytes:Buffer.alloc(100)});
 assert.equal(guardarPagina(r,"d1",page("p1")),true);trocarDocumento(r,"d1");r.apresentacao=page("p1");
 assert.equal(alterarAnotacoes(r,1,"anot_individual",{pagina:"p1",usuario:2,valor:true},()=>""),null);
 assert.equal(alterarAnotacoes(r,2,"anot_adicionar",{pagina:"p1",tipo:"note",cor:"#123456",espessura:4,pontos:[[.1,.2]],texto:"Revisar"},()=>"nota"),null);
 assert.equal(estadoAnotacoes(r).itens[0].autorNome,"Colaborador");
 assert.equal(guardarPagina(r,"d1",page("p2",1)),true);r.apresentacao=page("p2",1);
 assert.equal(paginaDisponivel(r,"p1",2),null);r.navegacaoLivre=true;
 assert.equal(paginaDisponivel(r,"p1",2).id,"p1");assert.equal(paginaDisponivel(r,"p1",-1),null);
 assert.equal(paginasDisponiveis(r).length,2);
 assert.equal(guardarPagina(r,"d2",page("p3")),true);trocarDocumento(r,"d2");r.apresentacao=page("p3");
 assert.equal(estadoAnotacoes(r).itens.length,0);
 trocarDocumento(r,"d1");r.apresentacao=page("p1");assert.equal(estadoAnotacoes(r).itens[0].id,"nota");
 assert.ok(r.anotAutorizados.has(2));assert.equal(paginaDisponivel(r,"p3",2),null);
 const large={host:1};for(let i=0;i<150;i++)assert.equal(guardarPagina(large,"long",{id:String(i),nome:"Longo",indice:i,total:150,bytes:Buffer.alloc(100000)}),true);
 trocarDocumento(large,"long");assert.ok(paginasDisponiveis(large).length<150);
});
test("PDF raster: estrutura, contagem de páginas e offsets válidos",async()=>{
 const ctx={window:{},TextEncoder,Blob,Uint8Array};vm.runInNewContext(readFileSync("frontend/static/js/meet-exportar.js","utf8"),ctx);
 const w=ctx.window.ZenMeetExport.pdfWriter(2),canvas={width:100,height:200,toBlob(fn){fn(new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"}));}};
 await w.page(canvas);await w.page(canvas);const b=Buffer.from(await w.finish().arrayBuffer()),s=b.toString("latin1");assert.match(s,/\/Count 2/);const x=Number(/startxref\n(\d+)/.exec(s)[1]);assert.equal(s.slice(x,x+4),"xref");const lines=s.slice(x).split("\n");for(let i=1;i<9;i++){const off=Number(lines[2+i].slice(0,10));assert.ok(s.slice(off).startsWith(i+" 0 obj"));}
});
test("URLs Google Docs e Sheets são limitadas à exportação oficial",()=>{
 assert.equal(urlGoogleSlides("https://docs.google.com/document/d/abcdefghijklmn/edit"),"https://docs.google.com/document/d/abcdefghijklmn/export?format=pdf");
 assert.equal(urlGoogleSlides("https://docs.google.com/spreadsheets/d/abcdefghijklmn/edit"),"https://docs.google.com/spreadsheets/d/abcdefghijklmn/export?format=pdf");
 assert.equal(urlGoogleSlides("https://evil.example/document/d/abcdefghijklmn/edit"),null);
});
test("HTTP: autorização, histórico e consulta de páginas publicadas",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await s.criarConta("presenter-host","Administracao",{superusuario:true});
 const id=await s.criarConta("presenter-member","Administracao",{superusuario:true});
 await s.criarConta("presenter-outsider","Administracao",{superusuario:true});
 const a=s.navegador(),b=s.navegador(),c=s.navegador();
 await a.entrar("presenter-host");await b.entrar("presenter-member");await c.entrar("presenter-outsider");
 await a.get("/chat/reunioes/");await b.get("/chat/reunioes/");await c.get("/chat/reunioes/");
 const nova=await a.post("/chat/reunioes/nova/",{titulo:"Presenter teste",convidados:String(id),modo:"agora"});assert.equal(nova.status,303);const path=nova.local;
 const hostPage=await a.get(path),memberPage=await b.get(path);
 assert.equal(hostPage.status,200);assert.equal(memberPage.status,200);
 for(const page of [hostPage,memberPage]){
  assert.match(page.texto,/presenter-studio\.css/);
  assert.match(page.texto,/class="studio-header"/);
  assert.match(page.texto,/class="studio-footer"/);
  assert.match(page.texto,/data-board-viewport/);
  assert.match(page.texto,/whiteboard\.css/);
  assert.match(page.texto,/meet-whiteboard\.js/);
  assert.equal((page.texto.match(/data-slide-num/g)||[]).length,1);
  assert.equal((page.texto.match(/data-doc-toolbar/g)||[]).length,1);
 }
 assert.match(hostPage.texto,/data-studio-import hidden/);
 assert.match(hostPage.texto,/data-present-export-pdf/);
 assert.doesNotMatch(memberPage.texto,/data-studio-import hidden/);
 assert.doesNotMatch(memberPage.texto,/data-present-export-pdf/);
 const acao=(n,acao,dados={},instancia="")=>n.post(path+"acao/",{acao,dados:JSON.stringify(dados),instancia});
 const ja=JSON.parse((await acao(a,"entrar")).texto),jb=JSON.parse((await acao(b,"entrar")).texto);
 const d={documento:"11111111-1111-4111-8111-111111111111",nome:"Planejamento.pdf",total:2,indice:0,jpeg:Buffer.from([255,216,255,0,255,217]).toString("base64")};
 assert.equal((await acao(b,"apresentar_pagina",d,jb.instancia)).status,403);
 const pa=await acao(a,"apresentar_pagina",d,ja.instancia);assert.equal(pa.status,200,pa.texto.slice(0,300));const old=JSON.parse(pa.texto).apresentacao.id;
 const pb=await acao(a,"apresentar_pagina",{...d,indice:1},ja.instancia);assert.equal(pb.status,200);
 assert.equal((await b.get(path+"apresentacao/"+old+"/")).status,404);
 assert.equal((await acao(b,"presenter_navegacao",{valor:true},jb.instancia)).status,403);
 assert.equal((await acao(a,"presenter_navegacao",{valor:true},ja.instancia)).status,200);
 assert.equal((await b.get(path+"apresentacao/"+old+"/")).status,200);
 assert.equal((await acao(b,"presenter_exportar",{documento:d.documento},jb.instancia)).status,403);
 const exp=await acao(a,"presenter_exportar",{documento:d.documento},ja.instancia);assert.equal(exp.status,200);assert.equal(JSON.parse(exp.texto).total,2);
 assert.equal((await c.get(path+"apresentacao/"+old+"/")).status,404);
 assert.match((await a.get("/chat/reunioes/historico/")).texto,/Planejamento.pdf/);
 assert.doesNotMatch((await b.get("/chat/reunioes/historico/")).texto,/Planejamento.pdf/);
 assert.equal((await acao(a,"parar_apresentacao",{},ja.instancia)).status,200);
 assert.equal((await b.get(path+"apresentacao/"+old+"/")).status,404);
});
