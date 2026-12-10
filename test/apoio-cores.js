import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

// Resolve aliases dos tokens de marca; os limiares de contraste permanecem.
export function coresTema(css,tema,prefixo=""){
 const brand=readFileSync("frontend/static/css/zen-brand.css","utf8");
 const parse=(s,sel)=>{
  const i=s.indexOf(sel);assert.ok(i>=0,sel);
  const open=s.indexOf("{",i),end=s.indexOf("}",open);
  return Object.fromEntries([...s.slice(open,end).matchAll(/--([\w-]+):\s*([^;]+);/g)].map(m=>[m[1],m[2].trim()]));
 };
 const base=s=>({...parse(s,":root"),...(tema==="noite"?parse(s,':root[data-tema="noite"]'): {})});
 const raw={...base(brand),...base(css)};
 const resolve=(key,seen=[])=>{
  assert.ok(!seen.includes(key),"Token circular: "+key);const v=raw[key];assert.ok(v,"Token ausente: "+key);
  const alias=v.match(/^var\(--([\w-]+)\)$/);
  return alias?resolve(alias[1],[...seen,key]):v;
 };
 return Object.fromEntries(Object.keys(raw).filter(k=>k.startsWith(prefixo)).map(k=>[k.slice(prefixo.length),resolve(k)]).filter(([,v])=>/^#[0-9a-f]{6}$/i.test(v)));
}
