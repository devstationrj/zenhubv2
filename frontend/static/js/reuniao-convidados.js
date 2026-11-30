(function(){
"use strict";
const form=document.querySelector("[data-meet-invite-form]");if(!form)return;
const all=form.querySelector("[data-meet-all]"),clear=form.querySelector("[data-meet-clear]"),count=form.querySelector("[data-meet-count]"),warning=form.querySelector("[data-meet-warning]");
const people=[...form.querySelectorAll('input[name="convidados"]')];
const groups=[...form.querySelectorAll("[data-meet-group]")].map(el=>({box:el.querySelector("[data-meet-sector]"),count:el.querySelector("[data-meet-sector-count]"),people:[...el.querySelectorAll('input[name="convidados"]')]}));
const buttons=[...form.querySelectorAll('button[name="modo"]')],capacity=form.querySelector('[name="limite"]');
const limit=()=>Number(capacity?.value||form.dataset.limit||6);
const selected=()=>people.filter(p=>p.checked).length;
function master(box,items){
 const n=items.filter(p=>p.checked).length;box.checked=items.length>0&&n===items.length;box.indeterminate=n>0&&n<items.length;return n;
}
function refresh(){
 const n=master(all,people);
 for(const g of groups){const k=master(g.box,g.people);g.count.textContent=k+" / "+g.people.length;}
 clear.disabled=n===0;const max=limit(),over=n+1>max;
 count.textContent=n+" de "+people.length+" convidados selecionados · "+(n+1)+" / "+max+" participantes (incluindo você)";
 warning.hidden=!over;
 warning.textContent=over?"A seleção excede a capacidade em "+(n+1-max)+" participante(s). Reduza a seleção ou escolha uma sala maior, se disponível.":"";
 for(const b of buttons)b.disabled=over;
}
function mark(items,value){for(const p of items)p.checked=value;refresh();}
all.addEventListener("change",()=>mark(people,all.checked));
clear.addEventListener("click",()=>mark(people,false));
for(const g of groups)g.box.addEventListener("change",()=>mark(g.people,g.box.checked));
for(const p of people)p.addEventListener("change",refresh);
capacity?.addEventListener("change",refresh);
form.addEventListener("submit",e=>{if(selected()+1>limit()){e.preventDefault();refresh();}},true);
refresh();
})();