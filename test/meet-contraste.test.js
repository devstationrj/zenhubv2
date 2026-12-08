import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const css=readFileSync("frontend/static/css/meet-theme.css","utf8");
function colors(block){return Object.fromEntries([...block.matchAll(/--mt-([\w-]+):\s*(#[0-9a-f]{6})(?=[;\s])/gi)].map(m=>[m[1],m[2]]));}
function luminance(hex){assert.match(hex,/^#[a-f\d]{6}$/i);return hex.slice(1).match(/../g).map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);}
function contrast(a,b){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
test("05.7.3: contraste dos tokens de reunião em ambos os temas",()=>{
 const day=colors(css.match(/:root\{([^}]+)\}/)[1]),night={...day,...colors(css.match(/:root\[data-tema="noite"\]\{([^}]+)\}/)[1])};
 const pairs=[["ink","surface",4.5],["muted","surface",4.5],["muted","control",4.5],["accent","selected",4.5],["on-accent","accent",4.5],["danger-ink","danger-soft",4.5],["on-danger","danger",4.5],["warn","warn-soft",4.5],["workspace-muted","workspace",4.5],["focus","surface",3],["line-strong","field",3],["line-strong","hover",3]];
 for(const [theme,tokens] of Object.entries({day,night}))for(const [fg,bg,min] of pairs){const ratio=contrast(tokens[fg],tokens[bg]);assert.ok(ratio>=min,theme+" "+fg+"/"+bg+" "+ratio.toFixed(2)+" < "+min);}
});
