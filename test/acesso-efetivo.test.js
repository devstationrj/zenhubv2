import test from "node:test";
import assert from "node:assert/strict";
import {subir,abrirEventos} from "./apoio-web.js";
import {carregarAcessoEfetivo} from "../backend/web/acesso-efetivo.js";
import {carregarUsuario} from "../backend/dominio/contas.js";
import {liberarAba} from "../backend/dominio/configuracao.js";

test("09.1: a mesma política governa navegação, consulta e entrega SSE após transferência",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const admin=await s.criarConta("acl-admin","Administracao",{superusuario:true}),normal=await s.criarConta("acl-mkt","Marketing"),admComum=await s.criarConta("acl-adm-comum","Administracao");
 await s.banco.inserir("core_corp_perfil",{usuario_id:normal,setor:"marketing",papel:"colaborador"},{retorno:null});
 await liberarAba(s.banco,"chat",false);
 const a=s.navegador(),b=s.navegador(),c=s.navegador();await a.entrar("acl-admin");await b.entrar("acl-mkt");await c.entrar("acl-adm-comum");
 const rota="/administracao/acesso-efetivo/",url=rota+"?conta="+normal;
 assert.equal((await a.get(url)).status,200);
 assert.match((await a.get(url)).texto,/data-acesso-aba="metricas" data-permitido="1"/);
 assert.match((await a.get(url)).texto,/data-acesso-aba="chat" data-permitido="1"/);
 assert.equal((await c.get(url)).status,403);
 assert.notEqual((await b.get(url)).status,200);
 assert.equal((await a.get(rota+"?conta=1&conta=2")).status,400);
 assert.equal((await a.get(rota+"?conta=999999999")).status,404);
 assert.equal((await b.get("/metricas/")).status,200);
 const f=await abrirEventos(s.base,b.cookies,"assuntos=metricas,chat");
 try{
  s.hub.publicar("metricas",{novidade:{texto:"Antes da transferência"}});
  assert.ok(await f.esperar(es=>es.some(e=>e.evento==="mudou"&&e.dados.assunto==="metricas")));
  s.hub.publicar("chat",{novidade:{texto:"Comunicação permitida"}});
  assert.ok(await f.esperar(es=>es.some(e=>e.evento==="mudou"&&e.dados.assunto==="chat")));
  f.eventos.length=0;
  await s.banco.executar("UPDATE core_corp_perfil SET setor='financeiro' WHERE usuario_id=?",[normal]);
  assert.equal((await b.get("/metricas/")).status,404);
  assert.match((await a.get(url)).texto,/data-acesso-aba="metricas" data-permitido="0"/);
  s.hub.publicar("metricas",{novidade:{texto:"Conteúdo reservado após transferência"}});
  assert.ok(await f.esperar(es=>es.some(e=>e.evento==="permissoes")));
  assert.doesNotMatch(JSON.stringify(f.eventos),/Conteúdo reservado/);
 }finally{await f.fechar();}
 const u=await carregarUsuario(s.banco,normal);
 const acesso=await carregarAcessoEfetivo(s.banco,u);
 assert.equal(acesso.ve("metricas"),false);assert.equal(acesso.ve("chat"),true);
 await s.banco.executar("UPDATE auth_user SET senha_provisoria=1 WHERE id=?",[normal]);
 const provisoria=await carregarAcessoEfetivo(s.banco,await carregarUsuario(s.banco,normal));
 assert.equal(provisoria.ve("chat"),false);assert.equal(provisoria.bloqueado,"Senha provisória");
 await s.banco.executar("UPDATE auth_user SET is_active=0 WHERE id=?",[normal]);
 assert.match((await a.get(url)).texto,/Conta ausente ou inativa/);
 const pleno=await carregarAcessoEfetivo(s.banco,await carregarUsuario(s.banco,admin));
 assert.equal(pleno.ve("metricas"),true);
});
