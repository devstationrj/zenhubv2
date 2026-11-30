// Estado explícito, símbolo único e transição reversível, também nos blocos vivos.
(function(){
  "use strict";
  const uid=document.querySelector('meta[name="usuario-id"]')?.content||"";
  const estados=new Map(),selector="[data-setores-detalhes]";
  const chave=el=>"zen:chat:setores:"+uid+":"+(el.closest(".zen-chat-flutuante")?"rapido":"completo");
  function ler(k){
    if(estados.has(k))return estados.get(k);
    let aberto=false;
    try{aberto=sessionStorage.getItem(k)==="1";}catch(_){}
    estados.set(k,aberto);return aberto;
  }
  function aplicar(el,aberto,animar=false){
    if(!el)return;
    if(animar)el.setAttribute("data-animar","");
    else el.removeAttribute("data-animar");
    el.dataset.expanded=String(aberto);
    const botao=el.querySelector("[data-setores-toggle]"),itens=el.querySelector(".zen-setores-itens");
    botao.setAttribute("aria-expanded",String(aberto));
    botao.title=aberto?"Retrair setores":"Expandir setores";
    if(!aberto&&itens.contains(document.activeElement))botao.focus();
    itens.toggleAttribute("inert",!aberto);
  }
  function guardar(el,aberto){
    if(el.hasAttribute("data-setores-busca"))return;
    const k=chave(el);estados.set(k,aberto);
    try{sessionStorage.setItem(k,aberto?"1":"0");}catch(_){}
  }
  function restaurar(root){
    root.querySelectorAll?.(selector).forEach(el=>aplicar(el,el.hasAttribute("data-setores-busca")||ler(chave(el))));
  }
  document.addEventListener("click",e=>{
    const b=e.target.closest?.("[data-setores-toggle]");if(!b)return;
    const el=b.closest(selector);if(!el)return;
    const aberto=el.dataset.expanded!=="true";
    aplicar(el,aberto,true);guardar(el,aberto);
  });
  // A busca abre a cópia dos resultados, sem alterar a preferência do painel normal.
  document.addEventListener("zen:setores:busca",e=>aplicar(e.target,true));
  document.addEventListener("vivo:depois",e=>restaurar(e.target),true);
  restaurar(document);
})();