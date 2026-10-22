// Os filtros são links/formulários GET; só a ajuda do cadastro precisa de JS.
(() => {
  const escolha = document.querySelector('select[name="visibilidade"]');
  if (!escolha) return;
  const atualizar = () => document.querySelectorAll("[data-agenda-campo]").forEach((campo) => {
    campo.hidden = campo.dataset.agendaCampo !== escolha.value;
  });
  escolha.addEventListener("change", atualizar);
  atualizar();
})();
