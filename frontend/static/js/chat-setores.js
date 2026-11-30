// Mantém o estado de expansão da lista mesmo quando os blocos vivos são atualizados.
(function(){
  "use strict";
  const uid=document.querySelector('meta[name="usuario-id"]')?.content||"";
  const estados=new Map();
  const selector="[data-setores-detalhes]:not([data-setores-busca])";
  const chave=el=>"zen:chat:setores:"+uid+":"+(el.closest(".zen-chat-flutuante")?"rapido":"completo");
  function ler(k){
    if(estados.has(k))return estados.get(k);
    let aberto=false;
    try{aberto=sessionStorage.getItem(k)==="1";}catch(_){}
    estados.set(k,aberto);return aberto;
  }
  function guardar(el){
    if(!el.matches(selector)||!el.isConnected)return;
    const k=chave(el);estados.set(k,el.open);
    try{sessionStorage.setItem(k,el.open?"1":"0");}catch(_){}
  }
  function restaurar(root){
    root.querySelectorAll?.(selector).forEach(el=>{el.open=ler(chave(el));});
  }
  document.addEventListener("toggle",e=>{if(e.target.matches?.(selector))guardar(e.target);},true);
  document.addEventListener("vivo:antes",e=>e.target.querySelectorAll?.(selector).forEach(guardar),true);
  document.addEventListener("vivo:depois",e=>restaurar(e.target),true);
  restaurar(document);
})();