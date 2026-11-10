// Uma base diferente começa com os próprios campos, sem reaproveitar índices de outra planilha.
document.addEventListener("change", (evento) => {
  const campo = evento.target;
  if (!campo.matches?.('[data-area-filtros] [name="base"]')) return;
  const destino = new URL(window.location.href);
  destino.search = "";
  destino.searchParams.set("base", campo.value);
  window.location.assign(destino.pathname + destino.search);
});

// Exclusão ou mudança de equipe em outra sessão não deixa dados antigos na tela.
document.addEventListener("vivo:mudou", (evento) => {
  const { assunto, novidade } = evento.detail || {};
  const pagina = /^\/areas-de-trabalho\/(\d+)\/$/.exec(window.location.pathname);
  if (!pagina || assunto !== `area:${pagina[1]}` || !novidade) return;
  if (novidade.tipo === "area_excluida") {
    window.location.replace("/areas-de-trabalho/");
  } else if (novidade.tipo === "area_equipe_alterada") {
    window.location.reload();
  } else if (novidade.tipo === "base_excluida" && new URLSearchParams(window.location.search).get("base") === String(novidade.base)) {
    window.location.replace(window.location.pathname);
  }
});
