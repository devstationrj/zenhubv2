import {coresTema} from "./apoio-cores.js";
import {criarCapacidadeMeet} from "../backend/web/meet-capacity.js";
import {drenarSinais,removerSinaisDe} from "../backend/web/meet-security.js";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,rmSync} from "node:fs";
import os from "node:os";
import path from "node:path";
import {configurarChavesMeet,cifrarOriginal,decifrarOriginal,revisarCifrasMeet} from "../backend/web/meet-crypto.js";
import {randomBytes,createHash} from "node:crypto";
import {crc32} from "node:zlib";
import {criarAuditoriaMeet,listarAuditoriaMeet} from "../backend/web/meet-audit.js";
import {mesmaSessao,revalidarPresencas,validarSinal,enfileirarSinal} from "../backend/web/meet-security.js";
import {validarOriginal,salvarOriginal,baixarOriginal} from "../backend/web/meet-originais.js";
import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {subir} from "./apoio-web.js";
import {guardarPagina,trocarDocumento,paginaDisponivel,paginasDisponiveis,presenterControl,alterarControlePresenter,alterarPaginaSobDemanda,bibliotecaDeck} from "../backend/web/meet-biblioteca.js";
import {gerirBibliotecaCentral,listarBibliotecaCentral,combinarBiblioteca} from "../backend/web/meet-library-acl.js";
import {alterarAnotacoes,estadoAnotacoes,atualizarTela,estadoTela,alterarTela} from "../backend/web/meet-anotacoes.js";
import {alterarFluxo,alterarQuadro,boardHistoryState,arquivarQuadro,bibliotecaQuadro,estadoCompartilhamentoQuadro,alterarCompartilhamentoQuadro } from "../backend/web/meet-fluxograma.js";
import {urlGoogleSlides} from "../backend/web/meet-apresentacoes.js";
test("scripts do presenter têm sintaxe válida",()=>{
 for(const path of ["frontend/static/js/reunioes.js","frontend/static/js/meet-anotacoes.js","frontend/static/js/meet-importar.js","frontend/static/js/meet-exportar.js","frontend/static/js/meet-whiteboard.js","frontend/static/js/meet-core.js","frontend/static/js/meet-google-picker.js"])execFileSync(process.execPath,["--check",path]);
});
test("Meetings Core: perfis, preferências, qualidade, volume e recuperação",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-core.js","utf8"),context);
 const core=context.window.ZenMeetCore;
 assert.equal(core.preferences({quality:"invalid"}).quality,"high");assert.equal(core.preferences().quality,"high");assert.equal(core.videoConstraints("balanced").frameRate.max,30);
 assert.equal(core.preferences({noise:false}).noise,false);
 assert.equal(core.videoConstraints("high","cam").width.ideal,1280);
 assert.equal(core.preferences({quality:"fullhd"}).quality,"fullhd");
 const fullhd=core.videoConstraints("fullhd","cam");assert.equal(fullhd.width.ideal,1920);assert.equal(fullhd.height.ideal,1080);assert.equal(fullhd.frameRate.ideal,30);assert.equal(fullhd.frameRate.max,30);assert.equal(fullhd.deviceId.exact,"cam");
 assert.equal(core.videoConstraints("economy").frameRate.max,15);
 assert.equal(core.audioConstraints(core.preferences({agc:false}),"mic").autoGainControl,false);
 assert.equal(core.audioConstraints(core.preferences(),"mic").deviceId.exact,"mic");
 assert.equal(core.lossDelta({received:100,lost:2},{received:190,lost:12}),10);
 assert.equal(core.lossDelta({received:100,lost:2},{received:5,lost:0}),null);
 assert.equal(core.classify({total:2,connected:2,rtt:null,loss:null,jitter:null}),"unknown");
 assert.equal(core.classify({total:2,connected:2,rtt:80,loss:0,jitter:10}),"good");
 assert.equal(core.classify({total:2,connected:2,rtt:250,loss:0,jitter:10}),"fair");
 assert.equal(core.classify({total:2,connected:1,rtt:80}),"poor");
 assert.equal(core.classify({total:2,connected:0}),"offline");
 assert.equal(core.nextPollDelay(1),2000);assert.equal(core.nextPollDelay(20),8000);
 assert.equal(core.participantVolume(.8,.5),.4);assert.equal(core.participantVolume(.8,0),0);
 assert.equal(core.participantVolume(.8,undefined),.8);
 const first=core.speaker(null,[{id:1,level:.1}],1000);
 assert.equal(core.speaker(first,[{id:2,level:.5}],2000).id,1);
 assert.equal(core.speaker(first,[{id:2,level:.5}],3500).id,2);
 assert.equal(core.speaker(first,[],4000),null);
});
test("fila de fala: posição individual, ordem e atualização",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-core.js","utf8"),context);
 const core=context.window.ZenMeetCore;
 const users=[{id:3,mao:true,maoDesde:300},{id:2,mao:true,maoDesde:100},{id:1,mao:true,maoDesde:200},{id:4,mao:false,maoDesde:50}];
 const queue=core.handQueue(users);
 assert.equal(queue.map(p=>p.id).join(","),"2,1,3");
 assert.equal(core.handPosition(queue,3),3);assert.equal(core.handPosition(queue,4),0);
 const next=core.handQueue(users.filter(p=>p.id!==2));assert.equal(core.handPosition(next,3),2);
 assert.equal(core.handPosition(core.handQueue([]),3),0);
 const css=readFileSync("frontend/static/css/meet-palco-fila.css","utf8");
 assert.match(css,/\.meet-hand-icon\{[^}]*position:relative/);
 assert.match(css,/\.meet-hand-number\{[^}]*border-radius:0;background:transparent;color:inherit/);
 assert.doesNotMatch(css,/\.meet-queue-dock/);
 const template=readFileSync("frontend/templates/paginas/reuniao.html","utf8");
 assert.match(template,/<sup class="meet-hand-number" data-own-hand-position aria-hidden="true" hidden>/);
 assert.doesNotMatch(template,/data-hands-alert/);
});
test("design system Meetings: tokens resolvidos e contraste dos pares essenciais",()=>{
 const files=["reunioes","meetings-v2","presenter-v2","meetings-comfort","presenter-studio","whiteboard","meet-chat-drawer","meet-participantes","meet-prejoin","meet-palco-fila","meet-theme"];
 const css=files.map(n=>readFileSync("frontend/static/css/"+n+".css","utf8")),tokens=css.at(-1),defined=new Set([...tokens.matchAll(/(--mt-[\w-]+)\s*:/g)].map(m=>m[1]));
 files.push("meet-fluid");css.push(readFileSync("frontend/static/css/meet-fluid.css","utf8"));
 for(const source of css)for(const m of source.matchAll(/var\((--mt-[\w-]+)/g))assert.ok(defined.has(m[1]),m[1]+" indefinido");
 const day=coresTema(tokens,"dia","mt-"),night=coresTema(tokens,"noite","mt-");
 const luminance=s=>[.2126,.7152,.0722].reduce((r,k,i)=>{const x=parseInt(s.slice(i*2+1,i*2+3),16)/255;return r+k*(x<=.04045?x/12.92:((x+.055)/1.055)**2.4)},0);
 for(const p of [day,night])for(const [a,b] of [["ink","surface"],["muted","surface"],["muted","bg"],["ink","control"],["on-accent","accent"],["on-danger","danger"],["danger-ink","danger-soft"],["warn","warn-soft"],["avatar-ink","avatar"],["on-warn","warn-badge"],["workspace-ink","workspace"],["workspace-muted","workspace"],["ink","chat-own"],["accent","surface"]]){
   const x=luminance(p[a]),y=luminance(p[b]);assert.ok((Math.max(x,y)+.05)/(Math.min(x,y)+.05)>=4.5,a+"/"+b);
 }
 assert.equal(day.paper,night.paper);assert.equal(day["media-overlay"],night["media-overlay"]);
 const partial=readFileSync("frontend/templates/parciais/_meet_estilos.html","utf8");for(const name of files)assert.ok(partial.includes("css/"+name+".css"));
});
test("tema central: preferência explícita, auto, armazenamento e abas",()=>{
 const attrs=new Map(),values=new Map([["central-zen:tema","noite"]]),events={},docEvents={},buttons=["dia","noite","auto"].map(v=>({v,pressed:null,setAttribute(k,x){if(k==="aria-pressed")this.pressed=x;},getAttribute(){return this.v;}}));
 const doc={documentElement:{setAttribute:(k,v)=>attrs.set(k,v),getAttribute:k=>attrs.get(k)??null,classList:{add(){}}},querySelectorAll:q=>q==="[data-tema-botao]"?buttons:[],dispatchEvent(){},addEventListener:(k,fn)=>docEvents[k]=fn};
 const context={document:doc,window:{addEventListener:(k,fn)=>events[k]=fn},localStorage:{getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v)},Date:class{getHours(){return 10;}},setInterval(){},CustomEvent:class{}};
 vm.runInNewContext(readFileSync("frontend/static/js/tema.js","utf8"),context);
 assert.equal(attrs.get("data-tema"),"noite");assert.equal(buttons[1].pressed,"true");
 assert.equal(context.window.ZenTema.escolher("invalido"),false);assert.equal(attrs.get("data-tema"),"noite");
 assert.equal(context.window.ZenTema.escolher("auto"),true);assert.equal(attrs.get("data-tema"),"dia");assert.equal(attrs.get("data-tema-escolha"),"auto");assert.equal(buttons[2].pressed,"true");
 values.set("central-zen:tema","noite");events.storage({key:"central-zen:tema"});assert.equal(attrs.get("data-tema"),"noite");assert.equal(buttons[1].pressed,"true");
});
test("paleta de anotação: organizador, autorização individual e revogação",()=>{
 const nodes=new Map(),node=()=>({hidden:true,open:false,dataset:{},setAttribute(){},getAttribute(){return "Caneta";},addEventListener(){},focus(){},classList:{contains(){return false;}}});
 const ctx={window:{},document:{querySelector:()=>({content:"2"})},clearTimeout(){}};
 vm.runInNewContext(readFileSync("frontend/static/js/meet-anotacoes.js","utf8"),ctx);
 const bar="[data-annotation-bar]",tools="[data-annotation-tools]",disclosure=".presenter-annotation-disclosure";
 for(const [host,external] of [[true,false],[false,false],[false,true]]){
  nodes.clear();const root={dataset:{external:external?"1":"0"},querySelector(s){if(!nodes.has(s))nodes.set(s,node());return nodes.get(s);},querySelectorAll(){return [];}};
  const api=ctx.window.ZenMeetAnnotations(root,{host,send:async()=>true,status(){}});
  const page=(versao,liberado,autorizados=[])=>({id:"p1",anotacoes:{versao,liberado,autorizados,itens:[]}});
  api.update(page(1,false));assert.equal(root.querySelector(bar).hidden,!host);
  api.update(page(2,false,[2]));assert.equal(root.querySelector(bar).hidden,external);assert.equal(root.querySelector(tools).hidden,external);
  root.querySelector(disclosure).open=true;api.update(page(3,false));assert.equal(root.querySelector(bar).hidden,!host);
  if(!host)assert.equal(root.querySelector(disclosure).open,false);
  api.update(null);assert.equal(root.querySelector(bar).hidden,true);assert.equal(root.querySelector(disclosure).open,false);
 }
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
test("Whiteboard Pro: modelos, seleção, alinhamento e organização atômica",()=>{
 const vmCtx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),vmCtx);
 const api=vmCtx.window.ZenWhiteboard;
 for(const name of ["process","brainstorm","mindmap"]){
  const room={board:[],boardVer:0},itens=api.model(name);
  assert.ok(itens.length>0);assert.equal(alterarFluxo(room,1,false,"fluxo_modelo",{itens}),null);
  assert.equal(room.board.length,itens.length);assert.equal(room.boardVer,1);
  for(const o of room.board.filter(x=>x.tipo==="conector")){assert.ok(room.board.some(n=>n.id===o.de));assert.ok(room.board.some(n=>n.id===o.para));}
 }
 const r={board:[],boardVer:0},itens=api.model("brainstorm");
 assert.equal(alterarFluxo(r,1,false,"fluxo_modelo",{itens:[itens[0],{tipo:"conector",de:0,para:9,cor:"#345fc9",texto:""}]}).status,400);
 assert.equal(r.board.length,0);assert.equal(r.boardVer,0);
 assert.equal(alterarFluxo(r,1,false,"fluxo_modelo",{itens}),null);
 const nodes=r.board.slice(0,2),[a,b]=nodes;assert.equal(api.selectRect(r.board,[0,0],[1,1]).length,6);
 const moved=api.moveGroup(nodes,-5,5);assert.ok(moved.every(o=>o.x>=-1e-9&&o.y+o.h<=1+1e-9));
 assert.ok(Math.abs((moved[1].x-moved[0].x)-(b.x-a.x))<1e-8);
 const aligned=api.align([a,r.board[3]],"top");assert.equal(aligned[0].y,aligned[1].y);
 const changes=nodes.map(o=>({id:o.id,rev:o.rev,x:o.x,y:o.y+.02}));
 const before=a.y;assert.equal(alterarFluxo(r,2,false,"fluxo_organizar",{itens:changes}).status,403);assert.equal(a.y,before);
 assert.equal(alterarFluxo(r,1,false,"fluxo_organizar",{itens:[changes[0],{...changes[1],rev:99}]}).status,409);assert.equal(a.y,before);
 assert.equal(alterarFluxo(r,1,false,"fluxo_organizar",{itens:[changes[0],{...changes[1],x:1}]}).status,400);assert.equal(a.y,before);
 assert.equal(alterarFluxo(r,1,false,"fluxo_organizar",{itens:changes}),null);assert.equal(a.rev,2);assert.equal(b.rev,2);assert.equal(r.boardVer,2);
 assert.equal(alterarFluxo(r,1,false,"fluxo_organizar",{itens:changes}).status,409);
});
test("fluxograma: criação, conexão, edição, revisão e exclusão em cascata",()=>{
 const r={board:[{cor:"#123456",pontos:[[0,0],[1,1]]}],boardVer:0};
 const shape={tipo:"processo",x:.1,y:.1,w:.2,h:.2,cor:"#345fc9",texto:"Início"};
 assert.equal(alterarFluxo(r,1,false,"fluxo_criar",shape),null);
 const a=r.board.at(-1);
 assert.equal(alterarFluxo(r,2,false,"fluxo_criar",{...shape,tipo:"decisao",x:.5,texto:"Aprovado?"}),null);
 const b=r.board.at(-1);
 assert.equal(alterarFluxo(r,1,false,"fluxo_criar",{tipo:"conector",de:a.id,para:b.id,cor:"#345fc9",texto:"Sim"}),null);
 const link=r.board.at(-1);
 assert.equal(alterarFluxo(r,2,false,"fluxo_editar",{...a,x:.2}).status,403);
 assert.equal(alterarFluxo(r,2,true,"fluxo_editar",{...a,x:.2}),null);
 assert.equal(a.rev,2);assert.equal(link.de,a.id);
 assert.equal(alterarFluxo(r,1,false,"fluxo_editar",{...a,rev:1}).status,409);
 assert.equal(alterarFluxo(r,1,true,"fluxo_excluir",{}).status,409);
 assert.equal(alterarFluxo(r,1,true,"fluxo_criar",{...shape,x:.95}).status,400);
 assert.equal(alterarFluxo(r,1,true,"fluxo_criar",{tipo:"conector",de:a.id,para:a.id,cor:"#345fc9",texto:""}).status,400);
 assert.equal(alterarFluxo(r,1,true,"fluxo_excluir",{id:b.id,rev:b.rev}),null);
 assert.ok(!r.board.some(o=>o.id===link.id));assert.equal(r.board[0].pontos.length,2);
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),ctx);
 const api=ctx.window.ZenWhiteboard;const bounds=api.bounds([.99,.99],[.99,.99]);assert.ok(bounds.x+bounds.w<=1.00000001&&bounds.y+bounds.h<=1.00000001);assert.equal(api.hit(r.board,[.25,.15]).id,a.id);
});
test("fluxograma: propriedades independentes e autoajuste ao texto",()=>{
 const r={board:[],boardVer:0},shape={tipo:"decisao",x:.8,y:.8,w:.1,h:.1,cor:"#345fc9",corTexto:"#000000",preenchimento:"#e6f2ec",fonte:24,borda:4,negrito:true,alinhamento:"center",auto:true,texto:"Aprovar a documentação encaminhada para revisão?"};
 assert.equal(alterarFluxo(r,1,false,"fluxo_criar",shape),null);const o=r.board[0];assert.equal(o.corTexto,"#000000");assert.equal(o.preenchimento,"#e6f2ec");assert.equal(o.fonte,24);assert.equal(o.borda,4);assert.equal(o.negrito,true);
 assert.equal(alterarFluxo(r,1,false,"fluxo_editar",{...o,fonte:100}).status,400);assert.equal(alterarFluxo(r,1,false,"fluxo_editar",{...o,preenchimento:"red"}).status,400);
 const vmCtx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),vmCtx);
 const ctx={save(){},restore(){},measureText(t){return {width:t.length*12};}};
 const fitted=vmCtx.window.ZenWhiteboard.fitText(ctx,o);
 assert.ok(fitted.w>o.w&&fitted.h>o.h);assert.ok(fitted.x>=0&&fitted.y>=0&&fitted.x+fitted.w<=1.000000001&&fitted.y+fitted.h<=1.000000001);
 const manual=vmCtx.window.ZenWhiteboard.fitText(ctx,{...o,auto:false});assert.equal(manual.w,o.w);assert.equal(manual.h,o.h);
 assert.equal(alterarFluxo(r,1,false,"fluxo_editar",{...fitted,corTexto:"#ff0000"}),null);assert.equal(o.corTexto,"#ff0000");assert.equal(o.cor,"#345fc9");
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
 const outsider=await s.criarConta("presenter-outsider","Administracao",{superusuario:true});
 const a=s.navegador(),b=s.navegador(),c=s.navegador();
 await a.entrar("presenter-host");await b.entrar("presenter-member");await c.entrar("presenter-outsider");
 const hub=await a.get("/chat/reunioes/");assert.equal(hub.status,200);assert.match(hub.texto,/data-invite-selected-list/);assert.match(hub.texto,/data-invite-sector/);assert.match(hub.texto,/meet-theme\.css/);await b.get("/chat/reunioes/");await c.get("/chat/reunioes/");
 const nova=await a.post("/chat/reunioes/nova/",{titulo:"Presenter teste",convidados:String(id),modo:"agora"});assert.equal(nova.status,303);const path=nova.local;
 const hostPage=await a.get(path),memberPage=await b.get(path);
 assert.match(hostPage.texto,/Integração autenticada não configurada/);
 assert.doesNotMatch(hostPage.texto,/data-google-picker data-client-id/);
 assert.doesNotMatch(memberPage.texto,/data-google-picker data-client-id/);
 assert.equal(hostPage.status,200);assert.equal(memberPage.status,200);
 for(const page of [hostPage,memberPage]){
  assert.match(page.texto,/data-meet-ux="quiet-stage"/);
  assert.match(page.texto,/data-device-skeleton aria-hidden="true" hidden/);
  assert.match(page.texto,/id="meet-people-drawer"/);
  assert.match(page.texto,/id="meet-device-drawer"/);
  assert.match(page.texto,/presenter-studio\.css/);
  assert.match(page.texto,/class="studio-header"/);
  assert.match(page.texto,/class="studio-footer"/);
  assert.match(page.texto,/meet-palco-fila\.css/);
  assert.match(page.texto,/data-live-header-actions/);
  assert.match(page.texto,/meet-core\.js/);
  assert.match(page.texto,/data-core-quality="pre"/);
  assert.match(page.texto,/data-core-quality="live"/);
  assert.equal((page.texto.match(/<option value="fullhd">/g)||[]).length,2);
  assert.match(page.texto,/data-core-reconnect hidden/);
  assert.match(page.texto,/data-chat-hands hidden/);
  assert.match(page.texto,/data-own-hand-position aria-hidden="true" hidden/);
  assert.doesNotMatch(page.texto,/data-hands-alert/);
  assert.match(page.texto,/data-board-prop="corTexto"/);
  assert.match(page.texto,/data-board-prop="preenchimento"/);
  assert.match(page.texto,/data-board-prop="fonte"/);
  assert.match(page.texto,/meet-prejoin\.css/);
  assert.equal((page.texto.match(/meet-theme\.css/g)||[]).length,1);
  assert.equal((page.texto.match(/data-tema-botao="dia"/g)||[]).length>=2,true);
  assert.match(page.texto,/data-tema-botao="auto"/);
  assert.match(page.texto,/prejoin-preview-heading/);
  assert.match(page.texto,/prejoin-advanced/);
  assert.equal((page.texto.match(/data-pre-refresh/g)||[]).length,1);
  assert.match(page.texto,/class="wb-toolrail presenter-annotation-rail" data-annotation-bar/);
  if(page===hostPage)assert.match(page.texto,/class="studio-button studio-annotation-trigger">Permissões<\/summary>/);
  else assert.doesNotMatch(page.texto,/class="studio-button studio-annotation-trigger"/);
  assert.match(page.texto,/data-anot-tool="pen"/);
  assert.ok(page.texto.indexOf("data-annotation-bar")<page.texto.indexOf("data-slide-num"));
  assert.match(page.texto,/data-board-viewport/);
  assert.match(page.texto,/data-board-scroll/);
  assert.match(page.texto,/data-board-align/);
  assert.match(page.texto,/data-board-export/);
  assert.match(page.texto,/data-board-model/);
  assert.match(page.texto,/whiteboard\.css/);
  assert.match(page.texto,/meet-whiteboard\.js/);
  assert.match(page.texto,/meet-chat-drawer\.css/);
  assert.match(page.texto,/id="meet-chat-drawer" data-room-chat/);
  assert.match(page.texto,/aria-controls="meet-chat-drawer" aria-expanded="false"/);
  assert.match(page.texto,/data-chat-badge hidden/);
  assert.match(page.texto,/meet-chat-open meet-chat-handle/);
  assert.match(page.texto,/data-room-chat-open aria-controls="meet-chat-drawer"/);
  assert.equal((page.texto.match(/data-slide-num/g)||[]).length,1);
  assert.equal((page.texto.match(/data-doc-toolbar/g)||[]).length,1);
 }
 assert.match(hostPage.texto,/data-studio-import hidden/);
 assert.match(hostPage.texto,/data-present-export-pdf/);
 assert.match(hostPage.texto,/data-present-total-time/);
 assert.match(hostPage.texto,/data-board-export-pdf/);
 assert.doesNotMatch(memberPage.texto,/data-present-total-time/);
 assert.doesNotMatch(memberPage.texto,/data-board-export-pdf/);
 assert.match(hostPage.texto,/data-people-section="present"/);assert.match(hostPage.texto,/data-people-section="wait"/);assert.match(hostPage.texto,/data-people-section="approved"/);assert.match(hostPage.texto,/data-internal-invite-submit/);assert.doesNotMatch(memberPage.texto,/data-internal-invite-submit/);
 assert.doesNotMatch(memberPage.texto,/data-studio-import hidden/);
 assert.doesNotMatch(memberPage.texto,/data-present-export-pdf/);
 const acao=(n,acao,dados={},instancia="")=>n.post(path+"acao/",{acao,dados:JSON.stringify(dados),instancia});
 const ja=JSON.parse((await acao(a,"entrar")).texto),jb=JSON.parse((await acao(b,"entrar")).texto);
 const outraSessao=s.navegador();await outraSessao.entrar("presenter-host");assert.equal((await outraSessao.get(path)).status,200);
 assert.equal((await acao(outraSessao,"poll",{},ja.instancia)).status,409);
 assert.equal((await acao(outraSessao,"encerrar",{},ja.instancia)).status,409);
 assert.equal((await acao(outraSessao,"entrar")).status,409);
 assert.equal((await acao(a,"sinal",{para:jb.participantes.find(p=>p.id!==ja.host).id,instancia:jb.instancia,sinal:{tipo:"offer",sdp:42}},ja.instancia)).status,409);
 const forma={tipo:"processo",x:.1,y:.1,w:.2,h:.2,cor:"#345fc9",texto:"Processo"};
 const criado=await acao(b,"fluxo_criar",forma,jb.instancia);assert.equal(criado.status,200);
 const objeto=JSON.parse(criado.texto).board.find(o=>o.tipo==="processo");
 assert.ok(objeto.id);
 const sync=JSON.parse((await acao(a,"poll",{boardVer:-1},ja.instancia)).texto);
 assert.equal(sync.board.find(o=>o.id===objeto.id).texto,"Processo");
 assert.equal((await acao(a,"fluxo_editar",{...objeto,texto:"Validado"},ja.instancia)).status,200);
 assert.equal((await acao(b,"fluxo_editar",{...objeto,texto:"Antigo"},jb.instancia)).status,409);
 const model=await acao(b,"fluxo_modelo",{itens:[{...forma,tipo:"postit",texto:"Ideia",preenchimento:"#fff1b8"}]},jb.instancia);assert.equal(model.status,200);
 const postit=JSON.parse(model.texto).board.find(o=>o.tipo==="postit");assert.ok(postit.id);
 const change={itens:[{id:postit.id,rev:postit.rev,x:.3,y:.3}]};assert.equal((await acao(b,"fluxo_organizar",change,jb.instancia)).status,200);
 assert.equal((await acao(b,"fluxo_organizar",change,jb.instancia)).status,409);
 const stroke=await acao(b,"desenhar",{cor:"#345fc9",pontos:[[.1,.1],[.2,.2]]},jb.instancia);assert.equal(stroke.status,200);
 const sb=JSON.parse(stroke.texto),st=sb.board.find(o=>o.tipo==="traco");assert.ok(st.id);
 assert.equal((await acao(a,"quadro_undo",{boardVer:sb.boardVer},ja.instancia)).status,409);
 const erased=await acao(b,"quadro_apagar",{id:st.id,rev:st.rev,boardVer:sb.boardVer},jb.instancia);assert.equal(erased.status,200);
 const eb=JSON.parse(erased.texto);assert.ok(!eb.board.some(o=>o.id===st.id));
 const undone=await acao(b,"quadro_undo",{boardVer:eb.boardVer},jb.instancia);assert.equal(undone.status,200);
 assert.ok(JSON.parse(undone.texto).board.some(o=>o.id===st.id));
 assert.equal((await acao(a,"limpar_quadro",{},ja.instancia)).status,200);
 const boardShape=await acao(a,"fluxo_criar",forma,ja.instancia);assert.equal(boardShape.status,200);
 const snapshot=JSON.parse(boardShape.texto);
 assert.equal((await acao(b,"quadro_bib_listar",{},jb.instancia)).status,403);
 const savedBoard=await acao(a,"quadro_bib_salvar",{titulo:"Fluxo interno",acesso:"privado",boardVer:snapshot.boardVer},ja.instancia);assert.equal(savedBoard.status,200);
 const savedId=JSON.parse(savedBoard.texto).id,listing=JSON.parse((await acao(a,"quadro_bib_listar",{},ja.instancia)).texto);assert.equal(listing.registros[0].id,savedId);assert.equal(listing.registros[0].setor,null);
 assert.equal((await acao(a,"quadro_bib_abrir",{id:savedId,boardVer:snapshot.boardVer},ja.instancia)).status,400);
 const openedBoard=await acao(a,"quadro_bib_abrir",{id:savedId,boardVer:snapshot.boardVer,confirmar:true},ja.instancia);assert.equal(openedBoard.status,200);assert.equal(JSON.parse(openedBoard.texto).board.length,2);
 assert.equal((await acao(a,"quadro_bib_excluir",{id:savedId},ja.instancia)).status,200);
 assert.equal((await acao(a,"limpar_quadro",{},ja.instancia)).status,200);
 const d={documento:"11111111-1111-4111-8111-111111111111",nome:"Planejamento.pdf",total:3,indice:0,jpeg:Buffer.from([255,216,255,0,255,217]).toString("base64")};
 assert.equal((await acao(b,"apresentar_pagina",d,jb.instancia)).status,403);
 const pa=await acao(a,"apresentar_pagina",d,ja.instancia);assert.equal(pa.status,200,pa.texto.slice(0,300));const old=JSON.parse(pa.texto).apresentacao.id;
 assert.equal((await outraSessao.get(path+"apresentacao/"+old+"/")).status,404);assert.equal((await a.get(path+"apresentacao/"+old+"/")).status,200);
 const pb=await acao(a,"apresentar_pagina",{...d,indice:1},ja.instancia);assert.equal(pb.status,200);
 assert.equal((await b.get(path+"apresentacao/"+old+"/")).status,404);
 assert.equal((await acao(b,"presenter_navegacao",{valor:true},jb.instancia)).status,403);
 assert.equal((await acao(a,"presenter_navegacao",{valor:true},ja.instancia)).status,200);
 assert.equal((await b.get(path+"apresentacao/"+old+"/")).status,200);
 assert.equal((await acao(b,"presenter_exportar",{documento:d.documento},jb.instancia)).status,403);
 const exp=await acao(a,"presenter_exportar",{documento:d.documento},ja.instancia);assert.equal(exp.status,200);assert.equal(JSON.parse(exp.texto).total,3);
 assert.equal((await c.get(path+"apresentacao/"+old+"/")).status,404);
 const active=JSON.parse((await acao(a,"poll",{},ja.instancia)).texto),delegateId=active.participantes.find(p=>p.id!==active.host&&!p.externo).id;
 const handoff=await acao(a,"presenter_controle",{usuario:delegateId,versao:active.presenterControl.versao},ja.instancia);assert.equal(handoff.status,200);
 const delegated=JSON.parse(handoff.texto);assert.equal(delegated.presenterControl.uid,delegateId);
 assert.equal((await acao(a,"apresentar_pagina",d,ja.instancia)).status,409);
 assert.equal((await acao(b,"presenter_exportar",{documento:d.documento},jb.instancia)).status,403);
 const nav={versao:delegated.presenterControl.versao,documento:d.documento,pagina:delegated.apresentacao.id,indice:0};
 assert.equal((await acao(a,"presenter_pagina_cache",nav,ja.instancia)).status,403);
 const changed=await acao(b,"presenter_pagina_cache",nav,jb.instancia);assert.equal(changed.status,200);
 const moved=JSON.parse(changed.texto);assert.equal(moved.apresentacao.indice,0);
 assert.equal((await acao(b,"presenter_pagina_cache",nav,jb.instancia)).status,409);
 const wanted={versao:moved.presenterControl.versao,documento:d.documento,pagina:moved.apresentacao.id,indice:2};
 const demand=await acao(b,"presenter_pedir_pagina",wanted,jb.instancia);assert.equal(demand.status,200);
 const pending=JSON.parse(demand.texto).presenterControl;assert.equal(pending.pendente.indice,2);
 const delivery={...d,indice:2,pedido:pending.pendente.id,versao:pending.versao};
 assert.equal((await acao(b,"presenter_entregar_pagina",delivery,jb.instancia)).status,403);
 assert.equal((await acao(a,"presenter_entregar_pagina",{...delivery,indice:1},ja.instancia)).status,422);
 const served=await acao(a,"presenter_entregar_pagina",delivery,ja.instancia);assert.equal(served.status,200);
 const finalPage=JSON.parse(served.texto);assert.equal(finalPage.apresentacao.indice,2);assert.equal(finalPage.presenterControl.pendente,null);assert.equal(finalPage.presenterControl.uid,delegateId);
 assert.equal((await acao(a,"presenter_entregar_pagina",delivery,ja.instancia)).status,409);
 const reclaim=await acao(a,"presenter_controle",{usuario:active.host,versao:finalPage.presenterControl.versao},ja.instancia);assert.equal(reclaim.status,200);
 assert.equal(JSON.parse(reclaim.texto).presenterControl.uid,active.host);
 assert.equal((await acao(b,"presenter_pagina_cache",{...nav,versao:JSON.parse(reclaim.texto).presenterControl.versao,pagina:moved.apresentacao.id},jb.instancia)).status,403);
 assert.match((await a.get("/chat/reunioes/historico/")).texto,/Planejamento.pdf/);
 assert.doesNotMatch((await b.get("/chat/reunioes/historico/")).texto,/Planejamento.pdf/);
 assert.equal((await acao(a,"parar_apresentacao",{},ja.instancia)).status,200);
 assert.equal((await b.get(path+"apresentacao/"+old+"/")).status,404);

 const draftDeck=await acao(a,"deck_iniciar",{titulo:"Reutilizável",total:2,acesso:"privado"},ja.instancia);assert.equal(draftDeck.status,200);
 const deckDraftId=JSON.parse(draftDeck.texto).id;
 assert.equal((await acao(b,"deck_listar",{},jb.instancia)).status,403);
 assert.equal((await acao(a,"deck_concluir",{id:deckDraftId},ja.instancia)).status,409);
 for(let i=0;i<2;i++)assert.equal((await acao(a,"deck_pagina",{id:deckDraftId,indice:i,jpeg:d.jpeg},ja.instancia)).status,200);
 const deckSaved=await acao(a,"deck_concluir",{id:deckDraftId},ja.instancia);assert.equal(deckSaved.status,200);const deckId=JSON.parse(deckSaved.texto).id;
 const deckListed=JSON.parse((await acao(a,"deck_listar",{},ja.instancia)).texto);assert.equal(deckListed.registros[0].paginas,2);
 const beforeDeck=JSON.parse((await acao(a,"poll",{},ja.instancia)).texto).presenterControl;
 assert.equal((await acao(a,"deck_abrir",{id:deckId,versao:beforeDeck.versao},ja.instancia)).status,400);
 const openedDeck=await acao(a,"deck_abrir",{id:deckId,versao:beforeDeck.versao,confirmar:true},ja.instancia);assert.equal(openedDeck.status,200);
 const deckState=JSON.parse(openedDeck.texto);assert.equal(deckState.apresentacao.bibliotecaSalva,true);assert.equal(deckState.apresentacao.paginas.length,2);
 const deckMove=await acao(a,"presenter_pagina_cache",{versao:deckState.presenterControl.versao,documento:deckState.apresentacao.documento,pagina:deckState.apresentacao.id,indice:1},ja.instancia);assert.equal(deckMove.status,200);
 const movedDeck=JSON.parse(deckMove.texto);assert.equal(movedDeck.apresentacao.indice,1);
 const deckDelegated=await acao(a,"presenter_controle",{usuario:delegateId,versao:movedDeck.presenterControl.versao},ja.instancia);assert.equal(deckDelegated.status,200);
 const ds=JSON.parse(deckDelegated.texto);
 const deckByDelegate=await acao(b,"presenter_pagina_cache",{versao:ds.presenterControl.versao,documento:ds.apresentacao.documento,pagina:ds.apresentacao.id,indice:0},jb.instancia);assert.equal(deckByDelegate.status,200);assert.equal(JSON.parse(deckByDelegate.texto).apresentacao.indice,0);
 assert.equal((await acao(a,"deck_excluir",{id:deckId},ja.instancia)).status,200);
 assert.equal((await acao(a,"parar_apresentacao",{},ja.instancia)).status,200);
 const capture=await acao(a,"midia",{tela:true,telaAnotavel:true,telaCaptura:"33333333-3333-4333-8333-333333333333"},ja.instancia);assert.equal(capture.status,200);
 const ss=JSON.parse(capture.texto).telaAnotacoes;assert.ok(ss.id);
 const marking={tela:ss.id,versao:ss.versao,tipo:"pen",cor:"#ff3232",pontos:[[.1,.1],[.2,.2]]};
 assert.equal((await acao(b,"tela_marcar",marking,jb.instancia)).status,403);
 const permit=await acao(a,"tela_permissao",{tela:ss.id,versao:ss.versao,valor:true},ja.instancia);assert.equal(permit.status,200);
 const ps=JSON.parse(permit.texto).telaAnotacoes;
 const marked=await acao(b,"tela_marcar",{...marking,versao:ps.versao},jb.instancia);assert.equal(marked.status,200);
 const ms=JSON.parse(marked.texto).telaAnotacoes;assert.equal(ms.itens.length,1);
 assert.equal((await acao(b,"tela_marcar",{...marking,versao:ps.versao},jb.instancia)).status,409);
 const polled=JSON.parse((await acao(a,"poll",{telaVer:ms.versao},ja.instancia)).texto);assert.equal(polled.telaAnotacoes.itens,undefined);
 const stopped=await acao(a,"midia",{tela:false},ja.instancia);assert.equal(stopped.status,200);assert.equal(JSON.parse(stopped.texto).telaAnotacoes.id,null);
 assert.equal((await acao(b,"tela_marcar",{...marking,versao:ms.versao},jb.instancia)).status,409);
 const invite=path+"convites/";assert.equal((await b.get(invite)).status,404);assert.equal((await c.get(invite)).status,404);
 const directory=JSON.parse((await a.get(invite)).texto);assert.equal(directory.ampliavel,true);assert.ok(directory.disponiveis.some(p=>p.id===outsider));
 assert.equal((await b.post(invite,{convidados:String(outsider)})).status,404);
 const add=await a.post(invite,{convidados:String(outsider)});assert.equal(add.status,200,add.texto.slice(0,300));assert.equal(JSON.parse(add.texto).adicionados,1);
 assert.equal((await c.get(path)).status,200);assert.equal(JSON.parse((await a.post(invite,{convidados:String(outsider)})).texto).adicionados,0);
});


test("Whiteboard 03B: grupos completos, revisões, camadas e cópia de conexões",()=>{
 const r={board:[],boardVer:0},shape={tipo:"processo",x:.1,y:.1,w:.15,h:.15,cor:"#345fc9",texto:"A"};
 assert.equal(alterarFluxo(r,1,false,"fluxo_criar",shape),null);
 assert.equal(alterarFluxo(r,1,false,"fluxo_criar",{...shape,x:.4,texto:"B"}),null);
 assert.equal(alterarFluxo(r,2,false,"fluxo_criar",{...shape,x:.7,texto:"C"}),null);
 const [a,b,c]=r.board;assert.equal(alterarFluxo(r,1,false,"fluxo_criar",{tipo:"conector",de:a.id,para:b.id,cor:"#345fc9",texto:"Sim"}),null);
 const structure=(op,items,uid=1,host=false,ver=r.boardVer)=>alterarFluxo(r,uid,host,"fluxo_estrutura",{op,boardVer:ver,itens:items.map(o=>({id:o.id,rev:o.rev}))});
 assert.equal(structure("group",[a,c]).status,403);assert.equal(a.grupo,undefined);
 assert.equal(structure("group",[a,b]),null);assert.ok(a.grupo);assert.equal(a.grupo,b.grupo);
 assert.equal(structure("front",[a]).status,409);assert.equal(structure("front",[a,b],1,false,r.boardVer-1).status,409);
 assert.equal(alterarFluxo(r,1,false,"fluxo_organizar",{itens:[{id:a.id,rev:a.rev,x:.2,y:.2}]}).status,409);
 assert.equal(alterarFluxo(r,1,false,"fluxo_excluir",{id:a.id,rev:a.rev}).status,409);
 assert.equal(structure("front",[a,b]),null);assert.deepEqual(r.board.filter(o=>o.tipo==="processo").map(o=>o.id),[c.id,a.id,b.id]);
 assert.equal(structure("duplicate",[a,b]),null);const copies=r.board.filter(o=>o.tipo==="processo"&&![a.id,b.id,c.id].includes(o.id));assert.equal(copies.length,2);assert.ok(copies[0].grupo);assert.notEqual(copies[0].grupo,a.grupo);assert.equal(copies[0].grupo,copies[1].grupo);assert.ok(r.board.some(o=>o.tipo==="conector"&&o.de===copies[0].id&&o.para===copies[1].id));
 assert.equal(structure("ungroup",[a,b]),null);assert.equal(a.grupo,undefined);assert.equal(b.grupo,undefined);
});

test("Whiteboard 03B.2: histórico causal, restauração e borracha",()=>{
 const r={board:[],boardVer:0},shape={tipo:"processo",x:.1,y:.1,w:.15,h:.15,cor:"#345fc9",texto:"A"};
 const action=(uid,acao,d={})=>alterarQuadro(r,uid,false,acao,d);
 assert.equal(action(1,"fluxo_criar",shape),null);const id=r.board[0].id,rev=r.board[0].rev;
 assert.equal(action(2,"desenhar",{pontos:[[.2,.2],[.3,.3]],cor:"#123456"}),null);
 const st=r.board[1];assert.equal(action(1,"quadro_undo",{boardVer:r.boardVer}).status,409);
 assert.equal(action(1,"quadro_apagar",{id:st.id,rev:st.rev,boardVer:r.boardVer}).status,403);
 assert.equal(action(2,"quadro_apagar",{id:st.id,rev:st.rev,boardVer:r.boardVer}),null);
 assert.equal(r.board.length,1);assert.deepEqual(boardHistoryState(r),{undo:2,redo:null});
 assert.equal(action(2,"quadro_undo",{boardVer:r.boardVer-1}).status,409);
 assert.equal(action(2,"quadro_undo",{boardVer:r.boardVer}),null);assert.equal(r.board.length,2);
 assert.ok(r.board[0].rev>rev);assert.equal(action(2,"quadro_redo",{boardVer:r.boardVer}),null);assert.equal(r.board.length,1);
 assert.equal(action(2,"quadro_undo",{boardVer:r.boardVer}),null);
 assert.equal(action(1,"fluxo_editar",{...r.board.find(o=>o.id===id),texto:"Novo"}),null);assert.equal(boardHistoryState(r).redo,null);
 assert.equal(action(1,"quadro_undo",{boardVer:r.boardVer}),null);assert.equal(r.board.find(o=>o.id===id).texto,"A");
 assert.equal(action(1,"limpar_quadro",{}).status,403);
 for(let i=0;i<30;i++)assert.equal(action(1,"fluxo_editar",{...r.board.find(o=>o.id===id),texto:String(i)}),null);
 assert.ok(r.boardUndo.length<=20);
});

test("Whiteboard 03B.3: arquivo portátil e SVG sem conteúdo ativo",()=>{
 const vmCtx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),vmCtx);
 const api=vmCtx.window.ZenWhiteboard,room={board:[],boardVer:0};
 assert.equal(alterarQuadro(room,1,true,"fluxo_modelo",{itens:api.model("process")}),null);
 const [a,b]=room.board;assert.equal(alterarQuadro(room,1,true,"fluxo_estrutura",{op:"group",boardVer:room.boardVer,itens:[a,b].map(o=>({id:o.id,rev:o.rev}))}),null);
 assert.equal(alterarQuadro(room,1,true,"desenhar",{cor:"#123456",pontos:[[0,0],[.05,.05]]}),null);
 const archive=JSON.parse(JSON.stringify(api.toArchive(room.board))),target={board:[],boardVer:0};
 assert.ok(!JSON.stringify(archive).includes(a.id));assert.ok(!JSON.stringify(archive).includes('"autor"'));
 assert.equal(alterarQuadro(target,2,false,"quadro_importar",{arquivo:archive,boardVer:0}).status,403);
 assert.equal(alterarQuadro(target,2,true,"quadro_importar",{arquivo:archive,boardVer:0}),null);assert.equal(target.board.length,room.board.length);
 assert.ok(target.board.every(o=>o.autor===2&&!room.board.some(v=>v.id===o.id)));
 assert.equal(target.board[0].grupo,target.board[1].grupo);assert.notEqual(target.board[0].grupo,a.grupo);
 assert.ok(target.board.some(o=>o.tipo==="conector"&&o.de===target.board[0].id&&o.para===target.board[1].id));
 const bad=JSON.parse(JSON.stringify(archive));bad.itens.find(o=>o.tipo==="conector").de=999;
 assert.equal(alterarQuadro(target,2,true,"quadro_importar",{arquivo:bad,boardVer:target.boardVer}).status,400);assert.equal(target.board.length,room.board.length);
 assert.equal(alterarQuadro(target,2,true,"quadro_undo",{boardVer:target.boardVer}),null);assert.equal(target.board.length,0);
 const ctx={save(){},restore(){},measureText(s){return {width:s.length*5}}},shape={tipo:"processo",id:"x",x:.1,y:.1,w:.3,h:.3,cor:"#345fc9",texto:'<script>alert("x")</script>'},stroke={id:"s",pontos:[[0,0],[.05,.05]],cor:"#000000"};
 const svg=api.toSVG([shape,stroke],ctx);assert.ok(svg.includes("&lt;script&gt;"));assert.ok(!svg.includes("<script>"));assert.ok(svg.includes("<polyline"));assert.equal(api.eraseHit([shape],[.15,.15]).id,"x");assert.equal(api.eraseHit([stroke],[.025,.025]).id,"s");
});

test("Presenter: controle delegado, cache, revogação e instância",()=>{
 const r={host:1,presentes:new Map([[1,{id:1,instancia:"a"}],[2,{id:2,instancia:"b"}],[-3,{id:-3,instancia:"c",externo:true}]]),slides:["A","B"],slide:0};
 let n=0;const uuid=()=>String(++n),act=(u,a,d)=>alterarControlePresenter(r,u,u===1,a,{versao:presenterControl(r).versao,...d},uuid);
 assert.equal(act(2,"presenter_controle",{usuario:2}).status,403);
 assert.equal(act(1,"presenter_controle",{usuario:-3}).status,403);
 assert.equal(act(1,"presenter_controle",{usuario:2}),null);assert.equal(presenterControl(r).uid,2);
 assert.equal(act(1,"presenter_pagina_cache",{documento:null,pagina:0,indice:1}).status,403);
 assert.equal(act(2,"presenter_pagina_cache",{documento:null,pagina:0,indice:1}),null);assert.equal(r.slide,1);
 assert.equal(act(2,"presenter_pagina_cache",{documento:null,pagina:0,indice:0}).status,409);
 assert.equal(act(2,"presenter_controle",{usuario:1}),null);assert.equal(presenterControl(r).uid,1);
 const page={id:"old",nome:"a.pdf",total:2,indice:0,bytes:Buffer.from([1])};assert.equal(guardarPagina(r,"doc",page),true);trocarDocumento(r,"doc");r.apresentacao=page;r.slides=[];
 assert.equal(act(1,"presenter_controle",{usuario:2}),null);
 assert.equal(act(2,"presenter_pagina_cache",{documento:"doc",pagina:"old",indice:1}).status,409);
 assert.equal(act(2,"presenter_pagina_cache",{documento:"doc",pagina:"old",indice:0}),null);assert.notEqual(r.apresentacao.id,"old");
 r.presentes.set(2,{id:2,instancia:"nova"});assert.equal(presenterControl(r).uid,1);
 assert.equal(act(2,"presenter_pagina_cache",{documento:"doc",pagina:r.apresentacao.id,indice:0}).status,403);
});

test("Marcações em tela: sessão de captura, permissões, revisão e limpeza",()=>{
 const p={id:1},q={id:2},guest={id:-1,externo:true},r={host:1,tipo:"reuniao",presentes:new Map([[1,p],[2,q],[-1,guest]])};
 let n=0;const uuid=()=>String(++n),token="11111111-1111-4111-8111-111111111111";
 atualizarTela(r,p,{tela:true,telaAnotavel:true,telaCaptura:token},uuid);
 const first=estadoTela(r),act=(uid,a,d={})=>{const s=estadoTela(r);return alterarTela(r,uid,a,{tela:s.id,versao:s.versao,...d},uuid);};
 assert.ok(first.id);assert.equal(first.autor,1);assert.equal(first.liberado,false);
 const mark={tipo:"arrow",cor:"#ff3232",pontos:[[.2,.3],[.4,.5]]};
 assert.equal(act(2,"tela_marcar",mark).status,403);assert.equal(act(-1,"tela_marcar",mark).status,403);
 assert.equal(act(1,"tela_permissao",{valor:true}),null);assert.equal(act(2,"tela_marcar",mark),null);
 assert.equal(estadoTela(r).itens.length,1);assert.equal(estadoTela(r,estadoTela(r).versao).itens,undefined);
 assert.equal(act(1,"tela_desfazer").status,409);assert.equal(act(2,"tela_desfazer"),null);
 assert.equal(act(2,"tela_limpar").status,403);assert.equal(act(1,"tela_marcar",mark),null);
 assert.equal(act(1,"tela_marcar",{...mark,versao:first.versao}).status,409);
 atualizarTela(r,p,{tela:true,telaAnotavel:true,telaCaptura:token},uuid);assert.equal(estadoTela(r).id,first.id);
 atualizarTela(r,p,{tela:true,telaAnotavel:true,telaCaptura:"22222222-2222-4222-8222-222222222222"},uuid);
 assert.notEqual(estadoTela(r).id,first.id);assert.equal(estadoTela(r).itens.length,0);assert.equal(estadoTela(r).liberado,false);
 atualizarTela(r,p,{tela:false},uuid);assert.equal(estadoTela(r).id,null);
 atualizarTela(r,q,{tela:true,telaAnotavel:true,telaCaptura:token},uuid);assert.equal(estadoTela(r).autor,2);r.presentes.delete(2);assert.equal(estadoTela(r).id,null);
});
test("Marcações em tela: geometria sem barras de vídeo",()=>{
 const context={window:{},document:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-anotacoes.js","utf8"),context);
 const api=context.window.ZenScreenAnnotation,wide=api.fit(800,600,1920,1080),portrait=api.fit(800,600,1080,1920);
 assert.equal(wide.width,800);assert.equal(wide.height,450);assert.equal(wide.top,75);assert.equal(portrait.width,337.5);assert.equal(portrait.height,600);
 const p=api.point({left:30,top:40,width:wide.width,height:wide.height},430,265);assert.equal(p[0],.5);assert.equal(p[1],.5);
 assert.equal(api.fit(0,600,1920,1080),null);
});

test("Presenter: página inédita sob demanda, autorização, cancelamento e resposta",()=>{
 const r={host:1,presentes:new Map([[1,{id:1,instancia:"a"}],[2,{id:2,instancia:"b"}],[3,{id:3,instancia:"c"}]]),slides:[],slide:0};
 let n=0;const uuid=()=>String(++n),page={id:"old",nome:"a.pdf",total:3,indice:0,bytes:Buffer.from([1])};
 guardarPagina(r,"doc",page);trocarDocumento(r,"doc");r.apresentacao=page;
 const ctl=(uid,acao,d)=>alterarControlePresenter(r,uid,uid===1,acao,{versao:presenterControl(r).versao,...d},uuid);
 const act=(uid,acao,d)=>alterarPaginaSobDemanda(r,uid,uid===1,acao,{versao:presenterControl(r).versao,...d},uuid,v=>v.jpeg==="ok"?{nome:v.nome,total:v.total,indice:v.indice,bytes:Buffer.from([2])}:null);
 assert.equal(ctl(1,"presenter_controle",{usuario:2}),null);
 const wanted={documento:"doc",pagina:"old",indice:2};assert.equal(act(3,"presenter_pedir_pagina",wanted).status,403);
 assert.equal(act(2,"presenter_pedir_pagina",wanted),null);const p=presenterControl(r).pendente;assert.equal(p.indice,2);
 assert.equal(act(2,"presenter_pedir_pagina",wanted).status,409);
 const response={pedido:p.id,documento:"doc",nome:"a.pdf",total:3,indice:2,jpeg:"ok"};
 assert.equal(act(2,"presenter_entregar_pagina",response).status,403);
 assert.equal(act(1,"presenter_entregar_pagina",{...response,indice:1}).status,422);
 assert.equal(act(1,"presenter_entregar_pagina",response),null);assert.equal(r.apresentacao.indice,2);assert.equal(presenterControl(r).pendente,null);assert.equal(presenterControl(r).uid,2);
 assert.equal(act(1,"presenter_entregar_pagina",response).status,409);
 assert.equal(act(2,"presenter_pedir_pagina",{documento:"doc",pagina:r.apresentacao.id,indice:1}),null);
 const q=presenterControl(r).pendente;assert.equal(act(2,"presenter_cancelar_pagina",{pedido:q.id}),null);assert.equal(presenterControl(r).pendente,null);
 assert.equal(act(1,"presenter_entregar_pagina",{...response,pedido:q.id,indice:1}).status,409);
 assert.equal(act(2,"presenter_pedir_pagina",{documento:"doc",pagina:r.apresentacao.id,indice:1}),null);
 r.presentes.delete(1);assert.equal(presenterControl(r).pendente,null);assert.equal(act(2,"presenter_pedir_pagina",{documento:"doc",pagina:r.apresentacao.id,indice:1}).status,409);
});

test("Biblioteca: snapshots privados, acesso por setor, cópia e revogação",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const a=await s.criarConta("library-owner","Administracao",{superusuario:true}),b=await s.criarConta("library-peer","Administracao",{superusuario:true}),c=await s.criarConta("library-other","Administracao",{superusuario:true});
 for(const [uid,setor] of [[a,"ti"],[b,"ti"],[c,"financeiro"]])await s.banco.executar("INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET setor=excluded.setor,papel=excluded.papel",[uid,setor,"colaborador"]);
 const r={board:[],boardVer:0};assert.equal(alterarQuadro(r,a,true,"fluxo_criar",{tipo:"processo",x:.1,y:.1,w:.2,h:.2,cor:"#345fc9",texto:"Processo"}),null);
 const call=(uid,acao,d={},room=r,host=true)=>bibliotecaQuadro(s.banco,room,uid,host,acao,d);
 assert.equal((await call(b,"quadro_bib_listar",{},r,false)).status,403);
 assert.equal((await call(a,"quadro_bib_salvar",{titulo:"Teste",acesso:"privado",boardVer:0})).status,409);
 const saved=await call(a,"quadro_bib_salvar",{titulo:"Teste",acesso:"privado",boardVer:r.boardVer});assert.ok(saved.id);
 assert.equal((await call(a,"quadro_bib_listar")).registros.length,1);assert.equal((await call(b,"quadro_bib_listar")).registros.length,0);
 const target={board:[],boardVer:0};assert.equal((await call(b,"quadro_bib_abrir",{id:saved.id,boardVer:0,confirmar:true},target)).status,404);
 assert.equal((await call(a,"quadro_bib_acesso",{id:saved.id,acesso:"setor"})).atualizado,true);
 assert.equal((await call(b,"quadro_bib_listar")).registros.length,1);assert.equal((await call(c,"quadro_bib_listar")).registros.length,0);
 assert.equal((await call(b,"quadro_bib_excluir",{id:saved.id})).status,403);
 assert.equal((await call(b,"quadro_bib_abrir",{id:saved.id,boardVer:0},target)).status,400);
 assert.equal((await call(b,"quadro_bib_abrir",{id:saved.id,boardVer:0,confirmar:true},target)).aberto,true);
 assert.equal(target.board[0].autor,b);assert.notEqual(target.board[0].id,r.board[0].id);
 assert.equal((await call(a,"quadro_bib_acesso",{id:saved.id,acesso:"privado"})).atualizado,true);
 assert.equal((await call(b,"quadro_bib_abrir",{id:saved.id,boardVer:target.boardVer,confirmar:true},target)).status,404);
 assert.equal((await call(a,"quadro_bib_excluir",{id:saved.id})).excluido,true);assert.equal(target.board.length,1);
 const archive=arquivarQuadro(r.board);assert.ok(!JSON.stringify(archive).includes(r.board[0].id));assert.ok(!JSON.stringify(archive).includes('"autor"'));
 for(let i=0;i<20;i++)assert.ok((await call(a,"quadro_bib_salvar",{titulo:"Cópia "+i,acesso:"privado",boardVer:r.boardVer})).id);
 assert.equal((await call(a,"quadro_bib_salvar",{titulo:"Excesso",acesso:"privado",boardVer:r.boardVer})).status,409);
 assert.equal((await call(a,"quadro_bib_listar")).registros.length,20);
});

test("Biblioteca de apresentações: rascunho, autorização e abertura atômica",async()=>{
 const rows=[],profiles={1:{setor:"ti"},2:{setor:"ti"},3:{setor:"financeiro"}},db={
  um:async(sql,args)=>sql.startsWith("SELECT setor,papel")?profiles[args[0]]:sql.includes("FROM core_meet_deck_salvo a")?rows.find(x=>x.id===args[1]&&(x.owner_id===args[0]||!!args[3]&&x.setor===args[3]&&profiles[args[0]]?.setor===args[3])):sql.includes("core_corp_perfil")?profiles[args[0]]:undefined,
  consultar:async(sql,args)=>sql.includes("core_meet_deck_acesso")?[]:sql.includes("WHERE owner_id=")?rows.filter(x=>x.owner_id===args[0]):rows.filter(x=>x.setor===args[0]&&x.owner_id!==args[1]),
  executar:async(sql,args)=>{if(sql.startsWith("INSERT")){const [id,owner_id,slot,titulo,setor,conteudo,tamanho,paginas,criado]=args;rows.push({id,owner_id,slot,titulo,setor,conteudo,tamanho,paginas,criado});return {alterados:1};}if(sql.startsWith("UPDATE")){const x=rows.find(x=>x.id===args[1]&&x.owner_id===args[2]);if(x)x.setor=args[0];return {alterados:x?1:0};}return {alterados:0};}
 };
 let n=0;const uuid=()=> "00000000-0000-4000-8000-"+String(++n).padStart(12,"0"),room=uid=>({host:uid,presentes:new Map([[uid,{id:uid,instancia:"a"}]]),slides:[],slide:0});
 const a=room(1),b=room(2),c=room(3);
 const call=(r,acao,d={},host=true)=>bibliotecaDeck(db,r,r.host,host,acao,d,uuid,v=>v.jpeg==="ok"&&v.indice<v.total?{nome:v.nome,total:v.total,indice:v.indice,bytes:[1,2]}:null);
 assert.equal((await call(a,"deck_iniciar",{titulo:"X",total:31,acesso:"privado"})).status,400);
 const draft=await call(a,"deck_iniciar",{titulo:"X",total:2,acesso:"privado"});assert.ok(draft.id);
 assert.equal((await call(a,"deck_concluir",{id:draft.id})).status,409);
 assert.equal((await call(a,"deck_pagina",{id:draft.id,indice:1,jpeg:"ok"})).status,409);
 assert.equal((await call(a,"deck_pagina",{id:draft.id,indice:0,jpeg:"bad"})).status,422);
 assert.equal((await call(a,"deck_pagina",{id:draft.id,indice:0,jpeg:"ok"})).recebidas,1);
 assert.equal((await call(a,"deck_pagina",{id:draft.id,indice:1,jpeg:"ok"})).recebidas,2);
 const saved=await call(a,"deck_concluir",{id:draft.id});assert.ok(saved.id);assert.equal(a.deckDraft,null);
 assert.equal((await call(b,"deck_listar")).registros.length,0);assert.equal((await call(b,"deck_abrir",{id:saved.id,versao:0,confirmar:true})).status,404);
 assert.equal((await call(a,"deck_acesso",{id:saved.id,acesso:"setor"})).atualizado,true);
 assert.equal((await call(b,"deck_listar")).registros.length,1);assert.equal((await call(c,"deck_listar")).registros.length,0);
 assert.equal((await call(b,"deck_abrir",{id:saved.id,versao:0,confirmar:true})).aberto,true);
 assert.equal(b.biblioteca.get(b.anotDocumento).paginas.size,2);assert.equal(b.apresentacao.indice,0);
 assert.equal((await call(b,"deck_acesso",{id:saved.id,acesso:"privado"})).status,403);
 assert.equal((await call(a,"deck_acesso",{id:saved.id,acesso:"privado"})).atualizado,true);
 assert.equal((await call(b,"deck_abrir",{id:saved.id,versao:presenterControl(b).versao,confirmar:true})).status,404);
 assert.equal(b.biblioteca.get(b.anotDocumento).paginas.size,2);
 const partial=await call(a,"deck_iniciar",{titulo:"Rascunho",total:1,acesso:"privado"});assert.ok(partial.id);a.deckDraft.expira=Date.now()-1;
 assert.equal((await call(a,"deck_pagina",{id:partial.id,indice:0,jpeg:"ok"})).status,409);assert.equal(a.deckDraft,null);
 const next=await call(a,"deck_iniciar",{titulo:"Cancelar",total:1,acesso:"privado"});assert.ok(next.id);assert.equal((await call(a,"deck_cancelar",{id:next.id})).cancelado,true);assert.equal(a.deckDraft,null);
});

test("Biblioteca central: compartilhamento individual independente, revogação e isolamento",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const a=await s.criarConta("acl-owner","Administracao",{superusuario:true}),b=await s.criarConta("acl-recipient","Administracao",{superusuario:true}),c=await s.criarConta("acl-other","Administracao",{superusuario:true});
 for(const [uid,setor] of [[a,"ti"],[b,"financeiro"],[c,"financeiro"]])await s.banco.executar("INSERT INTO core_corp_perfil(usuario_id,setor,papel) VALUES (?,?,?) ON CONFLICT(usuario_id) DO UPDATE SET setor=excluded.setor,papel=excluded.papel",[uid,setor,"colaborador"]);
 const r={board:[],boardVer:0};assert.equal(alterarQuadro(r,a,true,"fluxo_criar",{tipo:"processo",x:.1,y:.1,w:.2,h:.2,cor:"#345fc9",texto:"Confidencial"}),null);
 const saved=await bibliotecaQuadro(s.banco,r,a,true,"quadro_bib_salvar",{titulo:"Quadro ACL",acesso:"privado",boardVer:r.boardVer});assert.ok(saved.id);
 const owner=s.navegador(),recipient=s.navegador(),other=s.navegador();await owner.entrar("acl-owner");await recipient.entrar("acl-recipient");await other.entrar("acl-other");
 const url="/chat/reunioes/biblioteca/";assert.match((await owner.get(url)).texto,/Quadro ACL/);assert.doesNotMatch((await recipient.get(url)).texto,/Quadro ACL/);
 assert.equal((await recipient.post(url+"quadro/",{id:saved.id,acao:"conceder",usuario:String(c)})).status,404);
 assert.equal((await owner.post(url+"quadro/",{id:saved.id,acao:"conceder",usuario:String(b)})).status,303);
 assert.match((await recipient.get(url)).texto,/Quadro ACL/);assert.doesNotMatch((await other.get(url)).texto,/Quadro ACL/);
 const list=await bibliotecaQuadro(s.banco,{board:[],boardVer:0},b,true,"quadro_bib_listar",{});assert.equal(list.registros[0].individual,true);
 const target={board:[],boardVer:0};assert.equal((await bibliotecaQuadro(s.banco,target,b,true,"quadro_bib_abrir",{id:saved.id,boardVer:0,confirmar:true})).aberto,true);
 assert.equal((await owner.post(url+"quadro/",{id:saved.id,acao:"setor",acesso:"privado"})).status,303);assert.match((await recipient.get(url)).texto,/Quadro ACL/);
 assert.equal((await owner.post(url+"quadro/",{id:saved.id,acao:"revogar",usuario:String(b)})).status,303);assert.doesNotMatch((await recipient.get(url)).texto,/Quadro ACL/);assert.equal(target.board.length,1);
 assert.equal((await gerirBibliotecaCentral(s.banco,b,"quadro",{id:saved.id,acao:"excluir"})).status,404);
 const d=await listarBibliotecaCentral(s.banco,a);assert.equal(d.grupos[0].itens[0].acessos.length,0);
});
test("Biblioteca central: mescla permissões sem duplicar entradas",()=>{
 const a={id:"a"},b={id:"b"},c={id:"c"};
 const list=combinarBiblioteca([a],[b],[b,c]);assert.equal(list.length,3);assert.equal(list[0].proprio,true);assert.equal(list[1].porSetor,true);assert.equal(list[1].individual,true);assert.equal(list[2].individual,true);
});

test("HTTP: Google Picker opt-in restrito ao organizador interno",async t=>{
 const google={clientId:"1234567890-test.apps.googleusercontent.com",apiKey:"AIza"+"x".repeat(35),appId:"1234567890"};
 const s=await subir({config:{meetGooglePicker:google}});t.after(()=>s.encerrar());
 await s.criarConta("picker-host","Administracao",{superusuario:true});const id=await s.criarConta("picker-member","Administracao",{superusuario:true});
 const a=s.navegador(),b=s.navegador();await a.entrar("picker-host");await b.entrar("picker-member");
 assert.equal((await a.get("/chat/reunioes/")).status,200);assert.equal((await b.get("/chat/reunioes/")).status,200);
 const nova=await a.post("/chat/reunioes/nova/",{titulo:"Picker teste",convidados:String(id),modo:"agora"});assert.equal(nova.status,303);
 const hostPage=await a.get(nova.local),memberPage=await b.get(nova.local);
 assert.equal(hostPage.status,200);assert.equal(memberPage.status,200);
 assert.match(hostPage.texto,/data-google-picker data-client-id=/);assert.match(hostPage.texto,/meet-google-picker\.js/);
 assert.doesNotMatch(memberPage.texto,/data-google-picker data-client-id=/);assert.doesNotMatch(memberPage.texto,/meet-google-picker\.js/);
});

test("Originais: versões, integridade, ACL e upload autenticado",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const owner=await s.criarConta("original-owner","Administracao",{superusuario:true}),recipient=await s.criarConta("original-peer","Administracao",{superusuario:true});
 const pdf=Buffer.from("%PDF-1.7\nmaterial de teste\n%%EOF\n");
 assert.equal(validarOriginal("teste.exe",pdf),null);assert.equal(validarOriginal("../teste.pdf",pdf),null);assert.equal(validarOriginal("teste.pdf",Buffer.from("bad")),null);
 assert.equal(validarOriginal("teste.pdf",pdf).ext,"pdf");
 const a=s.navegador(),b=s.navegador();await a.entrar("original-owner");await b.entrar("original-peer");
 const base="/chat/reunioes/biblioteca/",url=base+"original/";await a.get(base);await b.get(base);
 const send=(nav,path,version,csrf=true)=>nav.pedir(path,{metodo:"POST",corpo:pdf,cabecalhos:{"content-type":"application/octet-stream","x-csrf-token":csrf?nav.csrf:"invalid","x-requested-with":"fetch","x-zen-filename":"teste.pdf","x-zen-version":String(version||"")}});
 assert.equal((await send(a,url+"enviar/",null,false)).status,403);
 const upload=await send(a,url+"enviar/");assert.equal(upload.status,201,upload.texto);const id=JSON.parse(upload.texto).id;
 assert.match((await a.get(base)).texto,/teste.pdf/);assert.doesNotMatch((await b.get(base)).texto,/teste.pdf/);
 const download=url+id+"/1/baixar/";assert.equal((await b.get(download)).status,404);
 const got=await a.get(download);assert.equal(got.status,200);assert.equal(got.texto,pdf.toString());assert.match(got.cabecalhos.get("content-disposition"),/attachment/);
 assert.equal((await send(b,url+id+"/versao/",1)).status,404);
 assert.equal((await send(a,url+id+"/versao/",1)).status,201);
 assert.equal((await send(a,url+id+"/versao/",1)).status,409);
 assert.equal((await send(a,url+id+"/versao/",2)).status,201);
 assert.equal((await send(a,url+id+"/versao/",3)).status,409);
 assert.equal((await a.post(base+"original/",{id,acao:"conceder",usuario:String(recipient)})).status,303);
 assert.equal((await b.get(download)).status,200);assert.equal((await b.get(url+id+"/3/baixar/")).status,200);
 assert.equal((await a.post(base+"original/",{id,acao:"revogar",usuario:String(recipient)})).status,303);
 assert.equal((await b.get(download)).status,404);
 assert.equal((await s.banco.executar("UPDATE core_meet_original_versao SET hash=? WHERE item_id=? AND versao=1",["0".repeat(64),id])).alterados,1);
 assert.equal((await a.get(download)).status,409);
 assert.equal((await a.post(base+"original/",{id,acao:"excluir"})).status,303);
 assert.equal((await a.get(download)).status,404);
 assert.equal((await s.banco.consultar("SELECT item_id FROM core_meet_original_versao WHERE item_id=?",[id])).length,0);
 assert.equal((await salvarOriginal(s.banco,owner,"teste.pdf",pdf,{sessaoHash:"revogada"})).status,403);
 for(let i=0;i<3;i++)assert.ok((await salvarOriginal(s.banco,owner,"teste.pdf",pdf)).id);
 assert.equal((await salvarOriginal(s.banco,owner,"teste.pdf",pdf)).status,409);
 assert.equal((await baixarOriginal(s.banco,recipient,id,1)).status,404);
});

test("Segurança Meetings: presença por sessão e revalidação sem remover nova conexão",async()=>{
 const p={sessaoHash:"a",id:1,externo:false},q={sessaoHash:"b",id:2,externo:false},g={sessaoHash:"c",id:-1,externo:true},m={sessaoHash:"d",id:3,externo:false};
 assert.equal(mesmaSessao(p,{sessao:{idHash:"a"}}),true);assert.equal(mesmaSessao(p,{sessao:{idHash:"b"}}),false);assert.equal(mesmaSessao(p,{}),false);
 const r={presentes:new Map([[1,p],[2,q],[-1,g],[3,m]])},salas=new Map([["x",r]]);
 const db={consultar:async()=>[{id_hash:"a",usuario_id:1,is_active:1,senha_provisoria:0},{id_hash:"b",usuario_id:2,is_active:0},{id_hash:"c",usuario_id:null},{id_hash:"d",usuario_id:9,is_active:1}]};
 await revalidarPresencas(db,salas,"now",(room,id)=>room.presentes.delete(id));
 assert.equal(r.presentes.has(1),true);assert.equal(r.presentes.has(2),false);assert.equal(r.presentes.has(-1),true);assert.equal(r.presentes.has(3),false);
 const next={sessaoHash:"e",id:1};await revalidarPresencas({consultar:async()=>{r.presentes.set(1,next);return [];}},salas,"now",(room,id)=>room.presentes.delete(id));
 assert.equal(r.presentes.get(1),next);assert.equal(r.presentes.has(-1),false);
 const guest={sessaoHash:"guest",id:-2,externo:true};r.presentes.set(-2,guest);await revalidarPresencas({consultar:async()=>[{id_hash:"guest",usuario_id:42,is_active:1}]},salas,"now",(room,id)=>room.presentes.delete(id));assert.equal(r.presentes.has(-2),false,"Sessão externa deve permanecer anônima");
});
test("Segurança Meetings: sinalização tipada e limites de fila",()=>{
 assert.equal(validarSinal({tipo:"offer",sdp:5}),null);assert.equal(validarSinal({tipo:"offer",sdp:"v=0"+"x".repeat(48000)}),null);
 assert.equal(validarSinal({tipo:"ice",candidate:{candidate:"x",sdpMLineIndex:-1}}),null);
 assert.deepEqual(validarSinal({tipo:"restart",extra:"ignorar"}),{tipo:"restart"});
 assert.deepEqual(validarSinal({tipo:"answer",sdp:"v=0\r\n",extra:"ignorar"}),{tipo:"answer",sdp:"v=0\r\n"});
 const p={id:1,instancia:"a"},q={fila:[]},signal={tipo:"restart"};
 for(let i=0;i<128;i++)assert.equal(enfileirarSinal(p,q,signal,0),true);assert.equal(enfileirarSinal(p,q,signal,0),false);
 q.fila=[];p.signalBudget={start:0,count:300};assert.equal(enfileirarSinal(p,q,signal,9999),false);assert.equal(enfileirarSinal(p,q,signal,10000),true);
});

test("Originais: pacote OOXML com CRC, limites e entradas recusadas",()=>{
 function zip(entries){
  const locals=[],central=[];let offset=0;
  for(const [name,content] of entries){const n=Buffer.from(name),b=Buffer.from(content),crc=crc32(b),l=Buffer.alloc(30),h=Buffer.alloc(46);
   l.writeUInt32LE(0x04034b50);l.writeUInt16LE(20,4);l.writeUInt32LE(crc,14);l.writeUInt32LE(b.length,18);l.writeUInt32LE(b.length,22);l.writeUInt16LE(n.length,26);
   h.writeUInt32LE(0x02014b50);h.writeUInt16LE(20,4);h.writeUInt16LE(20,6);h.writeUInt32LE(crc,16);h.writeUInt32LE(b.length,20);h.writeUInt32LE(b.length,24);h.writeUInt16LE(n.length,28);h.writeUInt32LE(offset,42);
   locals.push(l,n,b);central.push(h,n);offset+=30+n.length+b.length;
  }
  const directory=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);return Buffer.concat([...locals,directory,end]);
 }
 const entries=[["[Content_Types].xml","<Types/>"],["word/document.xml","<document/>"]],valid=zip(entries);
 assert.equal(validarOriginal("teste.docx",valid).ext,"docx");
 assert.equal(validarOriginal("teste.xlsx",valid),null);
 assert.equal(validarOriginal("teste.docx",zip([...entries,["word/vbaProject.bin","x"]])),null);
 assert.equal(validarOriginal("teste.docx",zip([...entries,["WORD/DOCUMENT.XML","x"]])),null);
 assert.equal(validarOriginal("teste.docx",zip([...entries,["../outside","x"]])),null);
 assert.equal(validarOriginal("teste.docx",zip([["[Content_Types].xml","<Types>macroEnabled</Types>"],entries[1]])),null);
 const bad=Buffer.from(valid);bad[30+Buffer.byteLength(entries[0][0])]^=1;assert.equal(validarOriginal("teste.docx",bad),null);
 assert.equal(validarOriginal("x\u202egnp.pdf",Buffer.from("%PDF-1.7\n%%EOF")),null);
});
test("Meet audit: registro limitado, sem conteúdo e acesso administrativo",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 const admin=await s.criarConta("audit-admin","Administracao",{superusuario:true}),member=await s.criarConta("audit-member","Administracao",{superusuario:false});
 const log=criarAuditoriaMeet(s.banco);
 assert.equal(await log({ator:admin,evento:"original_upload",tipo:"original",alvo:"secret-token",status:201}),true);
 assert.equal(await log({ator:admin,evento:"inventado",tipo:"original",status:200}),false);
 assert.equal(await log({ator:member,evento:"original_download",tipo:"original",status:404}),true);
 assert.equal(await log({ator:member,evento:"original_download",tipo:"original",status:404}),false);
 const rows=await listarAuditoriaMeet(s.banco);assert.equal(rows.length,2);assert.ok(rows.every(x=>x.alvo===null));assert.doesNotMatch(JSON.stringify(rows),/secret-token/);
 const a=s.navegador(),b=s.navegador();await a.entrar("audit-admin");await b.entrar("audit-member");
 const url="/chat/reunioes/biblioteca/auditoria/";const page=await a.get(url);assert.equal(page.status,200);assert.match(page.texto,/original_upload/);assert.equal((await b.get(url)).status,404);
});

test("Criptografia: chave independente, adulteração, vínculo à versão e rotação",()=>{
 const a=randomBytes(32).toString("base64url"),b=randomBytes(32).toString("base64url");
 const env={MEET_FILE_KEYS_JSON:JSON.stringify({v1:a,v2:b}),MEET_FILE_ACTIVE_KEY:"v1"},ring=configurarChavesMeet(env),next=configurarChavesMeet({...env,MEET_FILE_ACTIVE_KEY:"v2"});
 assert.equal(configurarChavesMeet({}),null);assert.throws(()=>configurarChavesMeet({...env,MFA_KEY:a}));assert.throws(()=>configurarChavesMeet({...env,MEET_FILE_ACTIVE_KEY:"missing"}));
 const plain=Buffer.from("dados de teste"),hash=createHash("sha256").update(plain).digest("hex"),id="11111111-1111-4111-8111-111111111111",out=cifrarOriginal(plain,id,1,ring);
 const row={chave_id:out.keyId,conteudo:out.conteudo,tamanho:plain.length,hash};
 assert.equal(out.conteudo.length,plain.length+28);assert.notDeepEqual(out.conteudo,cifrarOriginal(plain,id,1,ring).conteudo);
 assert.deepEqual(decifrarOriginal(row,id,1,next),plain);assert.throws(()=>decifrarOriginal(row,id,2,next));assert.throws(()=>decifrarOriginal(row,id+"x",1,next));assert.throws(()=>decifrarOriginal(row,id,1,null));
 const tampered=Buffer.from(out.conteudo);tampered[28]^=1;assert.throws(()=>decifrarOriginal({...row,conteudo:tampered},id,1,next));
 assert.throws(()=>decifrarOriginal({...row,hash:"0".repeat(64)},id,1,next));
 assert.throws(()=>decifrarOriginal({...row,chave_id:null,conteudo:plain},id,1,next));
 assert.deepEqual(decifrarOriginal({...row,chave_id:null,conteudo:plain},id,1,next,{permitirLegado:true}),plain);
});
test("Criptografia: legado, manutenção explícita, upload e download",async t=>{
 const s=await subir();t.after(()=>s.encerrar());const uid=await s.criarConta("crypto-owner","Administracao",{superusuario:true});
 const p=Buffer.from("%PDF-1.7\nficcional\n%%EOF\n"),ring=configurarChavesMeet({MEET_FILE_KEYS_JSON:JSON.stringify({k1:randomBytes(32).toString("base64url")}),MEET_FILE_ACTIVE_KEY:"k1"});
 const old=await salvarOriginal(s.banco,uid,"legado.pdf",p),fresh=await salvarOriginal(s.banco,uid,"cifrado.pdf",p,{ring});
 assert.ok(old.id);assert.ok(fresh.id);
 assert.equal((await baixarOriginal(s.banco,uid,old.id,1,{ring})).status,409);
 assert.deepEqual((await baixarOriginal(s.banco,uid,fresh.id,1,{ring})).bytes,p);
 const raw=await s.banco.um("SELECT conteudo,chave_id FROM core_meet_original_versao WHERE item_id=?",[fresh.id]);assert.equal(raw.chave_id,"k1");assert.notDeepEqual(Buffer.from(raw.conteudo),p);
 assert.deepEqual(await revisarCifrasMeet(s.banco,ring),{verificados:2,pendentesOuConvertidos:1,aplicado:false});
 assert.equal((await baixarOriginal(s.banco,uid,old.id,1,{ring})).status,409);
 assert.equal((await revisarCifrasMeet(s.banco,ring,{aplicar:true})).pendentesOuConvertidos,1);
 assert.deepEqual((await baixarOriginal(s.banco,uid,old.id,1,{ring})).bytes,p);
 assert.equal((await revisarCifrasMeet(s.banco,ring)).pendentesOuConvertidos,0);
});

test("Recuperação SQLite: snapshot consistente, restauração isolada e sem sobrescrita",t=>{
 const root=mkdtempSync(path.join(os.tmpdir(),"zen-meet-backup-test-"));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const source=path.join(root,"source.sqlite3"),dest=path.join(root,"backup"),restored=path.join(root,"restore");
 const db=new DatabaseSync(source);t.after(()=>db.close());
 db.exec("PRAGMA journal_mode=WAL; CREATE TABLE ficticio (id integer, valor text); INSERT INTO ficticio VALUES(1,'material ficticio');");
 const run=(a,b)=>execFileSync(process.execPath,["scripts/meet-backup-sqlite.mjs",a,b],{stdio:"pipe"});
 run(source,dest);
 db.exec("INSERT INTO ficticio VALUES(2,'alteracao posterior');");
 run(path.join(dest,"snapshot.sqlite3"),restored);
 const copy=new DatabaseSync(path.join(restored,"snapshot.sqlite3"),{readOnly:true});
 try{assert.equal(copy.prepare("SELECT COUNT(*) AS n FROM ficticio").get().n,1);assert.equal(copy.prepare("SELECT valor FROM ficticio").get().valor,"material ficticio");}
 finally{copy.close();}
 assert.throws(()=>run(source,dest));assert.equal(db.prepare("SELECT COUNT(*) AS n FROM ficticio").get().n,2);
});

test("04B: sincronização do chat, snapshots atrasados, contadores RTP e cadência",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-core.js","utf8"),context);const core=context.window.ZenMeetCore;
 const previous={chatVer:4,chatReuniao:[{id:"a"}]};
 assert.equal(core.mergeChat(previous,{chatVer:4}).chatReuniao[0].id,"a");
 assert.equal(core.mergeChat(previous,{chatVer:3,chatReuniao:[]}).chatVer,4);
 assert.equal(core.mergeChat(previous,{chatVer:5,chatReuniao:[{id:"b"}]}).chatReuniao[0].id,"b");
 assert.equal(core.mergeChat(null,{chatVer:0,chatReuniao:[]}).chatReuniao.length,0);
 assert.equal(core.frameDue(-Infinity,0),true);assert.equal(core.frameDue(0,16),false);assert.equal(core.frameDue(0,50),true);
 const old=new Map([["dead",{received:10,lost:1}],["live",{received:100,lost:0}]]);
 const delta=core.countersDelta(old,[{id:"live",packetsReceived:190,packetsLost:10}]);
 assert.equal(delta.counters.size,1);assert.equal(delta.counters.has("dead"),false);assert.equal(delta.loss,10);
});
test("HTTP 04B: chat inalterado omitido e atualização completa compatível",async t=>{
 const s=await subir();t.after(()=>s.encerrar());await s.criarConta("perf-host","Administracao",{superusuario:true});const id=await s.criarConta("perf-peer","Administracao",{superusuario:true});
 const a=s.navegador(),b=s.navegador();await a.entrar("perf-host");await b.entrar("perf-peer");await a.get("/chat/reunioes/");await b.get("/chat/reunioes/");
 const created=await a.post("/chat/reunioes/nova/",{titulo:"Desempenho",convidados:String(id),modo:"agora"});assert.equal(created.status,303);const path=created.local;await a.get(path);await b.get(path);
 const act=(nav,acao,dados={},instancia="")=>nav.post(path+"acao/",{acao,dados:JSON.stringify(dados),instancia});
 const ja=JSON.parse((await act(a,"entrar")).texto),jb=JSON.parse((await act(b,"entrar")).texto);assert.equal(ja.chatVer,0);assert.deepEqual(ja.chatReuniao,[]);
 const idle=JSON.parse((await act(a,"poll",{chatVer:0},ja.instancia)).texto);assert.equal(Object.hasOwn(idle,"chatReuniao"),false);
 const sent=await act(b,"chat_reuniao",{texto:"Mensagem fictícia"},jb.instancia);assert.equal(sent.status,200,sent.texto);
 const updated=JSON.parse((await act(a,"poll",{chatVer:0},ja.instancia)).texto);assert.equal(updated.chatVer,1);assert.equal(updated.chatReuniao[0].texto,"Mensagem fictícia");
 const next=JSON.parse((await act(a,"poll",{chatVer:1},ja.instancia)).texto);assert.equal(Object.hasOwn(next,"chatReuniao"),false);
 const legacy=JSON.parse((await act(a,"poll",{},ja.instancia)).texto);assert.equal(legacy.chatReuniao.length,1);
});

test("04B.2: adaptação com histerese, teto manual e amostra ausente",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-core.js","utf8"),context);const k=context.window.ZenMeetCore;
 let s=k.adaptiveState("fullhd");
 for(let t=0;t<=6000;t+=1500)s=k.adaptiveStep(s,"fullhd","poor",t);
 assert.equal(s.quality,"high");assert.equal(s.changed,6000);
 for(let t=7500;t<=13500;t+=1500)s=k.adaptiveStep(s,"fullhd","poor",t);
 assert.equal(s.quality,"high");
 s=k.adaptiveStep(s,"fullhd","poor",16500);assert.equal(s.quality,"balanced");
 for(let t=18000;t<=39000;t+=1500)s=k.adaptiveStep(s,"fullhd","good",t);
 assert.equal(s.quality,"high");
 s=k.adaptiveStep(s,"fullhd","unknown",40000);assert.equal(s.goodSince,null);
 assert.equal(k.adaptiveStep(s,"balanced","good",42000).quality,"balanced");
 let p=k.adaptiveState("economy");for(let t=0;t<=30000;t+=1500)p=k.adaptiveStep(p,"economy","poor",t);assert.equal(p.quality,"economy");
 assert.equal(k.cameraConstraints("high","fullhd").height.max,720);assert.equal(k.cameraConstraints("fullhd","fullhd").height.max,undefined);
 assert.equal(k.preferences({adaptive:false}).adaptive,false);
});
test("04B.2: bitrate de saída, limitação e sinais desconhecidos",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-core.js","utf8"),context);const k=context.window.ZenMeetCore;
 const first=[{type:"outbound-rtp",kind:"video",id:"v",bytesSent:1000,timestamp:1000,qualityLimitationReason:"none",remoteId:"r"}];
 const a=k.outgoingVideo(null,first);assert.equal(a.grade,"unknown");assert.equal(a.bps,null);
 const next=[{...first[0],bytesSent:126000,timestamp:2000},{type:"remote-inbound-rtp",id:"r",fractionLost:.01,roundTripTime:.1}];
 const b=k.outgoingVideo(a.counters,next);assert.equal(b.bps,1000000);assert.equal(b.grade,"good");
 assert.equal(k.outgoingVideo(a.counters,[{...next[0],qualityLimitationReason:"cpu"},next[1]]).grade,"poor");
 assert.equal(k.outgoingVideo(a.counters,[next[0]]).grade,"unknown");
 assert.equal(k.outgoingVideo(a.counters,[next[0],{...next[1],fractionLost:.1}]).grade,"poor");
 assert.equal(k.outgoingVideo(b.counters,next).grade,"unknown");
});

test("04B.3: reservas concorrentes, limites globais e liberação",()=>{
 const salas=new Map(),cap=criarCapacidadeMeet(salas,{maxSalas:2,maxPresentes:2});
 assert.equal(cap.reservar("a",1),true);assert.equal(cap.reservar("b",2),true);assert.equal(cap.reservar("c",3),false);
 salas.set("a",{host:1,inicio:0,presentes:new Map([[1,{fila:[]}],[2,{fila:[]}]]),board:[]});cap.liberar("a");
 assert.equal(cap.vagasSala(),false);assert.equal(cap.vagaPresenca(),false);assert.equal(cap.estado().presentes,2);
 cap.liberar("b");assert.equal(cap.vagasSala(),true);salas.get("a").presentes.delete(2);assert.equal(cap.vagaPresenca(),true);
 salas.delete("a");assert.equal(cap.estado().residentes,0);assert.equal(cap.estado().cacheBytes,0);
 const p={id:1,instancia:"x"},q={fila:[]},other={id:2,instancia:"y"};
 assert.equal(enfileirarSinal(p,q,{tipo:"restart"},0),true);assert.equal(enfileirarSinal(other,q,{tipo:"restart"},0),true);assert.ok(q.filaBytes>0);
 removerSinaisDe(q,1);assert.equal(q.fila.length,1);assert.equal(q.filaBytes,JSON.stringify(q.fila[0]).length*2);assert.equal(drenarSinais(q).length,1);assert.equal(q.filaBytes,0);
});
test("HTTP 04B.3: duas salas, teto global, vagas recuperadas e métricas restritas",async t=>{
 const s=await subir({config:{meetMaxRooms:2,meetMaxParticipants:2}});t.after(()=>s.encerrar());
 const names=["capacity-a","capacity-b","capacity-c"];const ids=[];
 for(const name of names)ids.push(await s.criarConta(name,"Administracao",{superusuario:true}));
 await s.criarConta("capacity-member","Administracao",{superusuario:false});
 const navs=names.map(()=>s.navegador());for(let i=0;i<names.length;i++){await navs[i].entrar(names[i]);await navs[i].get("/chat/reunioes/");}
 const [a,b,c]=navs,base="/chat/reunioes/",newRoom=(nav,title,convidados=[])=>nav.post(base+"nova/",{titulo:title,modo:"agora",convidados});
 const r1=await newRoom(a,"Capacidade A",[ids[1],ids[2]]),r2=await newRoom(b,"Capacidade B",[ids[2]]);
 assert.equal(r1.status,303);assert.equal(r2.status,303);assert.equal((await newRoom(c,"Capacidade C")).status,429);
 const inicio=new Date(Date.now()+3600000-10800000).toISOString().slice(0,16);
 assert.equal((await c.post(base+"nova/",{titulo:"Agendada capacidade",modo:"agendar",inicio,duracao:"30"})).status,303);
 const agendada=await s.banco.um("SELECT id FROM core_meet_agenda WHERE titulo=?",["Agendada capacidade"]);
 assert.ok(agendada.id);assert.equal((await c.get(base+agendada.id+"/")).status,429);
 assert.equal((await c.post(base+"cancelar/",{sala:agendada.id})).status,303);
 assert.equal(Number((await s.banco.um("SELECT encerrada FROM core_meet_agenda WHERE id=?",[agendada.id])).encerrada),1);
 const act=(nav,room,acao,instancia="",dados={})=>nav.post(room+"acao/",{acao,instancia,dados:JSON.stringify(dados)});
 await a.get(r1.local);await b.get(r2.local);await c.get(r2.local);
 const ja=JSON.parse((await act(a,r1.local,"entrar")).texto),jb=JSON.parse((await act(b,r2.local,"entrar")).texto);
 assert.ok(ja.instancia);assert.ok(jb.instancia);assert.equal((await act(c,r2.local,"entrar")).status,429);
 const snapshot=JSON.parse((await a.get(base+"desempenho/")).texto);assert.equal(snapshot.presentes,2);assert.equal(snapshot.residentes,2);assert.equal(snapshot.reservadas,0);assert.equal(snapshot.limites.presentes,2);assert.ok(snapshot.processo.rss>0);
 for(let i=0;i<3;i++){
  const responses=await Promise.all([act(a,r1.local,"poll",ja.instancia,{chatVer:0,boardVer:0}),act(b,r2.local,"poll",jb.instancia,{chatVer:0,boardVer:0})]);
  for(const response of responses){assert.equal(response.status,200);assert.equal(JSON.parse(response.texto).participantes.length,1);}
 }
 const member=s.navegador();await member.entrar("capacity-member");assert.equal((await member.get(base+"desempenho/")).status,404);
 assert.equal((await act(a,r1.local,"sair",ja.instancia)).status,204);
 const jc=await act(c,r2.local,"entrar");assert.equal(jc.status,200,jc.texto);
 assert.equal((await act(b,r2.local,"encerrar",jb.instancia)).status,204);
 assert.equal((await newRoom(c,"Capacidade C após encerramento")).status,303);
});

test("04C.1: app shell, carregamento real e contratos de drawer",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8"),css=readFileSync("frontend/static/css/meet-theme.css","utf8");
 assert.match(html,/data-meet-ux="quiet-stage"/);assert.match(html,/data-device-skeleton aria-hidden="true" hidden/);
 assert.match(html,/id="meet-people-drawer"/);assert.match(html,/id="meet-device-drawer"/);assert.match(html,/aria-controls="meet-people-drawer"/);
 assert.match(html,/data-join aria-busy="false"/);assert.match(js,/joinButton.setAttribute\("aria-busy","true"\)/);assert.match(js,/joinButton.setAttribute\("aria-busy","false"\)/);
 assert.match(js,/function closeSidePanel/);assert.match(js,/drawerTrigger\(action\)\?\.focus\(\)/);assert.match(js,/focusin/);
 assert.match(css,/--mt-space-6:32px/);assert.match(css,/--mt-control-size:44px/);assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/meet-side-expanded/);
});

test("04C.2: contratos do Presenter, estados e navegação por teclado",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8"),css=readFileSync("frontend/static/css/presenter-studio.css","utf8");
 for(const id of ["presenter-import","presenter-library","presenter-notes"]){assert.ok(html.includes('id="'+id+'"'));assert.ok(html.includes('aria-controls="'+id+'"'));}
 for(const key of ["data-present-notes-close","data-local-library-empty","data-deck-skeleton","data-present-next-empty","data-present-feedback"])assert.ok(html.includes(key));
 assert.match(readFileSync("frontend/static/js/meet-presenter-panels.js","utf8"),/function setPresenterPanel/);assert.match(js,/presenterReturnFocus\(presenterOpen\[0\]\)/);assert.match(js,/list.setAttribute\("aria-busy","true"\)/);assert.match(js,/b.setAttribute\("aria-busy","false"\)/);assert.match(css,/@container \(min-width: 760px\)/);assert.match(css,/presenter-tool-heading/);
});

test("04C.2: abertura exclusiva dos três painéis e atributos sincronizados",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-presenter-panels.js","utf8"),context);
 const nodes=new Map();let focused="",fits=0;
 for(const sel of ["[data-studio-import]","[data-present-library]","[data-present-notes]","[data-import-toggle]","[data-present-library-toggle][aria-controls]","[data-present-notes-toggle]",".studio-options>summary"]){
  nodes.set(sel,{hidden:true,attrs:{},setAttribute(k,v){this.attrs[k]=v;},querySelector(){return {focus(){focused=sel;}};},focus(){focused=sel;}});
 }
 const $=s=>nodes.get(s);
 const api=context.window.ZenMeetPresenterPanels.create({root:{querySelector:$},invalidate:()=>{},scheduleFit:()=>fits++});
 api.setPresenterPanel("import",{focus:true});assert.equal(focused,"[data-studio-import]");assert.equal($("[data-studio-import]").hidden,false);
 api.setPresenterPanel("notes",{focus:true});assert.equal($("[data-studio-import]").hidden,true);assert.equal($("[data-present-notes]").hidden,false);assert.equal($("[data-import-toggle]").attrs["aria-expanded"],"false");assert.equal($("[data-present-notes-toggle]").attrs["aria-expanded"],"true");
 api.setPresenterPanel("library",{focus:true});assert.equal($("[data-present-notes]").hidden,true);assert.equal($("[data-present-library]").hidden,false);assert.equal($("[data-present-library-toggle][aria-controls]").attrs["aria-pressed"],"true");
 api.setPresenterPanel(null);assert.equal($("[data-present-library]").hidden,true);api.presenterReturnFocus("notes");assert.equal(focused,".studio-options>summary");assert.equal(fits,4);
});

test("04C.3: contratos do Whiteboard — canvas, ferramentas, propriedades e estados",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8"),css=readFileSync("frontend/static/css/whiteboard.css","utf8");
 assert.match(html,/aria-controls="whiteboard-inspector" aria-expanded="false"/);
 assert.match(html,/id="whiteboard-inspector"/);assert.match(html,/data-board-inspector-close/);
 assert.match(html,/class="whiteboard-workspace"/);assert.match(html,/data-board-edit-fields hidden/);
 assert.match(html,/data-board-library-skeleton aria-hidden="true" hidden/);
 for(const key of ["data-board-tool","data-board-quick","data-board-object","data-board-save","data-board-delete","data-board-model","data-board-export-svg","data-board-save-file","data-board-open-file","data-board-export-pdf","data-board-library-open","data-board-align","data-board-structure","data-board-undo","data-board-redo"])assert.ok(html.includes(key));
 assert.match(js,/function closeBoardInspector/);assert.match(js,/boardInspectorOpen=t==="select"&&/);assert.match(js,/fields.hidden=!o/);assert.match(js,/closeBoardInspector\(true\)/);assert.match(css,/@container \(min-width: 760px\)/);
});

test("04C.3: selecionar mantém canvas livre em viewport estreito",()=>{
 const js=readFileSync("frontend/static/js/reunioes.js","utf8"),start=js.indexOf("function setBoardTool(t)"),end=js.indexOf("function selectBoardObject",start);
 const quick=["select","pen","pan","conector"].map(v=>({dataset:{boardQuick:v},setAttribute(k,v){this[k]=v;}}));
 const panel={clientWidth:500},toolInput={value:"pen"},canvas={dataset:{}},boardHelp={textContent:""},root={querySelectorAll:()=>quick};
 const $=()=>panel,boardMulti=new Set(["a"]);let redraws=0;
 const api=new Function("$","toolInput","canvas","boardHelp","root","boardMulti","drawBoard","let boardInspectorOpen=false,boardTool,boardLink,boardSelected,boardSelectedRevision,boardOptionsSignature;"+js.slice(start,end)+";return {setBoardTool,state:()=>({boardInspectorOpen,boardTool})}")($,toolInput,canvas,boardHelp,root,boardMulti,()=>redraws++);
 api.setBoardTool("select");assert.equal(api.state().boardInspectorOpen,false);assert.equal(toolInput.value,"select");assert.equal(quick[0]["aria-pressed"],"true");assert.equal(boardMulti.size,0);
 panel.clientWidth=900;api.setBoardTool("select");assert.equal(api.state().boardInspectorOpen,true);
 api.setBoardTool("pen");assert.equal(api.state().boardInspectorOpen,false);assert.equal(canvas.dataset.tool,"pen");assert.equal(quick[1]["aria-pressed"],"true");assert.equal(redraws,3);
});

test("04C.4: filtros locais por nome, tipo e propriedade",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-management.js","utf8"),context);const m=context.window.ZenMeetManagement.matches;
 const row={name:"Reunião de Operações",kind:"deck",scope:"own"};
 assert.equal(m(row,{query:"operacoes reuniao"}),true);assert.equal(m(row,{query:"OPERAÇÕES"}),true);assert.equal(m(row,{query:"financeiro"}),false);assert.equal(m(row,{kind:"original"}),false);assert.equal(m(row,{scope:"shared"}),false);assert.equal(m(row,{kind:"deck",scope:"own",query:"   "}),true);assert.equal(m(row,{}),true);
});
test("04C.4: contratos de biblioteca, agenda, histórico e convidados",()=>{
 const base="frontend/templates/paginas/",read=n=>readFileSync(base+n+".html","utf8"),lib=read("meet-biblioteca"),agenda=read("reunioes"),history=read("meet-historico"),guest=read("meet-externos-admin");
 for(const html of [lib,agenda,history]){assert.match(html,/data-meet-filter-root/);assert.match(html,/data-meet-filter-row/);assert.match(html,/data-meet-filter-controls hidden/);assert.match(html,/js\/meet-management.js/);}
 assert.match(lib,/name="acao" value="conceder"/);assert.match(lib,/name="acao" value="revogar"/);assert.match(lib,/name="acao" value="excluir"/);assert.match(lib,/data-original-upload/);assert.match(agenda,/Confirmar cancelamento/);assert.match(guest,/data-lobby-approved/);assert.match(guest,/data-lobby-skeleton/);assert.match(guest,/data-meet-confirm/);
});

test("04C.4: atualização de filtros, reset e confirmação sem rede",()=>{
 const make=(dataset={})=>({dataset,hidden:false,value:"",textContent:"",events:{},addEventListener(k,fn){this.events[k]=fn;},focus(){this.focused=true;}});
 const a=make({name:"Plano de ação",kind:"deck",scope:"own"}),b=make({name:"Fluxo comercial",kind:"quadro",scope:"shared"}),q=make(),k=make(),s=make(),controls=make(),count=make(),empty=make(),reset=make(),form=make({meetConfirm:"Confirmar?"});
 const groupA=make(),groupB=make();groupA.querySelector=()=>a.hidden?null:a;groupB.querySelector=()=>b.hidden?null:b;
 const selectors={"[data-meet-filter-controls]":controls,"[data-meet-filter-query]":q,"[data-meet-filter-kind]":k,"[data-meet-filter-scope]":s,"[data-meet-filter-count]":count,"[data-meet-filter-empty]":empty};
 const area={querySelector:sel=>selectors[sel],querySelectorAll:sel=>sel==="[data-meet-filter-row]"?[a,b]:sel==="[data-meet-filter-group]"?[groupA,groupB]:[reset]};
 let prevented=false,allow=false;
 const document={querySelectorAll:sel=>sel==="[data-meet-filter-root]"?[area]:[form]};
 vm.runInNewContext(readFileSync("frontend/static/js/meet-management.js","utf8"),{window:{document,confirm:()=>allow}});
 assert.equal(count.textContent,"2 de 2 resultados");
 q.value="acao";q.events.input();assert.equal(a.hidden,false);assert.equal(b.hidden,true);assert.equal(groupB.hidden,true);
 s.value="shared";s.events.change();assert.equal(empty.hidden,false);assert.equal(count.textContent,"0 de 2 resultados");
 reset.events.click();assert.equal(q.focused,true);assert.equal(a.hidden,false);assert.equal(b.hidden,false);assert.equal(groupB.hidden,false);assert.equal(empty.hidden,true);
 form.events.submit({preventDefault(){prevented=true;}});assert.equal(prevented,true);prevented=false;allow=true;form.events.submit({preventDefault(){prevented=true;}});assert.equal(prevented,false);
});

test("Quiet Stage: controles essenciais e disclosures preservam ações",()=>{
 const read=n=>readFileSync("frontend/templates/paginas/"+n+".html","utf8"),room=read("reuniao"),lib=read("meet-biblioteca"),hub=read("reunioes"),js=readFileSync("frontend/static/js/reunioes.js","utf8");
 const dock=room.slice(room.indexOf('class="meet-dock"')),menu=dock.slice(dock.indexOf('class="meet-dock-more')>=0?dock.indexOf('class="meet-dock-more'):dock.indexOf('meet-dock-more'),dock.indexOf('controle("leave"'));
 for(const a of ["mic","cam","share","hand","people","leave"])assert.ok(dock.includes('controle("'+a+'"'));
 assert.match(menu,/data-action="end"/);assert.match(menu,/Registrar decisão/);assert.match(room,/data-board-color-tools/);
 assert.match(lib,/<details class="library-material meet-material-accordion"/);assert.match(lib,/meet-material-body/);assert.match(lib,/name="acao" value="excluir"/);
 assert.match(hub,/data-meet-kebab/);assert.match(hub,/Confirmar cancelamento/);const people=readFileSync("frontend/static/js/meet-people.js","utf8");assert.match(people,/meet-person-options/);assert.match(people,/contents.append\(volume\)/);
});

test("Quiet Stage: kebab fecha fora e Escape restaura foco",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-management.js","utf8"),context);
 const events={},summary={focus(){this.focused=true;}},menu={open:true,contains:t=>t===inside,querySelector:()=>summary},inside={closest:sel=>sel==="dialog[open]"?null:menu},outside={closest:()=>null};
 const doc={documentElement:{dataset:{}},addEventListener(k,fn){events[k]=fn;},querySelectorAll:()=>[menu]};
 context.window.ZenMeetManagement.wireKebabs(doc);
 events.click({target:inside});assert.equal(menu.open,true);
 events.click({target:outside});assert.equal(menu.open,false);
 menu.open=true;let prevented=false,stopped=false;events.keydown({target:inside,key:"Escape",preventDefault(){prevented=true;},stopPropagation(){stopped=true;}});
 assert.equal(menu.open,false);assert.equal(summary.focused,true);assert.equal(prevented,true);assert.equal(stopped,true);
});

test("Quiet Stage: quadro, configurações e gravação acessíveis diretamente na dock",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),dock=html.slice(html.indexOf('class="meet-dock"'),html.indexOf("</footer>",html.indexOf('class="meet-dock"'))),i=dock.indexOf('<details class="meet-more-menu meet-dock-more">'),primary=dock.slice(0,i),more=dock.slice(i);
 for(const action of ["mic","cam","share","hand","people","slides","board","devices","rec"])assert.ok(primary.includes('controle("'+action+'"'),action);
 assert.match(primary,/{% if not particular and not externo %}{{ controle\("board"/);
 assert.match(primary,/{% if not particular and sala_host %}{{ controle\("rec","Solicitar gravação"/);
 for(const action of ["board","devices","rec"])assert.ok(!more.includes('controle("'+action+'"'),action);
 assert.ok(!more.includes('<span data-label>Mais</span>'));assert.match(more,/aria-label="Mais opções"/);assert.match(more,/data-action="end"/);assert.match(more,/data-action="withdraw"/);assert.match(more,/controle\("leave"/);
});

test("04C.5: conteúdo prioritário, conexão contextual e marca removida",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8"),css=readFileSync("frontend/static/css/meet-theme.css","utf8");
 assert.ok(!html.includes('class="meet-brand"'));
 assert.ok(html.indexOf("data-network hidden")>html.indexOf('id="meet-device-drawer"'));
 assert.ok(html.indexOf('data-layout="speaker"')>html.indexOf('class="meet-dock"'));
 assert.match(html,/data-network-alert hidden/);assert.match(html,/data-rec-dock role="status"/);
 assert.match(js,/el.hidden=!t/);assert.match(js,/alert.hidden=quality!=="poor"&&quality!=="offline"/);
 assert.match(js,/!\(active&&focusPresentation\)/);assert.match(js,/\(k==="slides"\|\|k==="board"\)/);
 assert.match(css,/flex:0 0 clamp\(280px,25vw,340px\)/);assert.match(css,/box-sizing:border-box/);assert.match(css,/meet-stage-toolbar:not\(:has/);
});

test("04C.5: todas as páginas da seção sem marca Zen Meetings",()=>{
 for(const path of ["frontend/templates/paginas/reunioes.html","frontend/templates/paginas/meet-biblioteca.html","frontend/templates/paginas/meet-historico.html","frontend/templates/paginas/meet-externos-admin.html","frontend/templates/meet-externo-base.html","frontend/templates/paginas/meet-externo-entrada.html","frontend/templates/paginas/meet-externo-espera.html"]){const html=readFileSync(path,"utf8");assert.doesNotMatch(html,/class="meet-(?:hub-)?brand"|<title>Zen Meetings<\/title>/i,path);}
});

test("Reuniões: sem hero duplicado, materiais na seção Arquivos",()=>{
 const read=n=>readFileSync("frontend/templates/paginas/"+n+".html","utf8"),hub=read("reunioes"),files=read("arquivos"),lib=read("meet-biblioteca"),history=read("meet-historico"),routes=readFileSync("backend/web/visoes/reunioes.js","utf8");
 assert.doesNotMatch(hub,/meet-hub-hero|_meet_tema|href="\/chat\/reunioes\/biblioteca\//);assert.match(hub,/data-zen-meet-tab="rooms"/);assert.match(hub,/data-zen-meet-tab="create"/);assert.match(hub,/data-zen-meet-tab="agenda"/);
 const nav=readFileSync("frontend/templates/parciais/_modulo-nav.html","utf8");
 for(const [page,atual] of [[files,"documentos"],[lib,"materiais"],[history,"historico"]]){
  assert.match(page,/{% include "parciais\/_modulo-nav.html" %}/);
  assert.ok(page.includes('modulo_shell="Biblioteca"'));
  assert.ok(page.includes('modulo_atual="'+atual+'"'));
 }
 assert.match(nav,/data-file-sections/);assert.match(nav,/destino\("\/chat\/reunioes\/biblioteca\//);assert.match(nav,/destino\("\/chat\/reunioes\/historico\//);
 assert.doesNotMatch(lib,/_meet_tema/);assert.doesNotMatch(history,/_meet_tema/);assert.match(routes,/const auth=exigirAba\("chat"\)/);assert.match(routes,/aba:req.veAba\("arquivos"\)\?"arquivos":"chat"/);
});

test("Arquivos: navegação integrada mantém biblioteca e histórico acessíveis",async t=>{
 const s=await subir();t.after(()=>s.encerrar());
 await s.criarConta("arquivos-meet","Administracao",{superusuario:true});const nav=s.navegador();await nav.entrar("arquivos-meet");
 const hub=await nav.get("/chat/reunioes/");assert.equal(hub.status,200);assert.doesNotMatch(hub.texto,/class="zen-meet-overview meet-hub-hero"/);
 for(const path of ["/arquivos/","/chat/reunioes/biblioteca/","/chat/reunioes/historico/"]){
  const page=await nav.get(path);assert.equal(page.status,200,path);assert.match(page.texto,/data-area="arquivos"/);
  const menu=page.texto.match(/<nav class="zen-module-nav"[^>]*data-file-sections[\s\S]*?<\/nav>/)?.[0];assert.ok(menu,path);
  for(const destino of ["/arquivos/","/chat/reunioes/biblioteca/","/chat/reunioes/historico/"])assert.ok(menu.includes('href="'+destino+'"'),destino);
  assert.ok(menu.includes('href="'+path+'" aria-current="page"'),path+" selecionado");
 }
});

test("Whiteboard: imagem colaborativa, autorização e arquivo editável",()=>{const jpeg="/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAMABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKcAD//Z",r={board:[],boardVer:0},d={tipo:"imagem",jpeg,cor:"#345fc9",texto:"Imagem",auto:false,x:.1,y:.1,w:.3,h:.3};assert.equal(alterarQuadro(r,1,false,"fluxo_criar",d),null);const o=r.board[0];assert.equal(o.jpeg,jpeg);assert.equal(alterarQuadro(r,2,false,"fluxo_editar",{...o,x:.2}).status,403);assert.equal(alterarQuadro(r,1,false,"fluxo_editar",{...o,x:.2,w:.4,rotacao:90}),null);assert.equal(r.board[0].jpeg,jpeg);assert.equal(r.board[0].rotacao,90);assert.equal(alterarQuadro(r,1,false,"fluxo_editar",{...o,rotacao:45}).status,400);assert.equal(alterarQuadro(r,1,false,"fluxo_criar",{...d,jpeg:"AAAA"}).status,422);assert.equal(alterarQuadro(r,1,false,"fluxo_estrutura",{op:"duplicate",boardVer:r.boardVer,itens:[{id:o.id,rev:o.rev}]}),null);const archive=arquivarQuadro(r.board);assert.equal(archive.itens[0].jpeg,jpeg);const target={board:[],boardVer:0};assert.equal(alterarQuadro(target,2,true,"quadro_importar",{arquivo:archive,boardVer:0}),null);assert.equal(target.board.length,2);assert.equal(target.board[0].jpeg,jpeg);assert.equal(target.board[0].rotacao,90);for(let i=0;i<4;i++)assert.equal(alterarQuadro(r,1,false,"fluxo_criar",d),null);assert.equal(alterarQuadro(r,1,false,"fluxo_criar",d).status,413);assert.equal(alterarQuadro(r,1,false,"quadro_undo",{boardVer:r.boardVer}),null);assert.equal(r.board.length,5);});
test("Whiteboard: grid lateral e imagem incorporada no SVG",()=>{const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),css=readFileSync("frontend/static/css/meet-theme.css","utf8");assert.match(html,/class="wb-toolgrid"/);assert.match(html,/data-board-image-open/);assert.match(css,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),ctx);const api=ctx.window.ZenWhiteboard,o={tipo:"imagem",id:"i",x:.1,y:.2,w:.3,h:.4,jpeg:"AAAA",cor:"#345fc9",texto:"Imagem"};assert.equal(api.hit([o],[.2,.3]).id,"i");assert.match(api.toSVG([o],{}),/href="data:image\/jpeg;base64,AAAA"/);assert.equal(api.toArchive([o]).itens[0].jpeg,"AAAA");});

test("HTTP: imagem do quadro sincroniza, mantém autoria e versão",async t=>{
 const s=await subir();t.after(()=>s.encerrar());await s.criarConta("wb-image-host","Administracao",{superusuario:true});const id=await s.criarConta("wb-image-member","Administracao",{superusuario:true});
 const a=s.navegador(),b=s.navegador();await a.entrar("wb-image-host");await b.entrar("wb-image-member");const base="/chat/reunioes/";await a.get(base);await b.get(base);
 const created=await a.post(base+"nova/",{titulo:"Imagem de teste",convidados:String(id),modo:"agora"});assert.equal(created.status,303);const path=created.local;await a.get(path);await b.get(path);
 const act=(n,acao,dados={},instancia="")=>n.post(path+"acao/",{acao,dados:JSON.stringify(dados),instancia});const ja=JSON.parse((await act(a,"entrar")).texto),jb=JSON.parse((await act(b,"entrar")).texto);
 const data={tipo:"imagem",jpeg:"/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxOUlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT0//wAARCAAMABADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAf/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKcAD//Z",cor:"#345fc9",texto:"Imagem",x:.1,y:.1,w:.3,h:.3,auto:false};
 const sent=await act(a,"fluxo_criar",data,ja.instancia);assert.equal(sent.status,200,sent.texto);
 const p=JSON.parse((await act(b,"poll",{boardVer:0},jb.instancia)).texto),o=p.board.find(o=>o.tipo==="imagem");assert.equal(o.jpeg,data.jpeg);assert.equal(o.rotacao,0);
 assert.equal((await act(b,"fluxo_editar",{...o,x:.2},jb.instancia)).status,403);
 const idle=JSON.parse((await act(b,"poll",{boardVer:p.boardVer},jb.instancia)).texto);assert.equal(Object.hasOwn(idle,"board"),false);
 assert.equal((await act(a,"fluxo_editar",{...o,rotacao:90},ja.instancia)).status,200);
 const next=JSON.parse((await act(b,"poll",{boardVer:p.boardVer},jb.instancia)).texto);assert.equal(next.board[0].rotacao,90);
 assert.equal((await act(a,"fluxo_criar",{...data,jpeg:"AAAA"},ja.instancia)).status,422);
});

test("Whiteboard: resize proporcional por cantos e limites",()=>{const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,o={tipo:"imagem",x:.2,y:.2,w:.3,h:.4};assert.equal(api.resizeHit(o,[.5,.6],{width:1000,height:550}),"se");const a=api.resizeNode(o,"se",[.2,.1]);assert.ok(Math.abs(a.w/a.h-o.w/o.h)<1e-9);assert.equal(a.x,o.x);assert.equal(a.y,o.y);assert.equal(a.auto,false);const b=api.resizeNode(o,"nw",[-2,-2]);assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=1&&b.y+b.h<=1);assert.ok(Math.abs(b.x+b.w-.5)<1e-9);const shape=api.resizeNode({...o,tipo:"processo"},"se",[.1,0],false);assert.ok(Math.abs(shape.w-.4)<1e-9);assert.equal(shape.h,o.h);const tiny=api.resizeNode(o,"se",[-2,-2]);assert.ok(tiny.w>=.025&&tiny.h>=.035);});
test("Whiteboard: colagem interna e exclusão atômica com autoria e histórico",()=>{const r={board:[],boardVer:0},d={tipo:"processo",x:.1,y:.1,w:.2,h:.2,cor:"#345fc9",texto:"A"};assert.equal(alterarQuadro(r,1,false,"fluxo_criar",d),null);assert.equal(alterarQuadro(r,2,false,"fluxo_criar",{...d,x:.4}),null);const [a,b]=r.board,refs=[a,b].map(o=>({id:o.id,rev:o.rev}));assert.equal(alterarQuadro(r,1,false,"quadro_excluir_selecao",{itens:refs,boardVer:r.boardVer}).status,403);assert.equal(r.board.length,2);const archive=arquivarQuadro([a,b]);assert.equal(alterarQuadro(r,2,false,"quadro_importar",{arquivo:archive,boardVer:r.boardVer}).status,403);assert.equal(alterarQuadro(r,2,false,"quadro_colar",{arquivo:archive,boardVer:r.boardVer}),null);assert.equal(r.board.length,4);assert.ok(r.board.slice(2).every(o=>o.autor===2));const copies=r.board.slice(2).map(o=>({id:o.id,rev:o.rev}));assert.equal(alterarQuadro(r,2,false,"quadro_excluir_selecao",{itens:copies,boardVer:r.boardVer-1}).status,409);assert.equal(alterarQuadro(r,2,false,"quadro_excluir_selecao",{itens:copies,boardVer:r.boardVer}),null);assert.equal(r.board.length,2);assert.equal(alterarQuadro(r,2,false,"quadro_undo",{boardVer:r.boardVer}),null);assert.equal(r.board.length,4);});
test("Whiteboard: atalhos focados no canvas e cópia sem conteúdo externo",()=>{const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8");assert.match(html,/tabindex="0" aria-label="Quadro branco colaborativo/);assert.match(js,/function boardShortcut/);assert.match(js,/e.key==="Delete"/);assert.match(js,/e.clipboardData\?\.getData\("text\/plain"\)===boardClipboard.marker/);assert.match(js,/boardClipboard=null;releaseBoardImages\(\)/);assert.match(js,/function releaseBoardImages\(\)\{for\(const entry of boardImages.values\(\)\)entry.cancel\(\);boardImages.clear\(\);\}/);assert.match(js,/g.resizePreview=boardSpace.resizeNode/);});

test("Whiteboard: cópia mantém conectores internos, traços e limites",()=>{const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,a={id:"a",tipo:"processo",x:.75,y:.7,w:.24,h:.28,cor:"#345fc9",texto:"A"},b={...a,id:"b",x:.4},link={id:"c",tipo:"conector",de:"a",para:"b",cor:"#345fc9",texto:"Sim"},stroke={id:"s",tipo:"traco",pontos:[[.9,.9],[1,1]],cor:"#345fc9"};const archive=api.copySelection([a,b,link,stroke],["a","b","s"]);assert.equal(archive.itens.length,4);assert.equal(archive.itens[2].de,0);assert.equal(archive.itens[2].para,1);const shifted=api.offsetArchive(archive);assert.ok(shifted.itens[0].x<a.x);assert.ok(shifted.itens[3].pontos[1][0]<=1);assert.equal(api.copySelection([a,b,link],["c"]).itens.length,0);assert.equal(api.copySelection([a,b,link],["a"]).itens.length,1);});

test("Whiteboard: modos locais e controles de entrada por ícones",()=>{const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8"),css=readFileSync("frontend/static/css/meet-theme.css","utf8");for(const mode of ["people","focus"])assert.ok(html.includes('data-board-view="'+mode+'"'));assert.match(html,/data-board-share aria-pressed="false"/);assert.match(html,/data-board-share-indicator hidden/);assert.match(html,/data-pre-toggle="mic" aria-pressed="false" aria-label="Ativar microfone"/);assert.match(html,/data-pre-toggle="cam" aria-pressed="false" aria-label="Ativar câmera"/);assert.match(js,/hidden=boardOpen\?boardFocus:/);assert.match(js,/!\(boardOpen&&boardFocus\)/);const sharing=readFileSync("frontend/static/js/meet-board-sharing.js","utf8");assert.match(sharing,/share.versao<=boardShareSeen/);assert.match(sharing,/openPanel\("board",\{focus:false\}\)/);assert.match(css,/meet-pre-icon\[aria-pressed=true\] \.meet-pre-slash\{display:none\}/);assert.match(css,/meet-board-open \.meet-video-rail/);});
test("HTTP: compartilhar quadro, ingresso tardio e encerramento autorizado",async t=>{const s=await subir();t.after(()=>s.encerrar());await s.criarConta("wb-share-host","Administracao",{superusuario:true});const id=await s.criarConta("wb-share-member","Administracao",{superusuario:true});const id2=await s.criarConta("wb-share-late","Administracao",{superusuario:true});const a=s.navegador(),b=s.navegador(),c=s.navegador();await a.entrar("wb-share-host");await b.entrar("wb-share-member");await c.entrar("wb-share-late");const base="/chat/reunioes/";await a.get(base);const created=await a.post(base+"nova/",{titulo:"Quadro compartilhado",convidados:[String(id),String(id2)],modo:"agora"});assert.equal(created.status,303);const path=created.local;for(const n of [a,b,c])await n.get(path);const act=(n,acao,dados={},instancia="")=>n.post(path+"acao/",{acao,dados:JSON.stringify(dados),instancia});const ja=JSON.parse((await act(a,"entrar")).texto),jb=JSON.parse((await act(b,"entrar")).texto);const started=await act(b,"quadro_compartilhar",{},jb.instancia);assert.equal(started.status,200,started.texto);const share=JSON.parse(started.texto).boardShare;assert.equal(share.uid,id);assert.equal(share.versao,1);const jc=JSON.parse((await act(c,"entrar")).texto);assert.deepEqual(jc.boardShare,share);assert.equal((await act(c,"quadro_parar_compartilhamento",{},jc.instancia)).status,403);assert.equal((await act(a,"quadro_compartilhar",{},ja.instancia)).status,409);const stop=JSON.parse((await act(a,"quadro_parar_compartilhamento",{},ja.instancia)).texto);assert.equal(stop.boardShare.uid,null);assert.equal(stop.boardShare.versao,2);await act(b,"quadro_compartilhar",{},jb.instancia);await act(b,"sair",{},jb.instancia);const final=JSON.parse((await act(a,"poll",{},ja.instancia)).texto);assert.equal(final.boardShare.uid,null);assert.equal(final.boardShare.versao,4);});

test("Whiteboard: estado de compartilhamento é independente, autorizado e idempotente",()=>{const r={boardVer:12},state=()=>estadoCompartilhamentoQuadro(r),act=(uid,host,a)=>alterarCompartilhamentoQuadro(r,uid,host,a);assert.deepEqual(state(),{uid:null,versao:0});assert.equal(act(5,false,"quadro_compartilhar"),null);assert.deepEqual(state(),{uid:5,versao:1});assert.equal(act(5,false,"quadro_compartilhar"),null);assert.deepEqual(state(),{uid:5,versao:1});assert.equal(act(8,true,"quadro_compartilhar").status,409);assert.equal(act(8,false,"quadro_parar_compartilhamento").status,403);assert.equal(act(8,true,"quadro_parar_compartilhamento"),null);assert.deepEqual(state(),{uid:null,versao:2});assert.equal(act(8,true,"quadro_parar_compartilhamento"),null);assert.deepEqual(state(),{uid:null,versao:2});assert.equal(r.boardVer,12);});
test("Whiteboard: compartilhamento abre sem roubar foco e respeita fechamento local",()=>{const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-board-sharing.js","utf8"),context);const make=()=>({hidden:true,disabled:false,textContent:"",setAttribute(k,v){this[k]=v;},addEventListener(){}}),nodes=new Map(["[data-board-share]","[data-board-share-indicator]","[data-board-share-status]","[data-board-share-label]","[data-board-panel]","[data-slides-panel]"].map(k=>[k,make()]));const $=k=>nodes.get(k);$("[data-slides-panel]").hidden=false;const calls=[];const openPanel=(name,options)=>{calls.push([name,options.focus]);$("[data-board-panel]").hidden=name!=="board";$("[data-slides-panel]").hidden=name!=="slides";};const api=context.window.ZenMeetBoardSharing.create({root:{dataset:{},querySelector:$},uid:1,host:false,particular:false,getState:()=>null,isJoined:()=>true,getEpoch:()=>1,act:async()=>true,openPanel});const snap=(uid,versao)=>({boardShare:{uid,versao},participantes:[{id:2,nome:"Ana"}]});api.syncBoardSharing(snap(2,1));assert.equal(calls.length,1);assert.deepEqual(calls[0],["board",false]);assert.equal($("[data-board-share]").disabled,true);assert.equal($("[data-board-share-indicator]").hidden,false);api.syncBoardSharing(snap(2,1));assert.equal(calls.length,1);api.syncBoardSharing(snap(null,0));assert.equal($("[data-board-share-indicator]").hidden,false);api.syncBoardSharing(snap(null,2));assert.deepEqual(calls[1],["slides",false]);assert.equal($("[data-board-share-indicator]").hidden,true);});

test("Reuniões: composição fluida, grupos de ações e seletores nativos",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),includes=readFileSync("frontend/templates/parciais/_meet_estilos.html","utf8"),css=readFileSync("frontend/static/css/meet-fluid.css","utf8");
 assert.ok(includes.indexOf("meet-fluid.css")>includes.indexOf("meet-theme.css"));
 assert.equal((html.match(/class="meet-control-group"/g)||[]).length,3);
 for(const name of ["Áudio, vídeo e compartilhamento","Interação com participantes","Ferramentas da reunião"])assert.ok(html.includes('aria-label="'+name+'"'));
 for(const kind of ["audioinput","videoinput","audiooutput"])assert.ok(html.includes('data-pre-device="'+kind+'"'));
 assert.match(html,/data-pre-refresh aria-label="Atualizar dispositivos"/);
 assert.match(html,/data-board-share aria-pressed="false"/);
 assert.match(css,/meet-control-group.*border-radius:var\(--meet-fluid-round\)/);
 assert.match(css,/prefers-reduced-motion:reduce/);
 assert.match(css,/@media\(max-width:380px\)/);
 assert.match(css,/meet-floating \.meet-control-group/);
 assert.match(css,/meet-chat-empty\[hidden\]/);
 assert.doesNotMatch(css,/canvas\[data-board\]/);
});

test("Whiteboard: cores integradas à barra e slider de matiz",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8"),css=readFileSync("frontend/static/css/meet-fluid.css","utf8");
 const rail=html.slice(html.indexOf('class="wb-toolrail"'),html.indexOf('class="whiteboard-viewport"'));
 assert.match(rail,/data-board-color-tools/);assert.match(rail,/type="range" min="0" max="359" step="1"/);assert.match(rail,/type="color" data-color/);assert.equal((rail.match(/data-board-color="/g)||[]).length,4);assert.doesNotMatch(html,/class="whiteboard-tool-menu/);
 const context={window:{}};const colors=readFileSync("frontend/static/js/meet-board-colors.js","utf8");vm.runInNewContext(colors,context);const api=context.window.ZenMeetBoardColors;
 for(const [hex,h] of [["#ff0000",0],["#00ff00",120],["#0000ff",240],["#ffffff",null],["#000000",null]])assert.equal(api.boardHexHue(hex),h);
 for(const h of [0,60,120,180,240,300,359]){const hex=api.boardHueHex(h);assert.match(hex,/^#[a-f0-9]{6}$/);const delta=Math.abs(api.boardHexHue(hex)-h);assert.ok(Math.min(delta,360-delta)<=1);}
 for(const t of ["select","pan","erase"])assert.equal(api.boardUsesColor(t),false);
 for(const t of ["pen","postit","processo","decisao","inicio","dados","texto","conector"])assert.equal(api.boardUsesColor(t),true);
 assert.match(colors,/boardHue.addEventListener\("input"/);assert.match(js,/syncBoardColorAvailability\(\);}/);assert.match(css,/wb-hue-label input::-webkit-slider-runnable-track/);assert.match(css,/wb-hue-label input::-moz-range-track/);
});

test("Whiteboard: slider, atalhos e cor personalizada permanecem sincronizados",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-board-colors.js","utf8"),context);
 const make=(value="")=>({value,disabled:false,attrs:{},events:{},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this.events[k]=fn;}});
 const input=make("#345fc9"),hue=make("222"),tools=make(),prop=make(),swatches=["#345fc9","#18212e","#c83240","#168252"].map(v=>({...make(),dataset:{boardColor:v}}));
 const nodes={"[data-color]":input,"[data-board-hue]":hue,"[data-board-color-tools]":tools,'[data-board-prop="cor"]':prop},root={querySelectorAll:()=>swatches};
 let tool="pen";root.querySelector=k=>nodes[k];const colors=context.window.ZenMeetBoardColors.create(root,()=>tool);const api={setTool(t){tool=t;colors.syncBoardColorAvailability();}};
 assert.equal(swatches[0].attrs["aria-pressed"],"true");
 hue.value="120";hue.events.input();assert.equal(hue.value,"120");assert.match(input.value,/^#[a-f0-9]{6}$/);assert.equal(swatches[0].attrs["aria-pressed"],"false");assert.match(hue.attrs["aria-valuetext"],/^120 graus/);
 swatches[2].events.click();assert.equal(input.value,"#c83240");assert.equal(swatches[2].attrs["aria-pressed"],"true");
 input.value="#0000ff";input.events.input();assert.equal(hue.value,"240");assert.equal(swatches[2].attrs["aria-pressed"],"false");
 api.setTool("erase");assert.equal(tools.disabled,true);api.setTool("select");assert.equal(tools.disabled,true);api.setTool("pen");assert.equal(tools.disabled,false);assert.equal(input.value,"#0000ff");
});

test("Whiteboard: tipografia escala com formas, preserva tamanho fixo e limita overflow",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard;
 const o={tipo:"processo",x:.1,y:.1,w:.2,h:.2,fonte:20,texto:"Fluxo de aprovação",familiaFonte:"georgia",cor:"#345fc9"};
 assert.equal(api.resizeNode(o,"se",[.2,.2]).fonte,40);assert.equal(api.resizeNode(o,"se",[-.1,-.1]).fonte,10);
 assert.equal(api.resizeNode({...o,fonteAuto:false},"se",[.2,.2]).fonte,20);
 assert.equal(api.scaleFont({...o,fonte:96},.4,.4),96);assert.equal(api.scaleFont({...o,fonte:6},.025,.035),6);
 assert.equal(api.fontFamily(o),"Georgia, 'Times New Roman', serif");assert.equal(api.fontFamily({...o,familiaFonte:"constructor"}),"sans-serif");
 const ctx={font:"",save(){},restore(){},measureText(t){return {width:t.length*Number(this.font.match(/ ([0-9]+)px/)?.[1]||15)*.55};}};
 const big={...o,fonte:70,texto:"Uma decisão que precisa ser legível"};const fit=api.textLayout(ctx,big,200,110);assert.ok(fit.size<70);assert.ok(fit.visible.join(" ").includes("legível"));assert.ok(fit.lh*fit.visible.length<=110*.78);
 const fixed=api.textLayout(ctx,{...big,fonteAuto:false},200,110);assert.equal(fixed.size,70);
 const svg=api.toSVG([big],ctx);assert.match(svg,/font-family="Georgia, &apos;Times New Roman&apos;, serif"/);assert.ok(svg.includes('font-size="'+fit.size+'"'));assert.equal(api.toArchive([{...o,fonteAuto:false}]).itens[0].fonteAuto,false);
});
test("Whiteboard: famílias validadas, persistência, retrocompatibilidade e autorização",()=>{
 const r={board:[],boardVer:0},o={tipo:"processo",x:.1,y:.1,w:.2,h:.2,texto:"A",cor:"#345fc9",fonte:64,familiaFonte:"verdana",fonteAuto:false};
 assert.equal(alterarQuadro(r,1,false,"fluxo_criar",o),null);const v=r.board[0];assert.equal(v.familiaFonte,"verdana");assert.equal(v.fonteAuto,false);
 assert.equal(alterarQuadro(r,2,false,"fluxo_editar",{...v,familiaFonte:"georgia"}).status,403);
 assert.equal(alterarQuadro(r,1,false,"fluxo_editar",{...v,familiaFonte:"url(evil)"}).status,400);
 assert.equal(alterarQuadro(r,1,false,"fluxo_editar",{...v,fonteAuto:"false"}).status,400);
 assert.equal(alterarQuadro(r,1,false,"fluxo_editar",{...v,fonte:97}).status,400);
 assert.equal(alterarQuadro(r,1,false,"fluxo_editar",{...v,fonte:32,familiaFonte:"georgia",fonteAuto:true}),null);
 const archive=arquivarQuadro(r.board);assert.equal(archive.itens[0].familiaFonte,"georgia");assert.equal(archive.itens[0].fonteAuto,true);
 const target={board:[],boardVer:0};assert.equal(alterarQuadro(target,2,false,"quadro_colar",{arquivo:archive,boardVer:0}),null);assert.equal(target.board[0].fonte,32);assert.equal(target.board[0].familiaFonte,"georgia");
 const legacy={...o};delete legacy.familiaFonte;delete legacy.fonteAuto;assert.equal(alterarQuadro(target,2,false,"fluxo_criar",legacy),null);assert.equal(target.board[1].familiaFonte,"sans");assert.equal(target.board[1].fonteAuto,true);
});

test("04C.6: snapshots preservam versões e não alteram a resposta original",()=>{
 const context={window:{}};for(const file of ["meet-core","meet-session"])vm.runInNewContext(readFileSync("frontend/static/js/"+file+".js","utf8"),context);
 const {ZenMeetCore:core,ZenMeetSession:session}=context.window;
 const previous={chatVer:4,chatReuniao:[{id:"a"}],boardVer:8,board:[{id:"b"}],boardHistory:{undo:true},boardShare:{uid:2,versao:3},presenterControl:{versao:9},apresentacao:{id:"p"},slides:["A"],slide:0,telaAnotacoes:{versao:7,itens:[{id:"m"}]}};
 const incoming={chatVer:3,boardVer:7,board:[],boardShare:{uid:null,versao:2},presenterControl:{versao:8},slides:[],slide:0,telaAnotacoes:{versao:7}};
 const result=session.mergeSnapshot(core,previous,incoming,8);
 assert.equal(result.chatReuniao[0].id,"a");assert.equal(result.board[0].id,"b");assert.equal(result.boardVer,8);assert.equal(result.boardHistory.undo,true);assert.equal(result.boardShare.uid,2);assert.equal(result.apresentacao.id,"p");assert.equal(result.slides[0],"A");assert.equal(result.telaAnotacoes.itens[0].id,"m");assert.equal(incoming.telaAnotacoes.itens,undefined);assert.equal(incoming.boardVer,7);
 const next=session.mergeSnapshot(core,result,{chatVer:5,chatReuniao:[],boardVer:9,board:[],boardShare:{uid:null,versao:4},presenterControl:{versao:10},slides:[],slide:0,telaAnotacoes:{versao:8,itens:[]}},8);
 assert.equal(next.board.length,0);assert.equal(next.chatReuniao.length,0);assert.equal(next.boardShare.uid,null);assert.equal(next.telaAnotacoes.itens.length,0);
});
test("04C.6: ações atrasadas não atingem nova sessão",async()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-session.js","utf8"),context);
 let epoch=1,joined=true,resolve,reject;const applied=[],errors=[];
 const act=context.window.ZenMeetSession.createAction({request:()=>new Promise((a,b)=>{resolve=a;reject=b;}),apply:async s=>applied.push(s),status:(...a)=>errors.push(a),isJoined:()=>joined,getEpoch:()=>epoch});
 const a=act("poll");epoch++;resolve({old:true});assert.equal(await a,false);assert.equal(applied.length,0);
 const b=act("poll");epoch++;reject(Error("old"));assert.equal(await b,false);assert.equal(errors.length,0);
 const c=act("poll");resolve({ok:true});assert.equal(await c,true);assert.equal(applied[0].ok,true);
 const d=act("poll");reject(Error("current"));assert.equal(await d,false);assert.equal(errors[0][0],"current");
 joined=false;assert.equal(await act("poll"),false);
});
test("04C.6: ordem dos módulos e isolamento de polling",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8");
 for(const name of ["meet-session","meet-board-sharing","meet-board-colors"]){const i=html.indexOf("js/"+name+".js");assert.ok(i>=0&&i<html.indexOf("js/reunioes.js"));new Function(readFileSync("frontend/static/js/"+name+".js","utf8"));}
 assert.match(js,/if\(polling===token\)polling=null/);assert.match(js,/epoch\+\+;polling=null/);assert.doesNotMatch(js,/function boardHexHue\(/);assert.doesNotMatch(js,/function syncBoardSharing\(/);
});

test("04C.6.2: captura de câmera valida track e descarta solicitação atrasada",async()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-devices.js","utf8"),ctx);const api=ctx.window.ZenMeetDevices;
 let stops=0,allowed=true;const track={readyState:"live",stop(){stops++;}},stream={getTracks:()=>[track],getVideoTracks:()=>[track]},devices={getUserMedia:async()=>stream};
 const ok=await api.captureCamera({devices,constraints:{width:640},isCurrent:()=>allowed});assert.equal(ok.track,track);assert.equal(stops,0);
 allowed=false;assert.equal(await api.captureCamera({devices,constraints:{},isCurrent:()=>allowed}),null);assert.equal(stops,1);
 allowed=true;track.readyState="ended";await assert.rejects(api.captureCamera({devices,constraints:{},isCurrent:()=>allowed}),/Câmera indisponível/);assert.equal(stops,2);
});
test("04C.6.2: microfone libera stream e contexto em falha, cancelamento e encerramento",async()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-devices.js","utf8"),ctx);const api=ctx.window.ZenMeetDevices;
 let stopped=0,outputs=0,closed=0,allowed=true,fail=false,cancel=false;
 const track={readyState:"live",stop(){stopped++;}},out={readyState:"live",stop(){outputs++;}},stream={getTracks:()=>[track],getAudioTracks:()=>[track]},dest={stream:{getTracks:()=>[out],getAudioTracks:()=>[out]}};
 const node=()=>({gain:{value:0},connect(){}});class AC{async resume(){if(cancel)allowed=false;if(fail)throw Error("resume");}createGain(){return node();}createAnalyser(){return node();}createMediaStreamDestination(){return dest;}createMediaStreamSource(){return node();}async close(){closed++;}}
 const args={devices:{getUserMedia:async()=>stream},AudioContext:AC,constraints:{},volume:.8,isCurrent:()=>allowed};
 const ok=await api.captureMic(args);assert.equal(ok.output,out);assert.equal(ok.gain.gain.value,.8);assert.equal(stopped,0);assert.equal(closed,0);
 await api.releaseMic({stream:ok.stream,output:ok.output,context:ok.context});assert.equal(stopped,1);assert.equal(outputs,1);assert.equal(closed,1);
 fail=true;await assert.rejects(api.captureMic(args),/resume/);assert.equal(stopped,2);assert.equal(closed,2);fail=false;cancel=true;
 assert.equal(await api.captureMic(args),null);assert.equal(stopped,3);assert.equal(closed,3);
 allowed=false;assert.equal(await api.captureMic(args),null);assert.equal(stopped,4);assert.equal(closed,3);
});
test("04C.6.2: opções de dispositivos e rollback de saída",async()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-devices.js","utf8"),ctx);const api=ctx.window.ZenMeetDevices;
 const opts=api.deviceOptions([{kind:"audiooutput",deviceId:"a",label:""},{kind:"audioinput",deviceId:"b",label:"Mic"}],"audiooutput","c");assert.equal(opts.length,3);assert.equal(opts[1][0],"Dispositivo 1");assert.equal(opts[2][1],"c");
 const calls=[];const tile=(pid,fail)=>({v:{async setSinkId(id){calls.push([pid,id]);if(fail&&id==="new")throw Error("sink");}}});const tiles=new Map([[1,tile(1,false)],[2,tile(2,false)],[3,tile(3,true)]]);
 await assert.rejects(api.switchOutput(tiles,1,"new","old"),/sink/);assert.ok(calls.some(c=>c[0]===2&&c[1]==="old"));assert.ok(calls.some(c=>c[0]===3&&c[1]==="old"));assert.equal(calls.some(c=>c[0]===1),false);
});
test("04C.6.2: transportes, SFU idempotente e callbacks de sessão",async()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-media.js","utf8"),ctx);const api=ctx.window.ZenMeetMedia;
 const mic={readyState:"live"},cam={readyState:"live"},screen={readyState:"live"},camera={getVideoTracks:()=>[cam]},share={getVideoTracks:()=>[screen]},calls=[];
 const sender={replaceTrack:t=>{calls.push(t);}},bad={replaceTrack(){throw Error("peer");}};
 const result=await api.replacePeerTracks([{audio:{sender},video:{sender:bad}}],mic,cam);assert.equal(result[0].status,"fulfilled");assert.equal(result[1].status,"rejected");assert.equal(calls[0],mic);
 const published=new Map();let current=true;const participant={async publishTrack(t,opts){calls.push(["pub",t,opts]);},async unpublishTrack(t,stop){calls.push(["unpub",t,stop]);}};
 const presets={h360:{height:360},h720:{height:720},h1080:{height:1080}};const args={participant,sources:{Microphone:"mic",Camera:"cam",ScreenShare:"screen"},presets,published,isCurrent:()=>current};
 assert.equal(await api.syncSfu({...args,wanted:api.wantedTracks({micTrack:mic,camera})}),true);assert.equal(published.size,2);
 const n=calls.length;await api.syncSfu({...args,wanted:api.wantedTracks({micTrack:mic,camera})});assert.equal(calls.length,n);
 await api.syncSfu({...args,wanted:api.wantedTracks({micTrack:mic,camera,share})});assert.equal(published.has("cam"),false);assert.equal(published.get("share"),screen);
 let events=0;const listener=api.sessionListener(()=>current,()=>events++);listener();current=false;listener();assert.equal(events,1);
 const pending=new Map(),late={async publishTrack(){current=false;},async unpublishTrack(t){calls.push(["late",t]);}};current=true;assert.equal(await api.syncSfu({...args,participant:late,published:pending,wanted:new Map([["mic",mic]])}),false);assert.equal(pending.size,0);assert.equal(calls.at(-1)[0],"late");
});
test("04C.6.2: diagnóstico RTP isolado e módulos carregados antes do orquestrador",()=>{
 const ctx={window:{}};for(const name of ["meet-core","meet-media"])vm.runInNewContext(readFileSync("frontend/static/js/"+name+".js","utf8"),ctx);const {ZenMeetMedia:api,ZenMeetCore:core}=ctx.window;
 const stats=[{type:"candidate-pair",state:"succeeded",nominated:true,currentRoundTripTime:.05},{id:"a",type:"inbound-rtp",kind:"audio",audioLevel:.1,jitter:.02,packetsReceived:190,packetsLost:10}];
 const r=api.readPeerStats(core,stats,new Map([["a",{received:100,lost:0}]]),null,true);assert.equal(r.rtt,50);assert.equal(r.jitter,20);assert.equal(r.loss,10);assert.equal(r.level,.1);assert.equal(api.readPeerStats(core,stats,null,null,false).level,null);
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8");
 for(const name of ["meet-devices","meet-media"])assert.ok(html.indexOf("js/"+name+".js")>=0&&html.indexOf("js/"+name+".js")<html.indexOf("js/reunioes.js"));
 assert.match(js,/publicados=new Map\(\);filaMidia=Promise.resolve\(\);page=0/);assert.match(js,/if\(networkBusy===token\)networkBusy=null/);assert.match(js,/media.sessionListener\(current,fn\)/);
});

test("04C.6.2: ciclo de entrada e callbacks de mídia não iniciam loop após sair",()=>{
 const js=readFileSync("frontend/static/js/reunioes.js","utf8");
 assert.match(js,/const session=epoch;if\(sfu\)await connectSfu\(s.credenciais\);if\(!joined\|\|epoch!==session\)return/);
 assert.match(js,/await apply\(s,true\);if\(!joined\|\|epoch!==session\)return;await syncTracks\(\);if\(!joined\|\|epoch!==session\)return/);
 assert.match(js,/for\(const o of others\)\{if\(!current\(\)\)return/);
 assert.match(js,/setRemoteDescription\(\{type:s.tipo,sdp:s.sdp\}\);if\(!current\(\)\)return/);
 assert.match(js,/p.pc.onconnectionstatechange=null;p.pc.close\(\)/);
});

test("Whiteboard: borracha de precisão recorta segmentos, preserva autoria e desfaz",()=>{const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,pts=[[.1,.5],[.9,.5]],path=[[.5,.4],[.5,.6]],parts=api.eraseStroke(pts,path,10);assert.equal(parts.length,2);assert.ok(parts[0].at(-1)[0]<.5);assert.ok(parts[1][0][0]>.5);assert.equal(parts[0][0][0],.1);assert.equal(parts[1].at(-1)[0],.9);assert.equal(api.eraseStroke(pts,[[.5,.1]],10),null);assert.equal(api.eraseStroke([[.5,.5],[.5,.5]],[[.5,.5]],10).length,0);assert.equal(api.eraseStroke([[.2,.2],[.2,.2]],[[.5,.5]],10),null);const r={board:[],boardVer:0};assert.equal(alterarQuadro(r,1,false,"desenhar",{pontos:pts,cor:"#345fc9"}),null);assert.equal(alterarQuadro(r,2,false,"desenhar",{pontos:pts,cor:"#18212e"}),null);const original=r.board[0].id,other=r.board[1].id,version=r.boardVer;assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{boardVer:version,caminho:path,raio:10}),null);assert.equal(r.board.length,3);assert.equal(r.board[0].id,original);assert.equal(r.board[1].autor,1);assert.equal(r.board[2].id,other);assert.equal(JSON.stringify(r.board.slice(0,2).map(o=>o.pontos)),JSON.stringify(parts));assert.equal(r.boardVer,version+1);assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{boardVer:version,caminho:path,raio:10}).status,409);assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{boardVer:r.boardVer,caminho:path,raio:100}).status,400);assert.equal(alterarQuadro(r,1,false,"quadro_undo",{boardVer:r.boardVer}),null);assert.equal(r.board.length,2);assert.equal(JSON.stringify(r.board[0].pontos),JSON.stringify(pts));});
test("Whiteboard: limpar quadro fora de Arquivos e borracha por arraste",()=>{const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8");const start=html.indexOf('<details class="whiteboard-more');const end=html.indexOf("</details>",start);assert.ok(html.indexOf('data-action="clear"',start)>end);assert.match(html,/data-board-eraser-radius/);assert.match(js,/boardAct\("quadro_borracha"/);assert.match(js,/confirm\("Limpar todos os elementos do quadro\?"\)/);});

test("Whiteboard: borracha respeita arrastes longos e limite de fragmentos",()=>{const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,pts=[[0,.5],[1,.5]],path=[[.3,0],[.3,1],[.7,1],[.7,0]];const parts=api.eraseStroke(pts,path,4);assert.equal(parts.length,3);assert.equal(parts[0][0][0],0);assert.equal(parts.at(-1).at(-1)[0],1);assert.equal(api.eraseStroke(pts,pts,4).length,0);const dense=Array.from({length:200},(_,i)=>[i/199,.5]);assert.ok(api.eraseStroke(dense,[[.5,.1],[.5,.9]],4).every(p=>p.length<=200));const r={board:Array.from({length:250},(_,i)=>({id:String(i),rev:1,autor:1,tipo:"traco",pontos:[[.1,.5],[.9,.5]],cor:"#345fc9"})),boardVer:1};assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{boardVer:1,caminho:[[.5,.5]],raio:10}).status,409);assert.equal(r.board.length,250);assert.equal(r.boardVer,1);});

test("Whiteboard: caneta preserva os pontos antigos em traços longos",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,pts=[];
 for(let i=0;i<12000;i++)assert.equal(api.appendStrokePoint(pts,[i/20000,.5+.2*Math.sin(i/15)]),true);
 const prefix=JSON.stringify(pts);for(let i=12000;i<20000;i++)api.appendStrokePoint(pts,[i/20000,.5+.2*Math.sin(i/15)]);
 assert.equal(pts.length,20000);assert.equal(JSON.stringify(pts.slice(0,12000)),prefix);assert.equal(api.appendStrokePoint(pts,[1,1]),false);assert.equal(pts.length,20000);
 const js=readFileSync("frontend/static/js/reunioes.js","utf8");assert.doesNotMatch(js,/drawStroke\.pontos=points\.filter/);assert.match(js,/pendingStroke=d;flushPenFrame\(\);try\{await boardAct\("desenhar",d\)/);
});
test("Whiteboard: traços longos preservados no servidor, arquivo, borracha e histórico",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,pts=Array.from({length:20000},(_,i)=>[Math.round(i/19999*1e6)/1e6,.5]),r={board:[],boardVer:0};
 assert.equal(alterarQuadro(r,1,false,"desenhar",{pontos:pts,cor:"#345fc9"}),null);assert.equal(r.board.length,1);assert.equal(JSON.stringify(r.board[0].pontos),JSON.stringify(pts));
 assert.equal(alterarQuadro(r,1,false,"desenhar",{pontos:Array.from({length:20001},()=>[.1,.1]),cor:"#345fc9"}).status,400);
 const archive=api.toArchive(r.board);assert.equal(archive.itens[0].pontos.length,20000);const target={board:[],boardVer:0};assert.equal(alterarQuadro(target,2,false,"quadro_colar",{arquivo:archive,boardVer:0}),null);assert.equal(JSON.stringify(target.board[0].pontos),JSON.stringify(pts));
 const path=[[.5,.4],[.5,.6]],parts=api.eraseStroke(pts,path,10);assert.equal(parts.length,2);assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{caminho:path,raio:10,boardVer:r.boardVer}),null);assert.equal(JSON.stringify(r.board.map(o=>o.pontos)),JSON.stringify(parts));
 assert.equal(alterarQuadro(r,1,false,"quadro_undo",{boardVer:r.boardVer}),null);assert.equal(JSON.stringify(r.board[0].pontos),JSON.stringify(pts));
 const body=new URLSearchParams({acao:"desenhar",dados:JSON.stringify({pontos:Array.from({length:20000},(_,i)=>[Math.round((.123456+i/1000000)*1e6)/1e6,.654321]),cor:"#345fc9"})}).toString();assert.ok(body.length<2*1024*1024);assert.ok(body.length>256*1024);
});

test("Whiteboard: captura da caneta usa uma transformação fixa e detecta mudança de papel",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,rect={left:100,top:50,width:1000,height:550},frame=api.penCapture(rect);
 assert.equal(JSON.stringify(frame.point(200,160)),JSON.stringify([.1,.2]));assert.equal(frame.matches(rect),true);
 rect.left=200;rect.width=800;assert.equal(frame.matches(rect),false);assert.equal(JSON.stringify(frame.point(200,160)),JSON.stringify([.1,.2]));
 assert.equal(frame.matches({left:100.2,top:50.1,width:1000.1,height:550.1}),true);assert.equal(api.penCapture({width:0,height:550}),null);
 const a={clientX:101,clientY:60},b={clientX:102,clientY:61},event={clientX:103,clientY:62,getCoalescedEvents:()=>[a,b]};const samples=api.pointerSamples(event);assert.equal(samples.length,3);assert.equal(samples[2],event);assert.equal(api.pointerSamples(a)[0],a);
 const points=[];for(const s of samples)api.appendStrokePoint(points,frame.point(s.clientX,s.clientY));assert.equal(points.length,3);assert.equal(points[2][0],.003);
});
test("Whiteboard: desenho adia resize e não atualiza controles a cada evento",()=>{
 const js=readFileSync("frontend/static/js/reunioes.js","utf8"),css=readFileSync("frontend/static/css/whiteboard.css","utf8");
 assert.match(js,/if\(penFrame\)\{boardResizePending=true;return;\}/);assert.match(js,/if\(!penFrame.matches\(canvas.getBoundingClientRect\(\)\)\)\{penInterrupted=true/);
 assert.match(js,/for\(const sample of boardSpace.pointerSamples\(e\)\)appendBoardPoint\(sample\);schedulePenPaint\(\);return/);
 assert.match(js,/if\(penFrame\)return;refreshBoardInspector/);assert.match(js,/pendingStroke=d;flushPenFrame\(\);try/);assert.match(css,/scrollbar-gutter:stable/);
});

test("Whiteboard: transporte ampliado é restrito à rota interna autenticada",()=>{const source=readFileSync("backend/web/uploads.js","utf8");assert.match(source,/limit: "256kb", parameterLimit: 200/);assert.match(source,/limit: "2mb", parameterLimit: 10/);assert.match(source,/req.headers\["x-csrf-token"\] === req.sessao.csrf/);assert.match(source,/\(meetingAction \? meetingBody : urlencoded\)/);});

test("Whiteboard: borracha visual imediata preserva ordem e traços protegidos",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard,calls=[];
 function mock(name){return {canvas:{width:1000,height:550},globalCompositeOperation:"source-over",save(){this.saved=this.globalCompositeOperation;},restore(){this.globalCompositeOperation=this.saved;},setTransform(){},clearRect(){calls.push(name+":clear");},beginPath(){},moveTo(){},lineTo(){},arc(){},fill(){},stroke(){calls.push(name+":"+this.globalCompositeOperation+":"+this.strokeStyle);},drawImage(){calls.push(name+":composite");}};}
 const ctx=mock("main"),layer=mock("layer"),scratch={width:1000,height:550,getContext:()=>layer};
 const ink=[{autor:1,cor:"#111111",pontos:[[.1,.5],[.9,.5]]},{autor:2,cor:"#222222",pontos:[[.1,.5],[.9,.5]]},{autor:1,cor:"#333333",pontos:[[.1,.5],[.9,.5]]}];
 const gesture={version:7,path:[[.5,.5]],radius:10};
 api.drawInk(ctx,ink,gesture,o=>o.autor===1,scratch);
 assert.equal(calls.join("|"),"layer:clear|layer:source-over:#111111|layer:destination-out:#000|main:composite|main:source-over:#222222|layer:clear|layer:source-over:#333333|layer:destination-out:#000|main:composite");
 assert.equal(api.activeEraser(gesture,null,7),gesture);assert.equal(api.activeEraser(null,gesture,7),gesture);assert.equal(api.activeEraser(null,gesture,8),null);assert.equal(api.activeEraser(null,null,7),null);
 assert.equal(ink[0].pontos.length,2);assert.equal(layer.globalCompositeOperation,"source-over");
 const js=readFileSync("frontend/static/js/reunioes.js","utf8");
 assert.match(js,/pendingEraser=gesture;renderBoard\(canvas,true\);try/);
 assert.match(js,/scheduleEraserPaint\(\);return/);assert.doesNotMatch(js,/boardSpace.eraseStroke\(/);
 assert.match(js,/if\(pendingEraser===gesture\)pendingEraser=null/);
});
test("Whiteboard: borracha aceita gesto ampliado e limita o servidor",()=>{
 const r={board:[],boardVer:0};assert.equal(alterarQuadro(r,1,false,"desenhar",{cor:"#345fc9",pontos:[[.1,.5],[.9,.5]]}),null);
 const path=Array.from({length:20000},(_,i)=>[.5,Math.round(i/19999*1e6)/1e6]);assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{boardVer:r.boardVer,caminho:path,raio:10}),null);assert.equal(r.board.length,2);
 assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{boardVer:r.boardVer,caminho:[...path,[.5,1]],raio:10}).status,400);
});

test("Whiteboard: borracha 20 mil pontos em traço longo mantém geometria e histórico",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-whiteboard.js","utf8"),context);const api=context.window.ZenWhiteboard;
 assert.equal(api.MAX_ERASER_POINTS,20000);assert.equal(api.MAX_STROKE_POINTS,20000);
 const r={board:[],boardVer:0},pts=Array.from({length:20000},(_,i)=>[Math.round(i/19999*1e6)/1e6,.5]),path=Array.from({length:20000},(_,i)=>[.5,Math.round(i/19999*1e6)/1e6]);
 assert.equal(alterarQuadro(r,1,false,"desenhar",{pontos:pts,cor:"#345fc9"}),null);const version=r.boardVer;
 assert.equal(alterarQuadro(r,1,false,"quadro_borracha",{boardVer:version,caminho:path,raio:10}),null);assert.equal(r.board.length,2);assert.equal(r.board[0].pontos[0][0],0);assert.equal(r.board[1].pontos.at(-1)[0],1);
 assert.ok(Math.abs(r.board[0].pontos.at(-1)[0]-.4885)<1e-8);assert.ok(Math.abs(r.board[1].pontos[0][0]-.5115)<1e-8);
 assert.equal(alterarQuadro(r,1,false,"quadro_undo",{boardVer:r.boardVer}),null);assert.equal(JSON.stringify(r.board[0].pontos),JSON.stringify(pts));
 const body=new URLSearchParams({acao:"quadro_borracha",dados:JSON.stringify({caminho:path,raio:10,boardVer:r.boardVer})}).toString();assert.ok(body.length<2*1024*1024);
 const js=readFileSync("frontend/static/js/reunioes.js","utf8");assert.match(js,/g.path.length>=boardSpace.MAX_ERASER_POINTS/);assert.doesNotMatch(js,/boardSpace.eraseStroke\(/);
});

test("04C.6.4: geometria do Presenter preserva proporção e zoom",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-presenter-viewport.js","utf8"),context);const api=context.window.ZenMeetPresenterViewport;
 const wide=api.geometry(1200,600,16/9);assert.equal(wide.mode,"page");assert.equal(wide.width,1067);assert.equal(wide.height,600);
 const portrait=api.geometry(1200,600,.75);assert.equal(portrait.mode,"width");assert.equal(portrait.width,920);assert.equal(portrait.height,1227);
 const zoom=api.geometry(1200,600,.75,"page",2);assert.equal(zoom.width,900);assert.equal(zoom.height,1200);assert.equal(zoom.mb,"0px");
 assert.equal(api.geometry(0,600,1),null);assert.equal(api.geometry(1200,600,0),null);
});
test("04C.6.4: exportação anotada e renderização interrompidas entre etapas",async()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-presenter-operations.js","utf8"),context);const api=context.window.ZenMeetPresenterOperations,calls=[];let current=true;
 const doc={documento:"doc",total:2,async render(i){calls.push("render"+i);return {i};}};
 const args={doc,request:async(a,d)=>{calls.push(a+":"+d.documento);return {total:2,paginas:[{indice:1,itens:["mark"]}]};},writerFactory:()=>({async page(c){calls.push("page"+c.i);},finish(){calls.push("finish");return "pdf";}}),compose:async(c,items)=>calls.push("mark"+c.i+items[0]),current:()=>current,progress:(i)=>calls.push("progress"+i)};
 assert.equal(await api.exportPdf(args),"pdf");assert.equal(calls.join(","),"presenter_exportar:doc,progress0,render0,page0,progress1,render1,mark1mark,page1,finish");
 calls.length=0;await assert.rejects(api.renderPage({doc:{async render(){current=false;return {}; }},index:0,encode:async()=>{calls.push("encode");return "jpeg";},current:()=>current}),/encerrada/);assert.equal(calls.length,0);
 current=true;await assert.rejects(api.exportPdf({...args,compose:async()=>{current=false;}}),/interrompida/);assert.equal(calls.includes("page1"),false);assert.equal(calls.includes("finish"),false);
 current=true;assert.equal(await api.renderPage({doc,index:1,encode:async c=>"jpeg"+c.i,current:()=>current}),"jpeg1");
});
test("04C.6.4: módulos Presenter e guardas de sessão na integração",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8");
 for(const name of ["meet-presenter-panels","meet-presenter-viewport","meet-presenter-operations"])assert.ok(html.indexOf("js/"+name+".js")>=0&&html.indexOf("js/"+name+".js")<html.indexOf("js/reunioes.js"));
 assert.match(js,/if\(!current\(\)\)\{await doc.dispose/);assert.match(js,/i<files.length&&joined&&epoch===session/);assert.match(js,/ops.assertCurrent\(current\);const s=await request\("apresentar_pagina"/);assert.match(js,/window.ZenMeetPresenterOperations.exportPdf/);assert.match(js,/function cleanup\(\)\{apresentacaoOcupada=false;iceRelays=\[\];/);assert.match(js,/iceRelays=!sfu&&Array\.isArray\(s\.iceServers\)\?s\.iceServers:\[\]/);
});

test("04C.6.5: fila, filtros e mensagens não lidas",()=>{
 const context={window:{}};for(const name of ["meet-room-chat","meet-people"])vm.runInNewContext(readFileSync("frontend/static/js/"+name+".js","utf8"),context);
 const {ZenMeetRoomChat:chat,ZenMeetPeople:people}=context.window;
 const messages=[{id:"a",autor:1},{id:"b",autor:2},{id:"c",autor:1},{id:"d",autor:3}];assert.equal(chat.unreadCount(messages,"a",1),2);assert.equal(chat.unreadCount(messages,"d",1),0);assert.equal(chat.unreadCount(messages,"missing",1),2);
 const s={host:1,orador:4,participantes:[{id:1,nome:"Ana"},{id:2,nome:"Beto",mao:true,maoDesde:2},{id:3,nome:"Caio",mao:true,maoDesde:1,externo:true},{id:4,nome:"Dora"}]};
 assert.equal(people.sortedPeople(s).map(p=>p.id).join(","),"3,2,4,1");assert.equal(people.sortedPeople(s,"","internal").map(p=>p.id).join(","),"2,4,1");assert.equal(people.sortedPeople(s,"","external").length,1);assert.equal(people.sortedPeople(s,"be","hand")[0].id,2);assert.equal(s.participantes[0].id,1);
});
test("04C.6.5: envio antigo não limpa a nova mensagem nem libera novo envio",async()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-room-chat.js","utf8"),context);
 const field={value:"antiga",focus(){}},send={disabled:false},form={elements:{texto:field},querySelector:()=>send},nodes={"[data-room-chat-form]":form,"[data-room-chat]":{hidden:false},"[data-room-chat-messages]":{replaceChildren(){}},"[data-chat-empty]":{},"[data-chat-badge]":{},"[data-room-chat-count]":{}};
 let epoch=1,resolve;const controller=context.window.ZenMeetRoomChat.create({root:{querySelector:s=>nodes[s]},uid:1,btn:()=>null,act:()=>new Promise(r=>{resolve=r}),isJoined:()=>true,getEpoch:()=>epoch,isVisible:()=>true});
 const event={preventDefault(){}};const old=form.onsubmit(event),finishOld=resolve;assert.equal(send.disabled,true);epoch++;controller.reset();field.value="nova";const next=form.onsubmit(event),finishNext=resolve;finishOld(true);await old;assert.equal(field.value,"nova");assert.equal(send.disabled,true);finishNext(true);await next;assert.equal(field.value,"");assert.equal(send.disabled,false);
});
test("04C.6.5: módulos e isolamento de gravação e convites",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/reunioes.js","utf8");for(const name of ["meet-room-chat","meet-people"])assert.ok(html.indexOf("js/"+name+".js")>=0&&html.indexOf("js/"+name+".js")<html.indexOf("js/reunioes.js"));
 assert.match(js,/const owns=\(\)=>recorder===own&&joined&&epoch===session/);assert.match(js,/type:own.mimeType/);assert.match(js,/if\(recorder===own\)/);assert.match(js,/recorder=null;recordCleanup=null;if\(oldRecorder/);assert.match(js,/const data=await response.json\(\);if\(!current\(\)\)return;internalInvites=data/);assert.match(js,/internalInvites=null;internalInviteBusy=false;internalSelected.clear\(\)/);
});

test("04C.6.6: tokens compartilhados, ordem da cascata e paleta antiga removida",()=>{
 const partial=readFileSync("frontend/templates/parciais/_meet_estilos.html","utf8"),names=[...partial.matchAll(/css\/([\w-]+)\.css/g)].map(m=>m[1]);
 assert.equal(names.length,12);assert.equal(new Set(names).size,names.length);assert.equal(names.at(-2),"meet-theme");assert.equal(names.at(-1),"meet-fluid");
 const css=names.map(n=>readFileSync("frontend/static/css/"+n+".css","utf8")).join("\n");
 assert.doesNotMatch(css,/\.whiteboard-(palette|custom|tool-menu|quick)\b/);
 assert.doesNotMatch(css,/--meet-fluid-active\b/);
 const tokens=readFileSync("frontend/static/css/meet-theme.css","utf8"),fluid=readFileSync("frontend/static/css/meet-fluid.css","utf8");
 for(const [name,value] of [["radius-pill","999px"],["control-size","44px"],["control-compact","40px"],["control-floating","34px"],["control-prejoin","48px"],["room-radius","14px"],["room-control-radius","10px"],["room-panel-radius","14px"],["fluid-duration","150ms"]])assert.ok(tokens.includes("--mt-"+name+":"+value));
 assert.match(fluid,/--mt-radius:var\(--mt-room-radius\)/);assert.match(fluid,/width:var\(--mt-control-size\);height:var\(--mt-control-size\)/);assert.match(fluid,/width:var\(--mt-control-compact\)/);assert.match(fluid,/width:var\(--mt-control-floating\)/);
 assert.match(fluid,/\.meet-join\{border-radius:var\(--meet-fluid-round\)!important/);assert.doesNotMatch(tokens,/\.meet-join-actions \.meet-join\{[^}]*border-radius:[^}]*!important/);
 assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/whiteboard-viewport canvas\[data-board\]\{transition:none!important;animation:none!important\}/);
 assert.match(fluid,/\.wb-color-tools\{/);assert.match(fluid,/\.wb-eraser-tools\{/);
});

test("Presenter: traços e borracha 20 mil, autoria e fontes",()=>{
 const r={host:1,apresentacao:{id:"p1",indice:0},anotPaginas:new Map(),anotPermissao:true,anotVersao:0,presentes:new Map()};let id=0;const uuid=()=>String(++id),pts=Array.from({length:20000},(_,i)=>[Math.round(i/19999*1e6)/1e6,.5]),path=Array.from({length:20000},(_,i)=>[.5,Math.round(i/19999*1e6)/1e6]);
 const add=(uid,t,p,props={})=>alterarAnotacoes(r,uid,"anot_adicionar",{pagina:"p1",tipo:t,pontos:p,espessura:4,cor:"#345fc9",...props},uuid);
 assert.equal(add(2,"pen",pts),null);assert.equal(add(1,"highlight",[[.1,.5],[.9,.5]]),null);assert.equal(add(2,"text",[[.2,.2]],{texto:"Teste",familiaFonte:"georgia",fonte:36,negrito:false}),null);
 assert.equal(add(2,"pen",[...pts,[.1,.1]]).status,400);assert.equal(add(2,"text",[[.2,.2]],{texto:"X",familiaFonte:"url(evil)"}).status,400);
 const v=r.anotVersao;assert.equal(alterarAnotacoes(r,2,"anot_borracha",{pagina:"p1",versao:v,caminho:path,raio:10,altura:1500},uuid),null);const items=estadoAnotacoes(r).itens;assert.equal(items.length,4);assert.equal(items[2].tipo,"highlight");assert.equal(items[3].familiaFonte,"georgia");assert.equal(items[3].fonte,36);assert.equal(items[3].negrito,false);assert.ok(Math.abs(items[0].pontos.at(-1)[0]-.488)<1e-6);
 assert.equal(alterarAnotacoes(r,2,"anot_borracha",{pagina:"p1",versao:v,caminho:path,raio:10,altura:1500},uuid).status,409);assert.equal(alterarAnotacoes(r,1,"anot_undo",{pagina:"p1"},uuid),null);assert.equal(JSON.stringify(estadoAnotacoes(r).itens[0].pontos),JSON.stringify(pts));
});

test("Presenter: barra lateral e reutilização do motor de captura",()=>{
 const html=readFileSync("frontend/templates/paginas/reuniao.html","utf8"),js=readFileSync("frontend/static/js/meet-anotacoes.js","utf8"),css=readFileSync("frontend/static/css/presenter-studio.css","utf8");
 const start=html.indexOf('class="wb-toolrail presenter-annotation-rail"'),end=html.indexOf("</aside>",start),rail=html.slice(start,end);
 assert.ok(start>html.indexOf('class="presenter-workspace studio-workspace"'));assert.ok(end<html.indexOf('data-slide tabindex'));
 for(const t of ["pan","pen","highlight","line","arrow","rect","ellipse","text","erase","laser","note","comment","delete"])assert.ok(rail.includes('data-anot-tool="'+t+'"'));
 assert.equal((rail.match(/data-anot-swatch=/g)||[]).length,4);assert.match(rail,/data-anot-hue/);assert.match(rail,/data-anot-radius/);assert.match(rail,/data-anot-font-size/);
 assert.match(js,/board\(\)\.penCapture/);assert.match(js,/board\(\)\.appendStrokePoint/);assert.doesNotMatch(js,/pts\.filter\(\(_,i\)=>i%2/);assert.match(js,/pending=g;paint\(\);try/);assert.match(js,/maskUnits:"userSpaceOnUse"/);assert.match(js,/free\(i.tipo\)&&editable\(i\)/);
 assert.match(css,/data-tool=delete\] \[data-anot-id\]\{pointer-events:visiblePainted\}/);assert.match(js,/for\(const item of items\)draw\(item,overlay/);assert.match(html,/data-presenter-history hidden/);
});

test("Presenter: prévia da borracha durante gesto e salvamento, caneta preservada",async()=>{
 const nodes=new Map(),frames=new Map();let frameId=0,resolveSend;
 function element(type){return {type,attrs:{},children:[],dataset:{},style:{},hidden:false,events:{},value:"",setAttribute(k,v){this.attrs[k]=String(v)},removeAttribute(k){delete this.attrs[k]},append(...es){this.children.push(...es)},replaceChildren(...es){this.children=es},get firstChild(){return this.children[0]},get lastChild(){return this.children.at(-1)},addEventListener(k,fn){this.events[k]=fn},getAttribute(k){return this.attrs[k]},getBoundingClientRect(){return {left:0,top:0,width:1000,height:550}},setPointerCapture(){},focus(){},classList:{contains(){return false}}};}
 const doc={querySelector:()=>({content:"2"}),createElementNS:(ns,t)=>element(t),createElement:()=>({getContext:()=>({measureText:t=>({width:t.length*10})})})};
 function node(s){if(!nodes.has(s))nodes.set(s,element(s));return nodes.get(s);}
 const buttons=["pen","erase","pan"].map(t=>Object.assign(element("button"),{dataset:{anotTool:t}}));
 const root={ownerDocument:doc,dataset:{external:"0"},querySelector:node,querySelectorAll:s=>s==="[data-anot-tool]"?buttons:[]};
 node("[data-anot-color]").value="#345fc9";node("[data-anot-size]").value="4";node("[data-anot-radius]").value="10";
 const ctx={window:{},document:doc,clearTimeout(){},requestAnimationFrame:fn=>{frames.set(++frameId,fn);return frameId},cancelAnimationFrame:id=>frames.delete(id)};
 for(const name of ["meet-whiteboard","meet-anotacoes"])vm.runInNewContext(readFileSync("frontend/static/js/"+name+".js","utf8"),ctx);
 const calls=[];const api=ctx.window.ZenMeetAnnotations(root,{host:false,status(){},send:(a,d)=>{calls.push({a,d});return new Promise(r=>resolveSend=r)}});
 const items=[{id:"own",autor:2,tipo:"pen",pontos:[[.1,.5],[.9,.5]],cor:"#345fc9",espessura:4},{id:"protected",autor:3,tipo:"pen",pontos:[[.1,.6],[.9,.6]],cor:"#345fc9",espessura:4}];
 const state=(v,itens)=>({id:"p1",anotacoes:{versao:v,liberado:true,itens}});
 const paper=element("paper"),img=Object.assign(element("img"),{naturalWidth:1000,naturalHeight:550});api.attach(paper,img);api.update(state(1,items));
 const svg=paper.firstChild,mask=svg.children[0].firstChild,layer=svg.children[1],path=mask.children[1],event=(x,y)=>({pointerId:1,button:0,clientX:x,clientY:y,preventDefault(){}});
 buttons[1].onclick();svg.events.pointerdown(event(500,275));assert.equal(layer.children[0].attrs.mask,"url(#presenter-erase-mask)");assert.equal(layer.children[1].attrs.mask,undefined);assert.ok(path.attrs.d);
 svg.events.pointermove(event(510,280));for(const [i,fn] of [...frames]){frames.delete(i);fn();}assert.match(path.attrs.d,/L/);
 const done=svg.events.pointerup(event(520,285));assert.equal(calls[0].a,"anot_borracha");assert.equal(calls[0].d.caminho.length,3);assert.ok(path.attrs.d);assert.equal(layer.children[0].attrs.mask,"url(#presenter-erase-mask)");
 api.update(state(2,items));assert.equal(layer.children[0].attrs.mask,undefined);resolveSend(true);await done;
 buttons[0].onclick();svg.events.pointerdown(event(0,100));const samples=Array.from({length:20000},(_,i)=>event((i+1)/21,100+Math.sin(i/10)*10));svg.events.pointermove({...samples.at(-1),getCoalescedEvents:()=>samples});const pen=svg.events.pointerup(samples.at(-1));assert.equal(calls[1].a,"anot_adicionar");assert.equal(calls[1].d.pontos.length,20000);assert.equal(calls[1].d.pontos[0][0],0);assert.ok(calls[1].d.pontos[100][0]>0);resolveSend(true);await pen;
});


test("Presenter: navegação por arraste, zoom ancorado e cancelamento",()=>{
 const events={},attrs=new Set(),controls=new Map();let captured=null;
 const overlay={dataset:{tool:"pan"}},image={naturalWidth:1000,naturalHeight:1500},paper={style:{},isConnected:true,querySelector:()=>overlay};
 const view={clientWidth:500,clientHeight:300,clientLeft:0,clientTop:0,scrollLeft:0,scrollTop:0,scrollWidth:1000,scrollHeight:1500,
  ownerDocument:{defaultView:{getComputedStyle:()=>({paddingLeft:"0",paddingRight:"0",paddingTop:"0",paddingBottom:"0"})}},
  querySelector:s=>s==="img"?image:paper,getBoundingClientRect:()=>({left:0,top:0,width:500,height:300}),
  addEventListener:(k,f)=>events[k]=f,setAttribute:k=>attrs.add(k),removeAttribute:k=>attrs.delete(k),
  setPointerCapture:id=>{captured=id},hasPointerCapture:id=>captured===id,releasePointerCapture:()=>{captured=null}};
 paper.getBoundingClientRect=()=>({left:-view.scrollLeft,top:-view.scrollTop,width:parseFloat(paper.style.width)||500,height:parseFloat(paper.style.height)||750});
 const root={querySelector:s=>{if(s==="[data-slide]")return view;if(!controls.has(s))controls.set(s,{});return controls.get(s);},querySelectorAll:()=>[]};
 const context={window:{},requestAnimationFrame:()=>1,cancelAnimationFrame(){}};
 vm.runInNewContext(readFileSync("frontend/static/js/meet-presenter-viewport.js","utf8"),context);
 const api=context.window.ZenMeetPresenterViewport.create({root});
 api.adjustDoc("auto",2,{resetPosition:true});view.scrollLeft=200;view.scrollTop=300;
 const before=paper.getBoundingClientRect(),anchor=[(250-before.left)/before.width,(150-before.top)/before.height];
 api.adjustDoc("auto",2.5);
 const after=paper.getBoundingClientRect();
 assert.ok(Math.abs(after.left+anchor[0]*after.width-250)<1e-8);
 assert.ok(Math.abs(after.top+anchor[1]*after.height-150)<1e-8);
 const e=(x,y,id=1,type="mouse")=>({target:{closest:()=>paper},button:0,pointerId:id,pointerType:type,clientX:x,clientY:y,preventDefault(){}});
 const left=view.scrollLeft,top=view.scrollTop;
 events.pointerdown(e(200,150));assert.equal(captured,1);assert.ok(attrs.has("data-doc-panning"));
 events.pointermove(e(150,100,2));assert.equal(view.scrollLeft,left);
 events.pointermove(e(150,100));assert.equal(view.scrollLeft,left+50);assert.equal(view.scrollTop,top+50);
 events.pointercancel(e(150,100));assert.equal(captured,null);assert.ok(!attrs.has("data-doc-panning"));
 overlay.dataset.tool="pen";events.pointerdown(e(200,150));assert.equal(captured,null);
 overlay.dataset.tool="pan";events.pointerdown(e(200,150,1,"touch"));assert.equal(captured,null);
 events.pointerdown(e(200,150));api.reset();assert.equal(captured,null);
 controls.get("[data-doc-reset]").onclick();assert.equal(view.scrollLeft,0);assert.equal(view.scrollTop,0);
});

test("Presenter: tipografia e estados de navegação reutilizam o Whiteboard",()=>{
 const source=readFileSync("frontend/static/js/meet-anotacoes.js","utf8");
 assert.match(source,/board\(\)\.fontFamily\(/);
 assert.doesNotMatch(source,/const families=\{/);
 const css=readFileSync("frontend/static/css/presenter-studio.css","utf8");
 assert.match(css,/data-doc-panning/);assert.match(css,/cursor:grabbing/);
});


test("05.2.1: política de três camadas, destaque único e vídeo fora de tela",()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-media.js","utf8"),ctx);const api=ctx.window.ZenMeetMedia;
 const presets={h360:{height:360},h720:{height:720},h1080:{height:1080}},sources={Microphone:"mic",Camera:"cam",ScreenShare:"screen"};
 const camera=api.publishOptions("cam",sources,presets),screen=api.publishOptions("share",sources,presets);
 assert.equal(camera.videoCodec,"vp8");assert.equal(camera.simulcast,true);assert.equal(camera.videoEncoding.maxFramerate,30);assert.equal(camera.videoSimulcastLayers.map(x=>x.height).join(","),"360,720");assert.equal(screen.screenShareEncoding.maxFramerate,30);assert.equal(screen.screenShareSimulcastLayers.map(x=>x.height).join(","),"360,720");assert.equal(api.publishOptions("mic",sources).simulcast,false);assert.throws(()=>api.publishOptions("cam",sources),/SDK/);
 const visible=new Set([1,2,3,4]);const input={visible,sharing:3,pinned:2,designated:4,active:1,layout:"speaker",uid:1};
 assert.equal(api.focusId(input),3);assert.equal(api.focusId({...input,sharing:null}),2);assert.equal(api.focusId({...input,sharing:null,pinned:null}),4);assert.equal(api.focusId({...input,sharing:null,pinned:null,designated:99}),1);assert.equal(api.focusId({...input,sharing:null,pinned:null,layout:"gallery"}),null);
 for(const [id,focus,expected] of [[3,3,"highlight"],[2,3,"thumbnail"],[2,null,"standard"],[9,3,"off"]])assert.equal(api.receptionProfile({id,visible,focus}),expected);
 const js=readFileSync("frontend/static/js/reunioes.js","utf8");assert.match(js,/qualities=\{highlight:L.VideoQuality.HIGH,thumbnail:L.VideoQuality.LOW,standard:L.VideoQuality.MEDIUM\}/);assert.match(js,/core.videoConstraints\(sfu\?"fullhd":mediaPrefs.quality,selected\)/);
});


test("05.2.2: paginação cobre 60 e 80 sem duplicar nem exceder os limites",()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-media.js","utf8"),ctx);const api=ctx.window.ZenMeetMedia;
 for(const count of [7,60,80]){
  const ids=Array.from({length:count},(_,i)=>i+1),base={ids,uid:1,layout:"speaker",active:count};
  for(const config of [base,{...base,layout:"gallery"},{...base,railOnly:true}]){
   const first=api.cameraPage(config),seen=new Set();for(let page=0;page<first.pages;page++){
    const plan=api.cameraPage({...config,page});assert.equal(plan.page,page);assert.ok(plan.visible.size<=(config.railOnly?4:plan.focus!==null?5:9));
    if(plan.focus!==null)assert.ok(plan.visible.has(count));
    for(const id of plan.visible){if(id===plan.focus)continue;assert.ok(!seen.has(id));seen.add(id);}
   }
   assert.equal(seen.size,count-(first.focus===null?0:1));assert.equal(api.cameraPage({...config,page:999}).page,first.pages-1);
  }
  const hidden=api.cameraPage({...base,railHidden:true});assert.equal(hidden.visible.size,0);
  const departed=api.cameraPage({...base,ids:ids.slice(0,-1),pinned:999});assert.equal(departed.focus,null);
 }
 const options={ids:[1,2,3,4,5,6,7],uid:1,layout:"speaker",sharing:7,pinned:6,designated:5,active:4};assert.equal(api.cameraPage(options).focus,7);assert.equal(api.cameraPage({...options,sharing:null}).focus,6);
});
test("05.2.2: áudio de todos, cancelamento de vídeo pendente e qualidade por página",()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-media.js","utf8"),ctx);const api=ctx.window.ZenMeetMedia;
 const calls=[],make=(id,kind)=>({kind,isSubscribed:false,setSubscribed(v){calls.push([id,kind,"sub",v]);},setVideoQuality(q){calls.push([id,kind,"quality",q]);},setVideoFPS(f){calls.push([id,kind,"fps",f]);}});
 const participants=Array.from({length:59},(_,i)=>({identity:String(i+2),trackPublications:new Map([["audio",make(i+2,"audio")],["video",make(i+2,"video")]])}));
 const base={ids:Array.from({length:60},(_,i)=>i+1),uid:1,layout:"speaker",active:60};const desired=new WeakMap(),requested=new WeakMap(),qualities={highlight:2,standard:1,thumbnail:0};
 const update=opts=>api.reconcileSubscriptions({participants,plan:api.cameraPage({...base,...opts}),qualities,desired,requested});
 update({page:0});assert.equal(calls.filter(x=>x[1]==="audio"&&x[2]==="sub"&&x[3]).length,59);assert.equal(calls.filter(x=>x[1]==="video"&&x[2]==="sub"&&x[3]).length,4);assert.ok(calls.some(x=>x[0]===60&&x[2]==="quality"&&x[3]===2));
 const n=calls.length;update({page:0});assert.equal(calls.length,n,"Atualização idempotente mesmo durante negociação");
 update({page:1});assert.ok(calls.slice(n).some(x=>x[0]===2&&x[1]==="video"&&x[2]==="sub"&&x[3]===false));assert.ok(calls.slice(n).some(x=>x[0]===5&&x[1]==="video"&&x[2]==="sub"&&x[3]===true));
 const next=calls.length;update({page:1,railHidden:true});assert.ok(calls.slice(next).some(x=>x[0]===60&&x[1]==="video"&&x[2]==="sub"&&x[3]===false));assert.ok(calls.every(x=>x[1]!=="audio"||x[3]===true));
 update({page:0,railOnly:true});assert.ok(calls.slice(next).filter(x=>x[2]==="quality").every(x=>x[3]===0));
});


test("05.2.4: recuperação limitada, estados HTTP e mídia independentes e falhas definitivas",()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-session.js","utf8"),ctx);const api=ctx.window.ZenMeetSession;
 assert.match(api.recoveryNotice({offline:true,failures:2}),/internet/);assert.match(api.recoveryNotice({failures:2}),/sala instável/);assert.match(api.recoveryNotice({failures:0,mediaSince:0}),/áudio e vídeo/);assert.equal(api.recoveryNotice({}),"");
 assert.equal(api.recoveryExpired({now:44999,lastPollOK:0,failures:1}),false);assert.equal(api.recoveryExpired({now:45000,lastPollOK:0,failures:1}),true);assert.equal(api.recoveryExpired({now:45000,lastPollOK:44999,mediaSince:0}),true);assert.equal(api.recoveryExpired({now:99999,lastPollOK:0,failures:0}),false);
 for(const status of [401,403,404,409])assert.equal(api.terminalStatus(status),true);for(const status of [undefined,429,500,503])assert.equal(api.terminalStatus(status),false);
});
test("05.2.4: oferta ICE não enviada faz rollback e permite nova tentativa",async()=>{
 const ctx={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-media.js","utf8"),ctx);const api=ctx.window.ZenMeetMedia;
 const pc={signalingState:"stable",localDescription:null,async createOffer(options){assert.equal(options.iceRestart,true);return {type:"offer",sdp:"teste"};},async setLocalDescription(d){this.localDescription=d;this.signalingState=d.type==="rollback"?"stable":"have-local-offer";}};
 await assert.rejects(api.restartOffer(pc,async()=>{throw Error("rede");},()=>true),/rede/);assert.equal(pc.signalingState,"stable");assert.equal(pc.localDescription.type,"rollback");
 assert.equal(await api.restartOffer(pc,async sdp=>assert.equal(sdp,"teste"),()=>true),true);
 assert.equal(await api.restartOffer(pc,async()=>assert.fail(),()=>true),false);
});
