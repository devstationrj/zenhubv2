// As gavetas do topo (22/10/2026): o balão do chat e o sino. Cada botão abre um
// painel com um bloco vivo (tempo-real.js); ao abrir, o bloco é pedido na hora
// (vivo:conferir). O número no botão sai de data-contador-valor, que o bloco
// traz — então o tempo real atualiza o contador mesmo com a gaveta fechada.
// "Marcar todas como lidas" vai por fetch, sem sair da tela.
(function () {
  "use strict";

  var gavetas = Array.prototype.slice.call(document.querySelectorAll("[data-gaveta]"));
  if (!gavetas.length) return;

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  function fechar(g) {
    g.painel.hidden = true;
    g.botao.setAttribute("aria-expanded", "false");
    g.raiz.classList.remove("aberta");
  }
  function abrir(g) {
    gavetas.forEach(function (o) { if (o !== g) fechar(o); });
    g.painel.hidden = false;
    g.botao.setAttribute("aria-expanded", "true");
    g.raiz.classList.add("aberta");
    g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
  }

  function atualizarContador(g) {
    var topo = g.bloco.querySelector("[data-contador-valor]");
    if (!topo) return;
    var n = Number(topo.getAttribute("data-contador-valor")) || 0;
    g.contador.textContent = n > 99 ? "99+" : String(n);
    g.contador.hidden = n === 0;
    g.botao.classList.toggle("com-novas", n > 0);
  }

  gavetas = gavetas.map(function (raiz) {
    var g = {
      raiz: raiz,
      botao: raiz.querySelector("[data-gaveta-abrir]"),
      painel: raiz.querySelector(".topo-painel"),
      bloco: raiz.querySelector("[data-gaveta-bloco]"),
      contador: raiz.querySelector("[data-contador]"),
    };
    g.botao.addEventListener("click", function () {
      if (g.painel.hidden) abrir(g);
      else fechar(g);
    });
    g.bloco.addEventListener("vivo:depois", function () { atualizarContador(g); });
    // Ler todas sem sair da tela.
    g.bloco.addEventListener("submit", function (evento) {
      var form = evento.target;
      if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-ler-todas")) return;
      evento.preventDefault();
      fetch(form.getAttribute("action"), {
        method: "POST", credentials: "same-origin",
        headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf() },
      }).then(function () { g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true })); });
    });
    return g;
  });

  // Ao carregar, os blocos pedem o conteudo uma vez para o contador ficar certo
  // (o tempo real so avisa de mudancas a partir de agora).
  window.setTimeout(function () {
    gavetas.forEach(function (g) { g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true })); });
  }, 300);

  document.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    gavetas.forEach(function (g) {
      if (!g.painel.hidden && alvo && !g.raiz.contains(alvo)) fechar(g);
    });
  });
  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape") gavetas.forEach(fechar);
  });
})();
