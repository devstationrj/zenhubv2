(function () {
  "use strict";
  var busca = document.querySelector("[data-busca-quadros]");
  if (busca) busca.addEventListener("input", filtrar);
  function filtrar() {
    var termo = busca.value.trim().toLocaleLowerCase("pt-BR");
    var n = 0;
    document.querySelectorAll("[data-quadro-nome]").forEach(function (el) {
      el.hidden = !el.dataset.quadroNome.toLocaleLowerCase("pt-BR").includes(termo);
      if (!el.hidden) n++;
    });
    document.querySelectorAll(".quadros-secao").forEach(function (el) {
      el.hidden = Boolean(termo) && !el.querySelector("[data-quadro-nome]:not([hidden])");
    });
    var vazio = document.querySelector("[data-quadros-sem-resultado]");
    if (vazio) vazio.hidden = !termo || n > 0;
  }
  document.querySelectorAll("[data-vivo]").forEach(function (el) {
    el.addEventListener("vivo:depois", function () { if (busca) filtrar(); });
  });
})();
