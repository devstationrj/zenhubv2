// O link continua acessível pelo teclado; o restante do cartão é um atalho.
// O atalho vai para o link .abrir-cartao quando o cartão tem um (a demanda abre
// o detalhe, que é leitura); senão, para o .editar-cartao.
// Delegação também atende os cartões atualizados pelo tempo-real.js.
document.addEventListener('click', (evento) => {
  if (evento.defaultPrevented || evento.button !== 0 || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return;
  if (!(evento.target instanceof Element)) return;
  if (evento.target.closest('a, button, input, select, textarea, label, form')) return;
  if (window.getSelection()?.toString()) return;
  const cartao = evento.target.closest('.cartao-clicavel');
  const destino = cartao?.querySelector('a.abrir-cartao') ?? cartao?.querySelector('a.editar-cartao');
  if (destino?.hasAttribute('data-zen-drawer-open')) destino.click();
  else if (destino) window.location.assign(destino.href);
});
