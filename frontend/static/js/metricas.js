/* Central de Marketing — o seletor animado das Métricas (integrações) e da
   Visão geral (frentes). O nome do parâmetro da URL vem de data-parametro.

   Cada item é um link (?fonte=...) que funciona sozinho. Aqui a troca passa a
   ser na hora: a "luz" desliza até o item escolhido e a seção daquela
   integração entra animada. Nada é buscado no servidor — a tela já traz todas
   as seções, e o atributo data-fonte-ativa do palco decide qual aparece
   (regras no area-trabalho.css). O endereço acompanha a escolha, então
   recarregar ou mandar o link para alguém abre na mesma integração.
*/
(function () {
  "use strict";

  var seletor = document.querySelector("[data-seletor-fontes]");
  var palco = document.querySelector("[data-metricas-palco]");
  if (!seletor || !palco) return;
  var luz = seletor.querySelector(".seletor-luz");
  var fimDaTroca = 0;

  function escolhido() {
    return seletor.querySelector('.seletor-fonte[aria-current="true"]');
  }

  // A luz fica do tamanho e no lugar do item escolhido (vale deitado ou em lista).
  function posicionar() {
    var item = escolhido();
    if (!item || !luz) return;
    luz.style.width = item.offsetWidth + "px";
    luz.style.height = item.offsetHeight + "px";
    luz.style.transform = "translate(" + item.offsetLeft + "px," + item.offsetTop + "px)";
  }

  function escolher(item) {
    var fonte = item.getAttribute("data-fonte");
    if (!fonte || item === escolhido()) return;
    seletor.querySelectorAll(".seletor-fonte").forEach(function (outro) {
      if (outro === item) outro.setAttribute("aria-current", "true");
      else outro.removeAttribute("aria-current");
    });
    posicionar();

    // Tira e põe a classe para a animação de entrada recomeçar.
    palco.classList.remove("trocando", "chegando");
    palco.setAttribute("data-fonte-ativa", fonte);
    void palco.offsetWidth;
    palco.classList.add("trocando");
    clearTimeout(fimDaTroca);
    fimDaTroca = setTimeout(function () { palco.classList.remove("trocando"); }, 900);

    try {
      var endereco = new URL(window.location.href);
      endereco.searchParams.set(seletor.getAttribute("data-parametro") || "fonte", fonte);
      window.history.replaceState(null, "", endereco);
    } catch (e) { /* endereço fica como está; a troca já aconteceu */ }
  }

  seletor.addEventListener("click", function (evento) {
    var item = evento.target.closest(".seletor-fonte");
    if (!item || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.button !== 0) return;
    evento.preventDefault();
    escolher(item);
  });

  window.addEventListener("resize", posicionar);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(posicionar);

  posicionar();
  seletor.classList.add("com-luz");
  // A transição só liga depois da primeira posição: a luz não "viaja" ao abrir a tela.
  requestAnimationFrame(function () {
    requestAnimationFrame(function () { seletor.classList.add("viva"); });
  });
})();
