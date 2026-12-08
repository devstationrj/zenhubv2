import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=name=>readFileSync("frontend/static/css/"+name,"utf8");
function tokens(css,selector){
 const start=css.indexOf(selector);assert.ok(start>=0);const open=css.indexOf("{",start),end=css.indexOf("}",open);
 return Object.fromEntries([...css.slice(open,end).matchAll(/--([\\w-]+):\\s*(#[0-9a-f]{6})(?=[;\\s])/gi)].map(m=>[m[1],m[2]]));
}
function luminance(hex){assert.match(hex,/^#[a-f\\d]{6}$/i);return hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
test("Zen Seguros: paleta institucional e contraste dos tokens em ambos os temas",()=>{
 const portal=read("painel.css"),room=read("meet-theme.css");
 for(const selector of [":root{",':root[data-tema="noite"]{']){
  const p=tokens(portal,selector),m=tokens(room,selector);
  for(const [a,b] of [["ground","bg"],["surface","surface"],["surface-2","raised"],["surface-3","control"],["accent-soft","selected"],["ink","ink"],["muted","muted"]])assert.equal(p[a],m["mt-"+b],selector+" "+a);
  for(const [a,b,min] of [["ink","surface",4.5],["muted","surface-2",4.5],["faint","ground",4.5],["accent-ink","accent-soft",4.5],["line-strong","white",3]])assert.ok(contrast(p[a],p[b])>=min,selector+" "+a+"/"+b);
  assert.ok(contrast("#ffffff",p.accent)>=4.5,selector+" ação primária");
 }
});
