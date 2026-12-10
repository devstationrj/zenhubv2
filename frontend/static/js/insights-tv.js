/* Modo TV: apenas HTML agregado, revalidado pela mesma rota autenticada. */
(function(){
  "use strict";
  let painel=document.querySelector("[data-tv-payload]");
  const status=document.querySelector("[data-tv-status]");
  if(!painel||!status)return;
  let index=0,pausado=false,ocupado=false,bloqueado=false;
  const slides=()=>Array.from(painel.querySelectorAll("[data-tv-slide]"));
  function mostrar(n){
    const lista=slides();if(!lista.length)return;
    index=(n+lista.length)%lista.length;
    lista.forEach((s,i)=>{s.hidden=i!==index;});
  }
  function formatar(){
    const time=painel.querySelector("[data-tv-time]");
    if(time){const d=new Date(time.dateTime);if(!Number.isNaN(d.getTime()))time.textContent=d.toLocaleString("pt-BR",{timeZone:"America/Sao_Paulo"});}
  }
  function ocultar(msg){painel.hidden=true;status.textContent=msg;status.hidden=false;}
  function restaurar(){painel.hidden=false;status.hidden=true;}
  async function atualizar(){
    if(ocupado||bloqueado||document.hidden)return;
    ocupado=true;
    const controller=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),12000);
    try{
      const r=await fetch(location.pathname+location.search,{credentials:"same-origin",cache:"no-store",redirect:"manual",signal:controller.signal});
      if(r.type==="opaqueredirect"||r.redirected||r.status===401||r.status===403||r.status===404){bloqueado=true;ocultar("Sessão encerrada ou acesso revogado. Saia do modo TV e autentique-se novamente.");return;}
      if(!r.ok)throw Error("HTTP "+r.status);
      const doc=new DOMParser().parseFromString(await r.text(),"text/html");
      const novo=doc.querySelector("[data-tv-payload]");
      if(!novo){bloqueado=true;ocultar("Sessão indisponível. Saia do modo TV e autentique-se novamente.");return;}
      const atual=slides()[index]?.getAttribute("data-tv-slide");
      const importado=document.importNode(novo,true);
      painel.replaceWith(importado);painel=importado;
      mostrar(Math.max(0,slides().findIndex(s=>s.getAttribute("data-tv-slide")===atual)));
      formatar();if(!document.hidden)restaurar();
    }catch{ocultar("Não foi possível atualizar os indicadores. Dados ocultos até a reconexão.");}
    finally{clearTimeout(timeout);ocupado=false;}
  }
  document.querySelector("[data-tv-prev]").addEventListener("click",()=>mostrar(index-1));
  document.querySelector("[data-tv-next]").addEventListener("click",()=>mostrar(index+1));
  const pausa=document.querySelector("[data-tv-pause]");
  pausa.addEventListener("click",()=>{pausado=!pausado;pausa.textContent=pausado?"Retomar":"Pausar";pausa.setAttribute("aria-pressed",String(pausado));});
  const tela=document.querySelector("[data-tv-full]");
  if(!document.documentElement.requestFullscreen)tela.hidden=true;
  else tela.addEventListener("click",async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{status.textContent="Tela cheia indisponível neste navegador. Use o modo de tela cheia do dispositivo.";status.hidden=false;}});
  document.addEventListener("fullscreenchange",()=>{tela.textContent=document.fullscreenElement?"Sair da tela cheia":"Tela cheia";});
  document.addEventListener("visibilitychange",()=>{if(document.hidden)ocultar("Atualização pendente.");else atualizar();});
  window.addEventListener("pagehide",()=>ocultar("Atualização pendente."));
  window.addEventListener("pageshow",e=>{if(e.persisted)atualizar();});
  setInterval(()=>{if(!pausado&&!painel.hidden&&!document.hidden)mostrar(index+1);},20000);
  setInterval(atualizar,60000);
  formatar();mostrar(0);
})();