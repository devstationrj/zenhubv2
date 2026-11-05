// O painel de cores dos formularios (05/11/2026): a bolinha "outra cor" abre o seletor
// nativo; a cor escolhida pinta a bolinha e marca o radio "personalizada". Sem JavaScript
// o radio e o seletor continuam valendo (o servidor cria a cor na paleta ao salvar).
(function () {
  "use strict";
  document.querySelectorAll("[data-paleta]").forEach(function (painel) {
    var outra = painel.querySelector(".paleta-outra");
    var cor = painel.querySelector("[data-paleta-cor]");
    var amostra = painel.querySelector("[data-paleta-amostra]");
    var radio = outra && outra.querySelector('input[type="radio"]');
    if (!cor || !amostra || !radio) return;
    function pintar() { amostra.style.setProperty("--paleta-outra", cor.value); }
    if (radio.checked) pintar();
    cor.addEventListener("input", function () { radio.checked = true; pintar(); });
    cor.addEventListener("change", function () { radio.checked = true; pintar(); });
    // Clicar na bolinha abre o seletor direto.
    amostra.addEventListener("click", function (e) { e.preventDefault(); cor.click(); });
  });
})();
