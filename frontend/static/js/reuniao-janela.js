// A chamada fica num documento próprio: navegar pelo Zen não desconecta a mídia.
(function(){
 "use strict";
 const roomPath=/^\/chat\/reunioes\/[0-9a-f-]{36}\/$/;
 const opts="popup=yes,width=1040,height=720,resizable=yes,scrollbars=yes";
 const name="zenMeet_"+(document.querySelector('meta[name="usuario-id"]')?.content||"conta");
 document.addEventListener("click",e=>{
  if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  const a=e.target.closest?.("a");if(!a)return;
  if(a.hasAttribute("data-meet-unavailable")){e.preventDefault();return;}
  if(document.querySelector("[data-meet]"))return;
  const u=new URL(a.href,location.href);
  if(u.origin!==location.origin||!roomPath.test(u.pathname))return;
  const w=window.open(u.href,name,opts);
  if(w){e.preventDefault();w.focus();}
 });
 document.addEventListener("submit",e=>{
  if(e.defaultPrevented||document.querySelector("[data-meet]"))return;
  const f=e.target;if(!(f instanceof HTMLFormElement))return;
  const u=new URL(f.action,location.href);
  if(u.origin!==location.origin||!(u.pathname==="/chat/reunioes/ligar/"||u.pathname==="/chat/reunioes/nova/"&&e.submitter?.value==="agora"))return;
  const w=window.open("",name,opts);
  if(w){f.target=name;w.focus();setTimeout(()=>f.removeAttribute("target"),0);}
 });
})();