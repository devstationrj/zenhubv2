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

  // Mouse no fundo: navegar lateralmente sem depender da barra de rolagem.
  // Cartoes e controles continuam com seus proprios gestos; no toque vale a rolagem nativa.
  var navegacao = null;
  var ignorarClique = false;
  document.addEventListener("pointerdown", function (ev) {
    ignorarClique = false;
    if (ev.pointerType !== "mouse" || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || !(ev.target instanceof Element)) return;
    if (ev.target.closest("[data-cartao],a,button,input,select,textarea,label,form,summary,details,.lista-adicionar")) return;
    var quadro = ev.target.closest("[data-navegar-quadro]");
    if (!quadro || quadro.scrollWidth <= quadro.clientWidth) return;
    navegacao = { quadro: quadro, id: ev.pointerId, x: ev.clientX, y: ev.clientY, esquerda: quadro.scrollLeft, ativa: false, segurou: false };
  });
  document.addEventListener("pointermove", function (ev) {
    var n = navegacao;
    if (!n || ev.pointerId !== n.id) return;
    if (!(ev.buttons & 1)) return encerrar();
    var dx = ev.clientX - n.x;
    if (!n.ativa) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(ev.clientY - n.y)) return;
      n.ativa = true;
      n.segurou = !n.quadro.hasAttribute("data-segurar");
      n.quadro.setAttribute("data-segurar", "");
      n.quadro.classList.add("quadro-navegando");
      document.body.classList.add("navegando-quadro");
      var selecao = window.getSelection();
      if (selecao) selecao.removeAllRanges();
      try { n.quadro.setPointerCapture(n.id); } catch (e) { /* ponteiro ja encerrado */ }
    }
    ev.preventDefault();
    n.quadro.scrollLeft = n.esquerda - dx;
  });
  function encerrar() {
    var n = navegacao;
    if (!n) return;
    navegacao = null;
    if (!n.ativa) return;
    ignorarClique = true;
    window.setTimeout(function () { ignorarClique = false; }, 0);
    n.quadro.classList.remove("quadro-navegando");
    document.body.classList.remove("navegando-quadro");
    if (n.quadro.hasPointerCapture(n.id)) n.quadro.releasePointerCapture(n.id);
    if (n.segurou) {
      n.quadro.removeAttribute("data-segurar");
      document.dispatchEvent(new CustomEvent("vivo:liberar"));
    }
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (nome) {
    document.addEventListener(nome, function (ev) { if (navegacao && ev.pointerId === navegacao.id) encerrar(); });
  });
  window.addEventListener("blur", encerrar);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") encerrar(); });
  document.addEventListener("click", function (ev) {
    if (!ignorarClique) return;
    ignorarClique = false;
    ev.preventDefault();
    ev.stopPropagation();
  }, true);
})();
