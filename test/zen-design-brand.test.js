import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const css=read("frontend/static/css/zen-brand.css");
const paleta=css.match(/:root\s*\{([\s\S]*?)\}/)[1];
const noite=css.match(/:root\[data-tema="noite"\]\s*\{([\s\S]*?)\}/)[1];
const tokens=s=>Object.fromEntries([...s.matchAll(/(--[\w-]+):\s*(#[\da-f]{6})\s*;/gi)].map(m=>[m[1],m[2]]));
const lum=h=>{const c=h.slice(1).match(/../g).map(v=>parseInt(v,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return c[0]*.2126+c[1]*.7152+c[2]*.0722;};
const contraste=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
test("Design 3.0 mantém marca azul, contrastes de texto e ações nos dois temas",()=>{
 const dia=tokens(paleta),escuro={...dia,...tokens(noite)};
 assert.equal(dia["--zen-brand"],"#0755c5");assert.equal(dia["--zen-brand-cyan"],"#009fdc");
 for(const t of [dia,escuro]){
  for(const bg of ["--zen-bg","--zen-surface","--zen-selected"])for(const fg of ["--zen-text","--zen-muted","--zen-link"])assert.ok(contraste(t[fg],t[bg])>=4.5,fg+" sobre "+bg);
  for(const bg of ["--zen-action","--zen-action-hover"])assert.ok(contraste(t["--zen-action-text"],t[bg])>=4.5);
 }
});
test("Entradas independentes carregam os tokens compartilhados antes das superfícies",()=>{
 // Login, 2FA, pedido de acesso e pesquisa têm <html> próprio: sem zen-brand.css os tokens do painel ficam vazios.
 for(const [p,css] of [["base.html","painel.css"],["meet-externo-base.html","painel.css"],["paginas/insights-tv.html","insights-tv.css"],["paginas/entrar.html","painel.css"],["paginas/mfa-login.html","painel.css"],["paginas/pedir_acesso.html","painel.css"],["paginas/pesquisa.html","painel.css"]]){
  const h=read("frontend/templates/"+p);assert.ok(h.includes("css/zen-brand.css"),p+" sem zen-brand.css");assert.ok(h.indexOf("css/zen-brand.css")<h.indexOf("css/"+css),p+" carrega zen-brand.css depois de "+css);
 }
});
test("Folhas do portal não apagam a seta do select com o atalho background",()=>{
 // painel.css desenha a seta com background-image; `background:` numa regra posterior a remove (tema noite, filtros do quadro).
 // As folhas das reuniões entram depois das do portal (parciais/_meet_estilos.html) e valem pela mesma regra.
 const base=read("frontend/templates/base.html")+read("frontend/templates/parciais/_meet_estilos.html"),folhas=[...base.matchAll(/estatico\('(css\/[\w-]+\.css)'\)/g)].map(m=>m[1]);
 // Só conta o que vem depois da regra da seta, na ordem em que base.html carrega as folhas.
 let seta=false;
 for(const f of folhas){
  const semComentarios=read("frontend/static/"+f).replace(/\/\*[\s\S]*?\*\//g,"");
  for(const [,seletor,corpo] of semComentarios.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
   if(!/(^|[\s,>+~(])select(?![\w-])/.test(seletor))continue;
   if(/background-image\s*:\s*var\(--seta-select\)/.test(corpo)){seta=true;continue;}
   if(seta)assert.ok(!/(^|;)\s*background\s*:/.test(corpo),f+": "+seletor.trim().slice(0,80));
  }
 }
 assert.ok(seta,"regra da seta do select não encontrada");
});
test("Agenda: o dia comum não usa o mesmo tom do dia de hoje",()=>{
 // No Design 3.0, --surface-3 e --hoje-bg passaram a apontar para o mesmo token: todo dia parecia selecionado.
 const folha=read("frontend/static/css/area-trabalho.css").replace(/\/\*[\s\S]*?\*\//g,""),painel=read("frontend/static/css/painel.css");
 const apelidos=new Map();
 for(const [,nome,alvo] of painel.matchAll(/(--[\w-]+)\s*:\s*var\((--[\w-]+)\)/g))if(!apelidos.has(nome))apelidos.set(nome,alvo);
 const resolver=t=>{for(let i=0;i<8&&apelidos.has(t);i++)t=apelidos.get(t);return t;};
 const fundo=seletor=>{
  const regra=[...folha.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(m=>m[1].split(",").some(s=>s.trim()===seletor)&&/(^|;)\s*background(-color)?\s*:/.test(m[2])).pop();
  assert.ok(regra,"sem fundo definido: "+seletor);
  return resolver(regra[2].match(/background(?:-color)?\s*:\s*var\((--[\w-]+)\)/)[1]);
 };
 for(const [dia,hoje] of [[".mes-dia",".mes-dia.today"],[".day",".day.today"]])assert.notEqual(fundo(dia),fundo(hoje),dia+" e "+hoje+" com o mesmo tom");
});
