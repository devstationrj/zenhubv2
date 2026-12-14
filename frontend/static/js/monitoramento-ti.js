// Dashboard: authenticated same-origin reads only. No secrets or background telemetry.
(function(){
 const root=document.querySelector("[data-monitor]");if(!root)return;
 const el=name=>root.querySelector('[data-m="'+name+'"]'),put=(name,value)=>{el(name).textContent=String(value);};
 const notice=root.querySelector("[data-monitor-status]"),refresh=root.querySelector("[data-monitor-refresh]"),alerts=root.querySelector("[data-monitor-alerts]");
 const number=new Intl.NumberFormat("pt-BR",{maximumFractionDigits:1}),money=new Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"});
 const fmt=n=>n==null?"—":number.format(n),count=n=>n==null?"—":number.format(n),mib=n=>n==null?"—":fmt(n)+" MiB";
 let busy=false,blocked=false,controller=null;
 function show(data){
  const p=data.processo,b=data.banco,r=data.reunioes,a=data.auditoria,providers=data.provedores;
  put("server","Respondendo");put("uptime","Ativo há "+fmt(p.uptimeSegundos/3600)+" h");put("db",b.estado==="respondendo"?"Respondendo":"Indisponível");put("dbLatency","Latência "+(b.latenciaMs==null?"—":fmt(b.latenciaMs)+" ms"));
  put("cpu",p.cpuPercent==null?"Amostrando":fmt(p.cpuPercent)+"%");put("memory",mib(p.memoriaMiB));put("heap","Heap "+mib(p.heapMiB));
  put("presence",count(r.presencas)+" / "+count(r.limitePresencas));root.querySelector("[data-m-occupancy]").value=Math.min(100,r.ocupacao);
  put("rooms",count(r.salas)+" ativas · "+count(r.salasResidentes)+" residentes / "+count(r.limiteSalas));
  put("p2p",count(r.p2p)+" / "+count(r.limiteP2p));put("sfu",count(r.sfu));put("sfuLimit","Teto por sala "+count(r.limiteSalaSfu));put("cache",mib(r.cacheMiB));put("drafts","Rascunhos "+mib(r.rascunhosMiB));
  put("sfuProvider",providers.sfuConfigurado?"Configurado":"Desativado");put("turnProvider",providers.turnConfigurado?"Configurado":"Desativado");
  put("audit",count(a.total));put("rejected",count(a.rejeitados));put("mediaFailures",count(a.falhasMidia));put("pending","Remoções pendentes "+count(r.revogacoesPendentes));put("signals",count(r.sinais));put("signalMemory","Memória "+mib(r.sinaisMiB));
  const ops=data.operacional,jobs=root.querySelector("[data-monitor-jobs]");
  put("httpTotal",count(ops?.http.total));put("httpErrors",count(ops?.http.erros));put("httpAbort","Conexões interrompidas "+count(ops?.http.abortadas));put("httpAvg",ops?.http.mediaMs==null?"—":fmt(ops.http.mediaMs)+" ms");put("httpMax","Máximo "+(ops?.http.maxMs==null?"—":fmt(ops.http.maxMs)+" ms"));
  const names={recorrencias:"Recorrências",lembretes_corp:"Lembretes corporativos",escalonamento_ti:"Escalonamento de chamados",lembretes_agenda:"Lembretes de agenda",retencao:"Limpeza de credenciais"};
  const states={ok:"Última execução aprovada",falha:"Falha",atrasada:"Atrasada",executando:"Executando",desativada:"Desativada",sem_amostra:"Sem amostra"};
  jobs.replaceChildren();for(const j of ops?.rotinas??[]){const li=document.createElement("li");li.textContent=(names[j.nome]??"Rotina")+" — "+(states[j.estado]??"Sem amostra")+(j.ultimoSucesso!=null?" · Último sucesso: "+new Date(j.ultimoSucesso).toLocaleString("pt-BR"):"")+(j.falhasSeguidas?" · Falhas consecutivas: "+j.falhasSeguidas:"");jobs.append(li);}
  alerts.replaceChildren();for(const msg of data.alertas.length?data.alertas:["Nenhum alerta nos indicadores coletados."]){const li=document.createElement("li");li.textContent=msg;alerts.append(li);}
  notice.textContent="Última coleta: "+new Date(data.coletadoEm).toLocaleString("pt-BR")+". Indicadores locais; não é SLA.";
 }
 async function update(){
  if(busy||blocked||document.hidden)return;
  busy=true;refresh.disabled=true;controller=new AbortController();const timeout=setTimeout(()=>controller?.abort(),12000);
  try{
   const response=await fetch("/administracao/monitoramento/dados/",{headers:{Accept:"application/json","X-Requested-With":"XMLHttpRequest"},cache:"no-store",credentials:"same-origin",signal:controller.signal});
   if(response.redirected||[401,403,404].includes(response.status)){blocked=true;for(const node of root.querySelectorAll("[data-m]"))if(!["estimate","traffic"].includes(node.dataset.m))node.textContent="—";root.querySelector("[data-m-occupancy]").value=0;alerts.replaceChildren();root.querySelector("[data-monitor-jobs]").replaceChildren();notice.textContent="Sessão expirada ou acesso revogado. Reabra a página após autenticar.";return;}
   if(!response.ok)throw Error("Falha de coleta");show(await response.json());
  }catch{notice.textContent="Coleta indisponível. Os últimos valores, se exibidos, estão desatualizados.";put("server","Sem atualização");}
  finally{clearTimeout(timeout);controller=null;busy=false;refresh.disabled=blocked;}
 }
 refresh.addEventListener("click",update);document.addEventListener("visibilitychange",()=>{if(!document.hidden)update();else controller?.abort();});const timer=setInterval(update,15000);window.addEventListener("pagehide",()=>{clearInterval(timer);controller?.abort();},{once:true});update();
 const form=root.querySelector("[data-monitor-cost]");form.addEventListener("submit",event=>{event.preventDefault();if(!form.reportValidity())return;
 const values=new FormData(form),n=Number(values.get("reunioes")),p=Number(values.get("pessoas")),h=Number(values.get("horas")),b=Number(values.get("mbps"));
 if(![n,p,h,b].every(Number.isFinite))return;
 const mins=n*p*h*60,gb=n*p*h*b*.45,livekit=50+Math.max(0,gb-250)*.12+Math.max(0,mins-150000)*.0005;
 put("estimate",money.format((531.5+6*livekit)*1.15));put("traffic",fmt(gb)+" GB estimados de mídia por mês · "+fmt(mins)+" minutos-pessoa.");
 });
})();
