import test from "node:test";
import assert from "node:assert/strict";
import {subir} from "./apoio-web.js";
import {guardarPagina,trocarDocumento,paginasDisponiveis,alterarControlePresenter} from "../backend/web/meet-biblioteca.js";

test("05.6: 1000 páginas, manifesto reutilizado, substituição e evicção invalidam cache",()=>{
 const r={host:1,presentes:new Map([[1,{instancia:"host"}]])},page=(indice,id,bytes=8)=>({indice,id,nome:"Longo.pdf",total:1000,bytes:Buffer.alloc(bytes)});
 for(let i=999;i>=0;i--)assert.equal(guardarPagina(r,"doc",page(i,"p"+i)),true);
 trocarDocumento(r,"doc");r.apresentacao=page(0,"p0");
 const manifest=paginasDisponiveis(r);assert.equal(manifest.length,1000);assert.equal(manifest[0].indice,0);assert.equal(manifest[999].indice,999);assert.equal(paginasDisponiveis(r),manifest);assert.ok(Object.isFrozen(manifest));
 assert.equal(guardarPagina(r,"doc",page(5,"replacement")),true);const updated=paginasDisponiveis(r);assert.notEqual(updated,manifest);assert.equal(updated[5].id,"replacement");
 assert.equal(alterarControlePresenter(r,1,true,"presenter_pagina_cache",{versao:0,documento:"doc",pagina:"p0",indice:5},()=>"new-id"),null);assert.equal(paginasDisponiveis(r)[5].id,"new-id");
 const before=paginasDisponiveis(r);assert.equal(guardarPagina(r,"doc",page(9,"too-large",4*1024*1024+1)),false);assert.equal(paginasDisponiveis(r),before);
 assert.equal(guardarPagina(r,"doc",page(999,"big",4*1024*1024)),true);const last=paginasDisponiveis(r);assert.equal(last.length,1);assert.equal(last[0].id,"big");
});

test("05.6: rotas de dados evitam consultas visuais sem desativar sessão, CSRF ou ACL",async t=>{
 const s=await subir();t.after(()=>s.encerrar());await s.criarConta("opt-host","Administracao",{superusuario:true});await s.criarConta("opt-outsider","Marketing");
 const host=s.navegador(),outsider=s.navegador();await host.entrar("opt-host");await outsider.entrar("opt-outsider");await host.get("/chat/reunioes/");await outsider.get("/chat/reunioes/");
 const created=await host.post("/chat/reunioes/nova/",{titulo:"Otimização",modo:"agora"});assert.equal(created.status,303);const path=created.local;await host.get(path);
 const original=s.banco.consultar.bind(s.banco),one=s.banco.um.bind(s.banco),reads=[];
 s.banco.consultar=(sql,...args)=>{reads.push(sql);return original(sql,...args);};
 s.banco.um=(sql,...args)=>{reads.push(sql);return one(sql,...args);};
 const shell=()=>reads.filter(sql=>/FROM\s+(?:core_ajusteimagem|core_cor)\b/i.test(sql)).length;
 try{
  assert.equal((await host.get(path)).status,200);assert.ok(shell()>=2,"a página normal carrega seus recursos");
  reads.length=0;const joined=await host.post(path+"acao/",{acao:"entrar",dados:"{}"});assert.equal(joined.status,200);const instance=JSON.parse(joined.texto).instancia;assert.ok(instance);
  for(let i=0;i<5;i++){const r=await host.post(path+"acao/",{acao:"poll",instancia:instance,dados:JSON.stringify({boardVer:0,chatVer:0})});assert.equal(r.status,200);assert.equal(JSON.parse(r.texto).participantes.length,1);}
  assert.equal(shell(),0,"entrada e polls não consultam paleta nem ajustes");
  assert.equal((await host.post(path+"acao/",{acao:"poll",instancia:instance,dados:"{}"},{comCsrf:false})).status,403);
  assert.ok([403,404].includes((await outsider.post(path+"acao/",{acao:"poll",instancia:instance,dados:"{}"})).status));
  reads.length=0;const m=await host.get("/administracao/monitoramento/dados/");assert.equal(m.status,200);assert.equal(shell(),0);assert.equal(JSON.parse(m.texto).reunioes.presencas,1);
 }finally{s.banco.consultar=original;s.banco.um=one;}
});
