// Comportamentos pequenos das paginas. Nenhum script inline: a politica de
// seguranca do painel (CSP) so aceita JavaScript vindo de arquivo.
//
// Usa delegacao no documento, entao vale tambem para os blocos que o
// tempo-real.js troca sozinho.

// <select data-auto-enviar>: escolher uma opcao ja envia o formulario do filtro.
document.addEventListener("change", (evento) => {
  const campo = evento.target;
  if (campo instanceof HTMLSelectElement && campo.hasAttribute("data-auto-enviar") && campo.form) {
    campo.form.submit();
  }
});

// <form data-confirmar="pergunta">: pede confirmacao antes de enviar (ex.: remover uma imagem).
document.addEventListener("submit", (evento) => {
  const form = evento.target;
  if (form instanceof HTMLFormElement && form.dataset.confirmar && !window.confirm(form.dataset.confirmar)) {
    evento.preventDefault();
  }
});

// <form data-confirmar-nome="X">: o botao de excluir so liga quando o campo
// tem exatamente X (excluir um quadro). A rota confere de novo: isto e so ajuda.
document.querySelectorAll("form[data-confirmar-nome]").forEach((form) => {
  const campo = form.querySelector('input[name="confirmacao"]');
  const botao = form.querySelector("[data-botao-excluir]");
  if (!campo || !botao) return;
  const conferir = () => { botao.disabled = campo.value.trim() !== form.dataset.confirmarNome.trim(); };
  campo.addEventListener("input", conferir);
  conferir();
});

// [data-chegada]: a animacao de entrada vale so ao abrir a pagina. Tirar a classe
// depois evita que ela se repita quando o tempo-real.js troca o bloco.
document.querySelectorAll("[data-chegada]").forEach((el) => {
  window.setTimeout(() => el.classList.remove("chegando"), 1400);
});

// A seta na borda da barra lateral: recolhe até só os ícones e abre de novo.
// A escolha fica no navegador (tema.js a restaura antes de pintar).
(() => {
  const botao = document.querySelector("[data-nav-alternar]");
  if (!botao) return;
  const raiz = document.documentElement;
  raiz.classList.add("com-nav-alternar");
  const rotular = () => {
    const recolhida = raiz.classList.contains("nav-recolhida");
    botao.title = recolhida ? "Expandir menu" : "Recolher menu";
    botao.setAttribute("aria-label", botao.title);
    botao.setAttribute("aria-expanded", recolhida ? "false" : "true");
  };
  botao.addEventListener("click", () => {
    raiz.classList.toggle("nav-recolhida");
    try { localStorage.setItem("central-zen:nav", raiz.classList.contains("nav-recolhida") ? "recolhida" : "aberta"); } catch { /* sem storage */ }
    rotular();
  });
  rotular();
})();

// Menu do celular: o ☰ abre as abas como uma gaveta lateral (o CSS so
// vale ate 900px e com a classe .com-menu, que so existe se este arquivo rodou).
(() => {
  const botao = document.querySelector("[data-menu-abrir]");
  const gaveta = botao && document.getElementById(botao.getAttribute("aria-controls"));
  const fundo = document.querySelector("[data-menu-fundo]");
  if (!botao || !gaveta || !fundo) return;
  document.documentElement.classList.add("com-menu");

  const aberto = () => gaveta.classList.contains("aberto");
  const focaveis = () => [...gaveta.querySelectorAll("a, button, summary")].filter(el=>!el.disabled&&el.getClientRects().length&&getComputedStyle(el).visibility!=="hidden"&&!el.closest("[hidden]"));
  function abrir() {
    gaveta.classList.add("aberto");
    fundo.classList.add("aberto");
    botao.setAttribute("aria-expanded", "true");
    const atual=gaveta.querySelector('[aria-current="page"]');
    atual?.closest("details")?.setAttribute("open","");
    (atual ?? focaveis()[0])?.focus();
  }
  function fechar({ devolverFoco = true } = {}) {
    gaveta.classList.remove("aberto");
    fundo.classList.remove("aberto");
    botao.setAttribute("aria-expanded", "false");
    if (devolverFoco) botao.focus();
  }

  botao.addEventListener("click", () => (aberto() ? fechar() : abrir()));
  fundo.addEventListener("click", () => fechar());
  gaveta.querySelector("[data-menu-fechar]")?.addEventListener("click", () => fechar());
  gaveta.addEventListener("keydown", (evento) => {
    if (!aberto()) return;
    if (evento.key === "Escape") { evento.preventDefault(); return fechar(); }
    if (evento.key !== "Tab") return;
    // Tab nao sai da gaveta enquanto ela esta aberta.
    const itens = focaveis();
    const primeiro = itens[0];
    const ultimo = itens[itens.length - 1];
    if (evento.shiftKey && document.activeElement === primeiro) { evento.preventDefault(); ultimo.focus(); }
    else if (!evento.shiftKey && document.activeElement === ultimo) { evento.preventDefault(); primeiro.focus(); }
  });
  // Girou o celular ou alargou a janela com a gaveta aberta: ela deixa de existir.
  window.matchMedia("(min-width: 901px)").addEventListener("change", (m) => {
    if (m.matches && aberto()) fechar({ devolverFoco: false });
  });
})();

/* Move the existing utilities, preserving IDs, listeners and state. */
(() => {
 const utilities=document.querySelector("[data-shell-tools]"),desktop=document.querySelector("[data-shell-desktop]"),mobile=document.querySelector("[data-shell-mobile]");
 if(!utilities||!desktop||!mobile)return;
 const mq=window.matchMedia("(max-width:900px)");
 function layout(){
  const destination=mq.matches?mobile:desktop;
  if(utilities.parentElement!==destination){const focused=utilities.contains(document.activeElement)?document.activeElement:null;destination.append(utilities);focused?.focus({preventScroll:true});}
  document.documentElement.classList.toggle("com-shell-mobile",mq.matches);
 }
 mq.addEventListener("change",layout);layout();
})();

(() => {
 const conta=document.querySelector("[data-conta-topo]");if(!conta)return;
 const summary=conta.querySelector("summary");
 document.addEventListener("click",e=>{if(conta.open&&!conta.contains(e.target))conta.open=false;});
 document.addEventListener("keydown",e=>{if(e.key==="Escape"&&conta.open){e.preventDefault();conta.open=false;summary.focus();}});
})();
