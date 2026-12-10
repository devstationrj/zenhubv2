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
 for(const [p,css] of [["base.html","painel.css"],["meet-externo-base.html","painel.css"],["paginas/insights-tv.html","insights-tv.css"]]){
  const h=read("frontend/templates/"+p);assert.ok(h.includes("css/zen-brand.css"));assert.ok(h.indexOf("css/zen-brand.css")<h.indexOf("css/"+css));
 }
});
