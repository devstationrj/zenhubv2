// A folha de novo grupo e a de membros (22/10/2026): a busca filtra as caixas de
// pessoas, e cada pessoa marcada vira um chip em cima (clicar no chip desmarca).
// Sem este arquivo, as caixas funcionam sozinhas.
(function () {
  "use strict";
  Array.prototype.forEach.call(document.querySelectorAll("[data-grupo-novo]"), function (form) {
    var busca = form.querySelector("[data-busca-pessoas]");
    var lista = form.querySelector("[data-lista-pessoas]");
    var chips = form.querySelector("[data-chips]");
    if (!lista) return;

    function desenharChips() {
      if (!chips) return;
      chips.innerHTML = "";
      Array.prototype.forEach.call(lista.querySelectorAll("input:checked"), function (caixa) {
        var chip = document.createElement("button");
        chip.type = "button";
        chip.className = "chip";
        chip.textContent = caixa.getAttribute("data-rotulo") || caixa.value;
        chip.setAttribute("aria-label", "Tirar " + chip.textContent);
        var x = document.createElement("span");
        x.setAttribute("aria-hidden", "true");
        x.textContent = "×";
        chip.appendChild(x);
        chip.addEventListener("click", function () {
          caixa.checked = false;
          desenharChips();
        });
        chips.appendChild(chip);
      });
      chips.hidden = !chips.children.length;
    }
    lista.addEventListener("change", desenharChips);
    desenharChips();

    if (busca) {
      busca.addEventListener("input", function () {
        var termo = busca.value.trim().toLowerCase();
        var algum = false;
        Array.prototype.forEach.call(lista.querySelectorAll("[data-nome]"), function (l) {
          var bate = !termo || l.getAttribute("data-nome").indexOf(termo) >= 0 || l.querySelector("input").checked;
          l.hidden = !bate;
          if (bate) algum = true;
        });
        var vazio = lista.querySelector(".chat-sem-contato");
        if (vazio) vazio.hidden = algum;
      });
      busca.addEventListener("keydown", function (evento) { if (evento.key === "Enter") evento.preventDefault(); });
    }
  });
})();
