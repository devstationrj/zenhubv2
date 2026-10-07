/* Central de Marketing — o seletor animado das Métricas (integrações) e da
   Visão geral (frentes). O nome do parâmetro da URL vem de data-parametro.

   Cada item é um link (?fonte=...) que funciona sozinho. Aqui a troca passa a
   ser na hora: a "luz" desliza até o item escolhido e a seção daquela
   integração entra animada. Nada é buscado no servidor — a tela já traz todas
   as seções, e o atributo data-fonte-ativa do palco decide qual aparece
   (regras no area-trabalho.css). O endereço acompanha a escolha, então
   recarregar ou mandar o link para alguém abre na mesma integração.

   Pode haver mais de um seletor no mesmo palco: nas Métricas, o "RD Station"
   abre uma segunda escolha (Marketing, Conversas, Comercial). O item de cima
   leva data-grupo com as escolhas de baixo e fica aceso em qualquer uma delas;
   ele lembra a última, para voltar nela.
*/
(function () {
  "use strict";

  var palco = document.querySelector("[data-metricas-palco]");
  var seletores = Array.prototype.slice.call(document.querySelectorAll("[data-seletor-fontes]"));
  if (!palco || !seletores.length) return;
  var fimDaTroca = 0;

  function itens(seletor) {
    return Array.prototype.slice.call(seletor.querySelectorAll(".seletor-fonte"));
  }

  function doGrupo(item, fonte) {
    var grupo = item.getAttribute("data-grupo");
    return Boolean(grupo) && grupo.split(" ").indexOf(fonte) !== -1;
  }

  // A luz fica do tamanho e no lugar do item escolhido (vale deitado ou em lista).
  // Num seletor escondido (a segunda escolha, fora do RD Station) não há o que medir.
  function posicionar(seletor) {
    var item = seletor.querySelector('.seletor-fonte[aria-current="true"]');
    var luz = seletor.querySelector(".seletor-luz");
    if (!item || !luz || !item.offsetWidth) return;
    luz.style.width = item.offsetWidth + "px";
    luz.style.height = item.offsetHeight + "px";
    luz.style.transform = "translate(" + item.offsetLeft + "px," + item.offsetTop + "px)";
  }

  function posicionarTodos() { seletores.forEach(posicionar); }

  function escolher(item, seletor) {
    var fonte = item.getAttribute("data-fonte");
    if (!fonte || fonte === palco.getAttribute("data-fonte-ativa")) return;
    var parametro = seletor.getAttribute("data-parametro") || "fonte";

    seletores.forEach(function (s) {
      itens(s).forEach(function (outro) {
        var aceso = outro.getAttribute("data-fonte") === fonte || doGrupo(outro, fonte);
        if (doGrupo(outro, fonte)) {
          outro.setAttribute("data-fonte", fonte);
          outro.setAttribute("href", "?" + parametro + "=" + encodeURIComponent(fonte));
        }
        if (aceso) outro.setAttribute("aria-current", "true");
        else outro.removeAttribute("aria-current");
      });
    });

    // Tira e põe a classe para a animação de entrada recomeçar.
    palco.classList.remove("trocando", "chegando");
    palco.setAttribute("data-fonte-ativa", fonte);
    void palco.offsetWidth;
    posicionarTodos();
    palco.classList.add("trocando");
    clearTimeout(fimDaTroca);
    fimDaTroca = setTimeout(function () { palco.classList.remove("trocando"); }, 900);

    try {
      var endereco = new URL(window.location.href);
      endereco.searchParams.set(parametro, fonte);
      window.history.replaceState(null, "", endereco);
    } catch (e) { /* endereço fica como está; a troca já aconteceu */ }
  }

  seletores.forEach(function (seletor) {
    seletor.addEventListener("click", function (evento) {
      var item = evento.target.closest(".seletor-fonte");
      if (!item || evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.button !== 0) return;
      evento.preventDefault();
      escolher(item, seletor);
    });
    seletor.classList.add("com-luz");
  });

  window.addEventListener("resize", posicionarTodos);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(posicionarTodos);

  posicionarTodos();
  // A transição só liga depois da primeira posição: a luz não "viaja" ao abrir a tela.
  requestAnimationFrame(function () {
    requestAnimationFrame(function () {
      seletores.forEach(function (s) { s.classList.add("viva"); });
    });
  });
})();
