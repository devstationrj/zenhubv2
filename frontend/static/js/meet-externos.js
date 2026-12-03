(()=>{
 const csrf=document.querySelector('meta[name="csrf-token"]')?.content||"";
 const wait=document.querySelector("[data-meet-wait]");
 if(wait){
   let busy=false;const status=wait.querySelector("[data-wait-status]");
   const timer=setInterval(async()=>{if(busy)return;busy=true;try{const r=await fetch("/meet/sala/"+wait.dataset.meetWait+"/status/",{cache:"no-store",credentials:"same-origin"});if(r.status===404){status.textContent="Convite expirado ou revogado.";clearInterval(timer);return;}if(!r.ok)throw Error();const j=await r.json();if(j.status==="recusado"){status.textContent="Sua entrada foi recusada.";clearInterval(timer);}else if(j.pronto){clearInterval(timer);location.reload();}else status.textContent=j.status==="aceito"?"Entrada autorizada. Aguardando o organizador ou uma vaga.":"Aguardando autorização do organizador.";}catch{status.textContent="Tentando restabelecer conexão…";}finally{busy=false;}},2500);
 }
 const input=document.querySelector("[data-guest-link]");
 if(input){input.value=new URL(input.value,location.origin).href;document.querySelector("[data-guest-copy]")?.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(input.value);document.querySelector("[data-guest-copy-status]").textContent="Link copiado.";}catch{input.select();}});}
 for(const lobby of document.querySelectorAll("[data-meet-lobby]")){
   const base="/chat/reunioes/"+lobby.dataset.meetLobby+"/externos/",list=lobby.querySelector("[data-lobby-list]"),status=lobby.querySelector("[data-lobby-status]"),all=lobby.querySelector("[data-lobby-all]");let busy=false,rows=[],signature="",loaded=false;const skeleton=lobby.querySelector("[data-lobby-skeleton]");
   async function decidir(id,decisao){const r=await fetch(base+"decidir/",{method:"POST",headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body:new URLSearchParams({id:String(id),decisao})});if(!r.ok)throw Error("Solicitação indisponível.");}
   function render(j){
    rows=j.convidados.filter(x=>x.status==="espera"||x.status==="aceito");
    const waiting=rows.filter(x=>x.status==="espera"),approved=rows.filter(x=>x.status==="aceito"),pending=waiting.length,admitted=approved.length;
    const message=pending?pending+" aguardando autorização":admitted?"Entrada autorizada; aguardando ingresso":"Nenhuma solicitação pendente";if(status.textContent!==message)status.textContent=message;loaded=true;
    for(const [key,value] of [["[data-people-wait-count]",pending],["[data-people-wait-tab]",pending],["[data-people-approved-tab]",admitted]]){const node=document.querySelector(key);if(node)node.textContent=String(value);}
    const mode=lobby.querySelector("[data-people-link-mode]");if(mode)mode.textContent=j.modo==="auto"?"Entrada automática ativa":j.modo==="manual"?"Aprovação manual ativa":"Convite externo desativado";
    const indicator=document.querySelector("[data-lobby-badge]");if(indicator){indicator.hidden=!pending;indicator.textContent=String(pending);}
    const accepted=lobby.querySelector("[data-lobby-approved]"),empty=lobby.querySelector("[data-lobby-empty]"),approvedEmpty=lobby.querySelector("[data-approved-empty]");
    if(empty)empty.hidden=pending>0;if(approvedEmpty)approvedEmpty.hidden=admitted>0;
    all.disabled=!pending;all.hidden=!pending;
    const sig=JSON.stringify(rows);if(sig===signature)return;signature=sig;list.replaceChildren();accepted?.replaceChildren();
    for(const g of rows){
     const row=document.createElement("div"),avatar=document.createElement("span"),info=document.createElement("div"),name=document.createElement("strong"),meta=document.createElement("small"),actions=document.createElement("div");
     row.className="zen-meet-row people-guest-card";avatar.className="people-guest-avatar";avatar.textContent=g.nome.trim().split(/\s+/).slice(0,2).map(n=>n[0]||"").join("").toUpperCase();info.className="people-guest-info";name.textContent=g.nome;meta.textContent=(g.empresa?g.empresa+" · ":"")+"Convidado externo";info.append(name,meta);actions.className="people-guest-actions";row.append(avatar,info,actions);
     for(const [acao,texto] of g.status==="espera"?[["aceito","Aceitar"],["recusado","Recusar"]]:[["remover","Revogar acesso"]]){
      const b=document.createElement("button");b.type="button";b.className="btn tiny"+(acao==="aceito"?" primary":"");b.textContent=texto;b.onclick=async()=>{for(const x of actions.children)x.disabled=true;try{await decidir(g.id,acao);await atualizar();}catch{status.textContent="Não foi possível aplicar a decisão.";}finally{for(const x of actions.children)x.disabled=false;}};actions.append(b);
     }
     (g.status==="aceito"&&accepted?accepted:list).append(row);
    }
   }
   async function atualizar(){if(busy)return;busy=true;if(!loaded&&skeleton){skeleton.hidden=false;list.setAttribute("aria-busy","true");}try{const r=await fetch(base+"fila/",{cache:"no-store",headers:{"X-Requested-With":"fetch"}});if(!r.ok)throw Error();render(await r.json());}catch{if(status.textContent!=="Fila indisponível.")status.textContent="Fila indisponível."; }finally{busy=false;if(skeleton){skeleton.hidden=true;list.setAttribute("aria-busy","false");}}}
   all.onclick=async()=>{all.disabled=true;try{for(const g of rows.filter(x=>x.status==="espera"))await decidir(g.id,"aceito");}catch{status.textContent="Algumas solicitações mudaram.";}finally{await atualizar();}};
   atualizar();setInterval(atualizar,2500);
 }
})();
