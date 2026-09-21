// O link continua acessível pelo teclado; o restante do cartão é um atalho.
// Delegação também atende os cartões atualizados pelo vivo.js.
document.addEventListener('click', (evento) => {
  if (evento.defaultPrevented || evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
  if (!(evento.target instanceof Element)) return;
  if (evento.target.closest('a, button, input, select, textarea, label, form')) return;
  if (window.getSelection()?.toString()) return;
  const cartao = evento.target.closest('.cartao-clicavel');
  const editar = cartao?.querySelector('a.editar-cartao');
  if (editar) window.location.assign(editar.href);
});
