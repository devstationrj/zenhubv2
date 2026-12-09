(function () {
  "use strict";
  var input = document.querySelector("[data-perfil-foto]");
  if (!input) return;
  input.addEventListener("change", function () {
    var arquivo = input.files[0];
    if (!arquivo || !/^image\/(png|jpeg|gif|webp)$/.test(arquivo.type) || arquivo.size > 8 * 1024 * 1024) return;
    var leitor = new FileReader();
    leitor.addEventListener("load", function () {
      if (input.files[0] !== arquivo) return;
      var atual = document.querySelector("[data-perfil-retrato]");
      var img = document.createElement("img");
      img.className = "perfil-retrato";
      img.setAttribute("data-perfil-retrato", "");
      img.alt = "Prévia da foto escolhida";
      img.src = leitor.result;
      atual.replaceWith(img);
    });
    leitor.readAsDataURL(arquivo);
  });
})();

(function(){
 const link=document.querySelector("[data-apple-agenda-link]"),button=document.querySelector("[data-apple-agenda-copy]"),status=document.querySelector("[data-apple-agenda-status]");
 if(!link||!button||!status)return;
 button.addEventListener("click",async()=>{
  try{await navigator.clipboard.writeText(link.value);status.textContent="Endereço copiado. Cole no Calendário da Apple.";}
  catch{link.focus();link.select();status.textContent="Selecione e copie o endereço manualmente.";}
 });
})();

(function(){
 const link=document.querySelector("a[data-google-agenda-autorizar]");
 if(!link)return;
 try{
  const destino=new URL(link.href);
  if(destino.origin==="https://accounts.google.com"&&destino.pathname==="/o/oauth2/v2/auth")window.location.assign(destino.href);
 }catch{/* O link explícito continua disponível. */}
})();
