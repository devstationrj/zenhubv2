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
   const base="/chat/reunioes/"+lobby.dataset.meetLobby+"/externos/",list=lobby.querySelector("[data-lobby-list]"),status=lobby.querySelector("[data-lobby-status]"),all=lobby.querySelector("[data-lobby-all]");let busy=false,rows=[],signature="";
   async function decidir(id,decisao){const r=await fetch(base+"decidir/",{method:"POST",headers:{"X-CSRF-Token":csrf,"X-Requested-With":"fetch"},body:new URLSearchParams({id:String(id),decisao})});if(!r.ok)throw Error("Solicitação indisponível.");}
   function render(j){rows=j.convidados.filter(x=>x.status==="espera"||x.status==="aceito");const pending=rows.filter(x=>x.status==="espera").length,admitted=rows.length-pending;status.textContent=pending?pending+" aguardando autorização":admitted?"Entrada autorizada; aguardando ingresso":"Nenhuma solicitação pendente";const indicator=document.querySelector("[data-lobby-badge]");if(indicator){indicator.hidden=!pending;indicator.textContent=String(pending);}all.disabled=!rows.some(x=>x.status==="espera");const sig=JSON.stringify(rows);if(sig===signature)return;signature=sig;list.replaceChildren();all.hidden=!rows.some(x=>x.status==="espera");
    for(const g of rows){const row=document.createElement("div");row.className="zen-meet-row";const label=document.createElement("span");label.textContent=g.nome+(g.empresa?" · "+g.empresa:"")+" · "+({espera:"Aguardando",aceito:"Autorizado",recusado:"Recusado"}[g.status]);row.append(label);for(const [acao,texto] of g.status==="espera"?[["aceito","Aceitar"],["recusado","Recusar"]]:g.status==="aceito"?[["remover","Remover"]]:[]){const b=document.createElement("button");b.type="button";b.className="btn tiny";b.textContent=texto;b.onclick=async()=>{b.disabled=true;try{await decidir(g.id,acao);await atualizar();}catch{status.textContent="Não foi possível aplicar a decisão.";}finally{b.disabled=false;}};row.append(b);}list.append(row);}
   }
   async function atualizar(){if(busy)return;busy=true;try{const r=await fetch(base+"fila/",{cache:"no-store",headers:{"X-Requested-With":"fetch"}});if(!r.ok)throw Error();render(await r.json());}catch{status.textContent="Fila indisponível.";}finally{busy=false;}}
   all.onclick=async()=>{all.disabled=true;try{for(const g of rows.filter(x=>x.status==="espera"))await decidir(g.id,"aceito");}catch{status.textContent="Algumas solicitações mudaram.";}finally{await atualizar();}};
   atualizar();setInterval(atualizar,2500);
 }
})();
