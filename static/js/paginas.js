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
