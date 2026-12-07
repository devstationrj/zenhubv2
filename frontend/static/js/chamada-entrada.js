(function(){
"use strict";
if(document.querySelector("[data-meet]"))return;
const csrf=document.querySelector('meta[name="csrf-token"]')?.content;if(!csrf)return;
const card=document.createElement("aside");card.className="zen-incoming";card.hidden=true;card.setAttribute("role","status");
const title=document.createElement("strong"),desc=document.createElement("span"),actions=document.createElement("div"),yes=document.createElement("a"),no=document.createElement("button"),sound=document.createElement("button");
actions.className="actions";yes.className="btn primary";yes.textContent="Atender";no.className="btn";no.textContent="Recusar";no.type="button";sound.className="btn tiny ghost";sound.type="button";sound.textContent="Ativar som";sound.onclick=()=>window.ZenCallTone?.unlock();actions.append(yes,no,sound);card.append(title,desc,actions);document.body.append(card);
let current=null,busy=false,accepted=null,acceptedUntil=0;const tab=String(Date.now())+Math.random(),key="zen-call-ring:"+document.querySelector('meta[name="usuario-id"]')?.content;
function ring(id){if(!window.ZenCallTone?.ready()){window.ZenCallTone?.start("incoming");return;}try{const lease=JSON.parse(localStorage.getItem(key)||"null");if(lease&&lease.id===id&&lease.tab!==tab&&lease.until>Date.now()){window.ZenCallTone?.stop();return;}localStorage.setItem(key,JSON.stringify({id,tab,until:Date.now()+5500}));}catch{}window.ZenCallTone?.start("incoming");}
function hide(){window.ZenCallTone?.stop();current=null;card.hidden=true;try{if(JSON.parse(localStorage.getItem(key)||"null")?.tab===tab)localStorage.removeItem(key);}catch{}}
yes.addEventListener("click",()=>{accepted=current?.id;acceptedUntil=Date.now()+12000;hide();});
no.onclick=async()=>{if(!current||busy)return;busy=true;try{const r=await fetch("/chat/chamadas/recusar/",{method:"POST",headers:{"X-CSRF-Token":csrf},body:new URLSearchParams({sala:current.id})});if(r.ok||r.status===404)hide();}catch{}finally{busy=false;}};
async function tick(){if(busy)return;busy=true;try{const r=await fetch("/chat/chamadas/recebidas/",{cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(6000)});if(!r.ok){hide();return;}const d=await r.json(),c=d.convites[0];if(!c){accepted=null;hide();return;}if(c.id===accepted&&Date.now()<acceptedUntil)return;if(c.id!==current?.id){current=c;title.textContent=c.titulo;desc.textContent=c.nome+(c.grupo?" · "+c.conversa:"");yes.href=c.link;card.hidden=false;}ring(c.id);}catch{}finally{busy=false;}}
tick();setInterval(tick,2000);window.addEventListener("pagehide",hide);
})();
