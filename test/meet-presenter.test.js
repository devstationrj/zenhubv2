import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import vm from "node:vm";
import {subir} from "./apoio-web.js";
import {guardarPagina,trocarDocumento,paginaDisponivel,paginasDisponiveis,presenterControl,alterarControlePresenter} from "../backend/web/meet-biblioteca.js";
import {alterarAnotacoes,estadoAnotacoes} from "../backend/web/meet-anotacoes.js";
import {alterarFluxo,alterarQuadro,boardHistoryState} from "../backend/web/meet-fluxograma.js";
import {urlGoogleSlides} from "../backend/web/meet-apresentacoes.js";
test("scripts do presenter têm sintaxe válida",()=>{
 for(const path of ["frontend/static/js/reunioes.js","frontend/static/js/meet-anotacoes.js","frontend/static/js/meet-importar.js","frontend/static/js/meet-exportar.js","frontend/static/js/meet-whiteboard.js","frontend/static/js/meet-core.js"])execFileSync(process.execPath,["--check",path]);
});
test("Meetings Core: perfis, preferências, qualidade, volume e recuperação",()=>{
 const context={window:{}};vm.runInNewContext(readFileSync("frontend/static/js/meet-core.js","utf8"),context);
 const core=context.window.ZenMeetCore;
 assert.equal(core.preferences({quality:"invalid"}).quality,"balanced");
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
 for(const source of css)for(const m of source.matchAll(/var\((--mt-[\w-]+)/g))assert.ok(defined.has(m[1]),m[1]+" indefinido");
 const parse=s=>Object.fromEntries([...s.matchAll(/--mt-([\w-]+):(#(?:[\da-f]{6}))\b/gi)].map(m=>[m[1],m[2]]));
 const day=parse(tokens.slice(tokens.indexOf(":root{"),tokens.indexOf(':root[data-tema'))),night={...day,...parse(tokens.slice(tokens.indexOf(':root[data-tema'),tokens.indexOf('.meet-room,.meet-public-page')))};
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
 assert.equal(hostPage.status,200);assert.equal(memberPage.status,200);
 for(const page of [hostPage,memberPage]){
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
  assert.match(page.texto,/class="studio-button studio-annotation-trigger"/);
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
