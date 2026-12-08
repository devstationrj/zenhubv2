(function(){
"use strict";
const form=document.querySelector("[data-meet-invite-form]");if(!form)return;
const all=form.querySelector("[data-meet-all]"),clear=form.querySelector("[data-meet-clear]"),count=form.querySelector("[data-meet-count]"),warning=form.querySelector("[data-meet-warning]");
const notice=form.querySelector("[data-meet-notice]");
const inviteLimit=Number(form.dataset.inviteLimit||100);
const people=[...form.querySelectorAll('input[name="convidados"]')];
const groups=[...form.querySelectorAll("[data-meet-group]")].map(el=>({box:el.querySelector("[data-meet-sector]"),count:el.querySelector("[data-meet-sector-count]"),people:[...el.querySelectorAll('input[name="convidados"]')]}));
const search=form.querySelector("[data-invite-search]"),sector=form.querySelector("[data-invite-sector]"),review=form.querySelector("[data-invite-selected-list]"),normalize=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const buttons=[...form.querySelectorAll('button[name="modo"]')],capacity=form.querySelector('[name="limite"]');
const limit=()=>Number(capacity?.value||form.dataset.limit||6);
const selected=()=>people.filter(p=>p.checked).length;
function master(box,items){
 const n=items.filter(p=>p.checked).length;box.checked=items.length>0&&n===items.length;box.indeterminate=n>0&&n<items.length;return n;
}
function filter(){
 const q=normalize(search?.value.trim()),s=sector?.value||"";let total=0;
 for(const g of groups){const el=g.box.closest("[data-meet-group]"),sectorMatch=!s||el.dataset.inviteGroup===s,groupMatch=normalize(el.dataset.inviteName).includes(q);let visible=0;
 for(const p of g.people){const row=p.closest("[data-invite-person]"),show=sectorMatch&&(!q||groupMatch||normalize(row.dataset.name).includes(q));row.hidden=!show;if(show)visible++;}
 el.hidden=!visible;total+=visible;if(visible&&(q||s))el.open=true;
 }
 form.querySelector("[data-invite-result]").textContent=total+" disponíveis";
 form.querySelector("[data-invite-empty]").hidden=total>0;
}
function reviewSelection(){
 if(!review)return;const selected=people.filter(p=>p.checked);
 const signature=selected.map(p=>p.value).join(",");
 if(review.dataset.signature===signature)return;review.dataset.signature=signature;
 review.replaceChildren();
 for(const p of selected){const row=p.closest("[data-invite-person]"),group=row.closest("[data-meet-group]"),item=document.createElement("div"),avatar=document.createElement("span"),text=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small"),remove=document.createElement("button");
 item.className="invite-selected-person";avatar.className="invite-avatar";avatar.textContent=row.dataset.name.slice(0,1).toUpperCase();name.textContent=row.dataset.name;meta.textContent=group.dataset.inviteName;text.append(name,meta);remove.type="button";remove.className="btn zen-action-icon";remove.textContent="×";remove.title="Remover "+row.dataset.name;remove.setAttribute("aria-label","Remover "+row.dataset.name);remove.onclick=()=>{p.checked=false;refresh();};item.append(avatar,text,remove);review.append(item);}
 form.querySelector("[data-invite-selected-count]").textContent=String(selected.length);
 form.querySelector("[data-invite-selected-empty]").hidden=selected.length>0;
}
function refresh(){
 const n=master(all,people);
 for(const g of groups){const k=master(g.box,g.people);g.count.textContent=k+" / "+g.people.length;}
 reviewSelection();clear.disabled=n===0;const max=limit(),over=n+1>inviteLimit,overMedia=n+1>max;
 count.textContent=(n+1)+(n===0?" pessoa no convite · ":" pessoas no convite · ")+max+" vagas simultâneas";
 warning.hidden=!over;
 warning.textContent=over?"A lista excede o limite de "+inviteLimit+" pessoas. Remova "+(n+1-inviteLimit)+" convidado(s).":"";
 notice.hidden=over||!overMedia;
 notice.textContent=overMedia&&!over?"Você pode enviar todos esses convites. Esta sala tem "+max+" vagas simultâneas; se todos entrarem juntos, os demais precisarão aguardar uma vaga. Para reunir todos ao mesmo tempo, amplie o servidor de mídia.":"";
 for(const b of buttons)b.disabled=over;
}
function mark(items,value){for(const p of items)p.checked=value;refresh();}
search?.addEventListener("input",filter);sector?.addEventListener("change",filter);
all.addEventListener("change",()=>mark(people,all.checked));
clear.addEventListener("click",()=>mark(people,false));
for(const g of groups)g.box.addEventListener("change",()=>mark(g.people,g.box.checked));
for(const p of people)p.addEventListener("change",refresh);
function refreshCapacity(){const duration=form.elements.duracao;if(duration){for(const option of duration.options)option.disabled=limit()<=6&&Number(option.value)>120;if(duration.selectedOptions[0]?.disabled)duration.value="120";}refresh();}
capacity?.addEventListener("change",refreshCapacity);
refreshCapacity();
form.addEventListener("submit",e=>{if(selected()+1>inviteLimit){e.preventDefault();refresh();}},true);
if(groups.length===1)groups[0].box.closest("[data-meet-group]").open=true;filter();refresh();
})();