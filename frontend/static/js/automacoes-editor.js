// Melhoria progressiva: os selects nativos continuam sendo o formulário enviado.
(() => {
  for (const form of document.querySelectorAll("[data-auto-form]")) {
    const condicao=form.elements.condicao,proposta=form.elements.proposta;
    const preview=form.querySelector("[data-auto-preview]"),valor=form.querySelector("[data-auto-valor]");
    const frase=form.querySelector("[data-auto-frase]"),resultado=form.querySelector("[data-auto-resultado]");
    const rotulo=opt=>opt?.textContent.trim()||"";
    const grupo=opt=>opt?.parentElement?.label||"";
    const descrever=opt=>grupo(opt)+": "+rotulo(opt);
    const atualizar=()=>{
      const c=condicao.selectedOptions[0],a=proposta.selectedOptions[0];
      if(!c||!a)return;
      const anteriores=valor.value;
      const opcoes=Array.from(c.parentElement.querySelectorAll("option"));
      valor.replaceChildren(...opcoes.map(o=>new Option(rotulo(o),o.value)));
      if(opcoes.some(o=>o.value===anteriores))valor.value=anteriores;else valor.value=c.value;
      form.querySelector("[data-auto-condicao]").textContent=descrever(c);
      form.querySelector("[data-auto-proposta]").textContent=descrever(a);
      frase.textContent="Se "+grupo(c)+" for "+rotulo(c)+", então "+descrever(a)+".";
      resultado.textContent="Escolha um valor para testar.";
    };
    condicao.addEventListener("change",atualizar);
    proposta.addEventListener("change",atualizar);
    valor.addEventListener("change",()=>{resultado.textContent="Escolha um valor para testar.";});
    form.querySelector("[data-auto-testar]").addEventListener("click",()=>{
      resultado.textContent=valor.value===condicao.value?"Condição atendida. Proposta: "+descrever(proposta.selectedOptions[0])+".":"Condição não atendida. Nenhuma ação proposta.";
    });
    atualizar();preview.hidden=false;
  }
})();
