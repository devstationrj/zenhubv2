/* Zen Plus — o menu do botão direito (preparado em 15/11/2026; as ações entram depois).

   Como vai funcionar:
     - O HTML marca o que tem menu: data-menu-contexto="<tipo>" (ex.: "cartao",
       "lista", "quadro"). O elemento pode levar dados nos próprios atributos
       (data-cartao, data-lista...) para o menu saber do que se trata.
     - Cada tipo tem um "provedor": uma função que recebe o elemento e devolve
       a lista de itens [{ rotulo, acao, perigoso?, desativado? }]. `acao` é
       uma função (roda no clique) ou um endereço (abre como link).
     - Sem provedor para o tipo, nada muda: o menu nativo do navegador aparece
       como sempre. Por isso este arquivo pode ir para o ar antes das ações.

   Registro: window.ZenMenu.registrar("cartao", function (el) { return [...]; })
   Uma só janela aberta por vez; Esc, clique fora, rolagem e redimensionar
   fecham. Setas andam pelos itens; Enter aciona. No celular, segurar o dedo
   já é "pegar o cartão" (quadro.js), então aqui só vale o mouse.

   Sem este arquivo, nada falta: tudo que o menu vier a fazer já existe em
   botão, link ou formulário na tela.
*/
(function () {
  "use strict";

  var provedores = {};
  var aberto = null;

  function registrar(tipo, provedor) {
    if (typeof provedor === "function") provedores[tipo] = provedor;
  }

  function fechar() {
    if (!aberto) return;
    var a = aberto;
    aberto = null;
    a.menu.remove();
    if (a.origem && a.origem.isConnected && a.devolverFoco) a.origem.focus({ preventScroll: true });
  }

  function montar(itens, origem) {
    var menu = document.createElement("div");
    menu.className = "menu-contexto";
    menu.setAttribute("role", "menu");
    itens.forEach(function (item) {
      if (item === "-" || item.separador) {
        var sep = document.createElement("hr");
        sep.setAttribute("role", "separator");
        menu.appendChild(sep);
        return;
      }
      var el = typeof item.acao === "string" ? document.createElement("a") : document.createElement("button");
      if (el.tagName === "A") el.href = item.acao;
      else el.type = "button";
      el.setAttribute("role", "menuitem");
      el.className = "menu-contexto-item" + (item.perigoso ? " perigoso" : "");
      el.textContent = item.rotulo;
      if (item.desativado) {
        el.setAttribute("aria-disabled", "true");
        el.disabled = true;
      } else if (typeof item.acao === "function") {
        el.addEventListener("click", function () {
          fechar();
          item.acao(origem);
        });
      } else {
        el.addEventListener("click", fechar);
      }
      menu.appendChild(el);
    });
    return menu;
  }

  function posicionar(menu, x, y) {
    menu.style.left = "0";
    menu.style.top = "0";
    var r = menu.getBoundingClientRect();
    var esq = Math.min(x, window.innerWidth - r.width - 8);
    var topo = Math.min(y, window.innerHeight - r.height - 8);
    menu.style.left = Math.max(8, esq) + "px";
    menu.style.top = Math.max(8, topo) + "px";
  }

  document.addEventListener("contextmenu", function (evento) {
    if (!(evento.target instanceof Element)) return;
    // Dentro de um campo de texto o menu nativo (colar, corrigir) é o que a pessoa quer.
    if (evento.target.closest("input, textarea, [contenteditable]")) return;
    var alvo = evento.target.closest("[data-menu-contexto]");
    if (!alvo) return;
    var provedor = provedores[alvo.getAttribute("data-menu-contexto")];
    if (!provedor) return; // ainda sem ações para este tipo: menu do navegador
    var itens = provedor(alvo) || [];
    if (!itens.length) return;

    evento.preventDefault();
    fechar();
    var menu = montar(itens, alvo);
    document.body.appendChild(menu);
    posicionar(menu, evento.clientX, evento.clientY);
    aberto = { menu: menu, origem: alvo, devolverFoco: alvo.matches("a, button, [tabindex]") };
    var primeiro = menu.querySelector("[role=menuitem]:not([disabled])");
    if (primeiro) primeiro.focus();
  });

  document.addEventListener("pointerdown", function (evento) {
    if (aberto && !(evento.target instanceof Element && aberto.menu.contains(evento.target))) fechar();
  }, true);
  document.addEventListener("keydown", function (evento) {
    if (!aberto) return;
    if (evento.key === "Escape") { evento.preventDefault(); fechar(); return; }
    if (evento.key !== "ArrowDown" && evento.key !== "ArrowUp") return;
    var itens = Array.prototype.filter.call(aberto.menu.querySelectorAll("[role=menuitem]"), function (el) { return !el.disabled; });
    if (!itens.length) return;
    evento.preventDefault();
    var i = itens.indexOf(document.activeElement);
    var proximo = evento.key === "ArrowDown" ? (i + 1) % itens.length : (i - 1 + itens.length) % itens.length;
    itens[proximo].focus();
  });
  window.addEventListener("scroll", fechar, true);
  window.addEventListener("resize", fechar);
  window.addEventListener("blur", fechar);

  window.ZenMenu = { registrar: registrar, fechar: fechar };
})();
