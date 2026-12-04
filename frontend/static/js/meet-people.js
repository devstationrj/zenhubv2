/* Participant roster and moderation UI. Server remains authoritative. */
(function(){
"use strict";
function sortedPeople(s,query="",filter="all"){
 const q=query.trim().toLocaleLowerCase("pt-BR");
 return [...s.participantes].filter(p=>(!q||p.nome.toLocaleLowerCase("pt-BR").includes(q))&&!(filter==="internal"&&p.externo||filter==="external"&&!p.externo||filter==="hand"&&!p.mao)).sort((a,b)=>Number(!!b.mao)-Number(!!a.mao)||(a.mao&&b.mao?(Number(a.maoDesde)||0)-(Number(b.maoDesde)||0):0)||Number(b.id===s.orador)-Number(a.id===s.orador)||Number(b.id===s.host)-Number(a.id===s.host)||a.nome.localeCompare(b.nome,"pt-BR"));
}
function create({root,uid,host,particular,core,individualVolume,tiles,handMark,act,removeGuest,isJoined,getState}){
 const $=s=>root.querySelector(s);let signature="";
function renderPeople(s){
 const people=$("[data-people]"),query=($("[data-people-search]")?.value||"").trim().toLocaleLowerCase("pt-BR");
 const filter=$("[data-people-filter]")?.value||"all";
 const sig=JSON.stringify([query,filter,s.rec,s.host,s.orador,s.participantes]);if(sig===signature)return;const focused=people.ownerDocument.activeElement,focusedMenu=focused&&people.contains(focused)?focused.closest(".meet-person-options[open]"):null;if(focusedMenu&&s.participantes.some(p=>String(p.id)===focusedMenu.dataset.person))return;const opened=new Set([...people.querySelectorAll(".meet-person-options[open]")].map(el=>el.dataset.person));signature=sig;people.replaceChildren();
 const queue=core.handQueue(s.participantes),rows=sortedPeople(s,query,filter);
 for(const p of rows){
  const row=root.ownerDocument.createElement("div"),avatar=root.ownerDocument.createElement("span"),info=root.ownerDocument.createElement("div"),name=root.ownerDocument.createElement("strong"),meta=root.ownerDocument.createElement("small");
  row.className="meet-person-row";avatar.className="meet-person-avatar";avatar.textContent=p.nome.trim().split(/\s+/).slice(0,2).map(x=>x[0]||"").join("").toUpperCase();info.className="meet-person-info";
  name.textContent=p.nome+(p.id===uid?" (você)":"");
  meta.textContent=[p.id===s.host?"Organizador":p.externo?"Convidado externo":"Colaborador",p.id===s.orador?"Com a palavra":"",s.rec==="pending"?(p.consent?"Aceitou gravação":"Aguardando consentimento"):""].filter(Boolean).join(" · ");
  const devices=root.ownerDocument.createElement("div");devices.className="people-device-status";for(const [on,kind] of [[p.microfone,"Mic"],[p.camera,"Câmera"]]){const chip=root.ownerDocument.createElement("span");chip.className=on?"is-on":"is-off";chip.textContent=kind+(on?" ligado":" desligado");devices.append(chip);}
  if(p.mao){row.classList.add("has-hand");const flag=root.ownerDocument.createElement("span");flag.className="meet-person-hand meet-queue-inline";flag.setAttribute("role","img");handMark(flag,core.handPosition(queue,p.id));name.append(flag);}info.append(name,meta);info.append(devices);row.append(avatar,info);
  const options=root.ownerDocument.createElement("details"),trigger=root.ownerDocument.createElement("summary"),contents=root.ownerDocument.createElement("div");options.className="meet-compact-menu meet-person-options";options.dataset.person=String(p.id);options.open=opened.has(String(p.id));trigger.className="btn tiny";trigger.textContent="⋮";trigger.setAttribute("aria-label","Opções para "+p.nome);trigger.title="Opções para "+p.nome;contents.className="meet-compact-options";options.append(trigger,contents);
  if(p.id!==uid){const volume=root.ownerDocument.createElement("label"),input=root.ownerDocument.createElement("input"),caption=root.ownerDocument.createElement("small");volume.className="meet-core-volume";caption.textContent="Volume local · "+Math.round((individualVolume.get(p.id)??1)*100)+"%";input.type="range";input.min="0";input.max="1";input.step=".05";input.value=String(individualVolume.get(p.id)??1);input.setAttribute("aria-label","Volume de "+p.nome);input.oninput=()=>{const v=Number(input.value);individualVolume.set(p.id,v);caption.textContent="Volume local · "+Math.round(v*100)+"%";const t=tiles.get(p.id);if(t)t.v.volume=core.participantVolume(Number($("[data-volume]").value),v);};volume.append(caption,input);contents.append(volume);}
  if(host&&!particular){
    const actions=root.ownerDocument.createElement("div");actions.className="meet-person-actions";
    const pass=root.ownerDocument.createElement("button");pass.type="button";pass.className="btn tiny";pass.textContent=p.id===s.orador?"Retirar palavra":"Passar palavra";pass.onclick=()=>act("orador",{id:p.id===s.orador?null:p.id});actions.append(pass);
    const more=root.ownerDocument.createElement("select");more.setAttribute("aria-label","Mais ações para "+p.nome);for(const [v,t] of [["","Mais…"],...(p.mao?[["baixar_mao","Baixar mão"]]:[]),...(p.id!==uid?[["mutar","Silenciar"]]:[]),...(p.externo?[["remover","Remover convidado"]]:[])]){const option=root.ownerDocument.createElement("option");option.value=v;option.textContent=t;more.append(option);}
    if(more.options.length>1){more.onchange=async()=>{const a=more.value;more.value="";if(a==="remover"){if(!confirm("Remover este convidado da reunião?"))return;await removeGuest(p.id);}else if(a)await act(a,{id:p.id});};actions.append(more);}
    contents.append(actions);
  }
  if(contents.children.length)row.append(options);
  people.append(row);
 }
 if(!people.children.length){const p=root.ownerDocument.createElement("p");p.className="meet-people-empty";p.textContent="Nenhum participante encontrado.";people.append(p);}
}
$("[data-people]")?.addEventListener("focusout",()=>queueMicrotask(()=>{if(isJoined()&&getState())renderPeople(getState());}));
$("[data-people-search]")?.addEventListener("input",()=>{if(getState())renderPeople(getState());});
$("[data-people-filter]")?.addEventListener("change",()=>{if(getState())renderPeople(getState());});

 function reset(){signature="";$("[data-people]").replaceChildren();}
 return Object.freeze({renderPeople,reset});
}
window.ZenMeetPeople=Object.freeze({create,sortedPeople});
})();
