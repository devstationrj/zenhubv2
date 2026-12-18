/* Zen Plus — o menu do botão direito (preparado em 15/11/2026; as ações entram depois).

   Como vai funcionar:
     - O HTML marca o que tem menu: data-menu-contexto="<tipo>" (ex.: "cartao",
       "lista", "quadro"). O elemento pode levar dados nos próprios atributos
       (data-cartao, data-lista...) para o menu saber do que se trata.
     - Cada tipo tem um "provedor": uma função que recebe o elemento e devolve
       a lista de itens [{ rotulo, acao, perigoso?, desativado? }]. `acao` é
       uma função (roda no clique) ou um endereço (abre como link). Um item
       { rotulo, cores: [{ valor, rotulo }], atual, aoEscolher, classe? } vira
       uma fileira de bolinhas de cor (classe cor-<valor>, a mesma dos cartões;
       `classe: "tipo-"` usa as cores dos tipos da agenda). Uma opção com
       `texto` (um emoji) mostra o texto no lugar da cor: as reações do chat.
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
    var foco = a.retorno && a.retorno.isConnected ? a.retorno : a.devolverFoco && a.origem && a.origem.isConnected ? a.origem : null;
    if (foco) foco.focus({ preventScroll: true });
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
      if (item.cores) {
        var grupo = document.createElement("div");
        grupo.className = "menu-contexto-cores";
        grupo.setAttribute("role", "group");
        grupo.setAttribute("aria-label", item.rotulo);
        var titulo = document.createElement("span");
        titulo.className = "menu-contexto-rotulo";
        titulo.textContent = item.rotulo;
        grupo.appendChild(titulo);
        item.cores.forEach(function (cor) {
          var bolinha = document.createElement("button");
          bolinha.type = "button";
          bolinha.setAttribute("role", "menuitem");
          // Com `texto` (um emoji) a opção mostra o texto em vez da bolinha de cor.
          if (cor.texto) {
            bolinha.className = "menu-contexto-cor menu-contexto-emoji";
            bolinha.textContent = cor.texto;
          } else {
            bolinha.className = "menu-contexto-cor " + (item.classe || "cor-") + String(cor.valor).replace(/[^\w-]/g, "");
          }
          bolinha.title = cor.rotulo;
          bolinha.setAttribute("aria-label", item.rotulo + ": " + cor.rotulo);
          if (cor.valor === item.atual) bolinha.setAttribute("aria-current", "true");
          bolinha.addEventListener("click", function () {
            fechar();
            item.aoEscolher(cor.valor, origem);
          });
          grupo.appendChild(bolinha);
        });
        menu.appendChild(grupo);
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

  /* Abre o menu do elemento em (x, y). Também serve a um botão (o ⌄ do chat) e ao toque
     longo: `retorno` recebe o foco quando o menu fecha. Devolve false se não há itens. */
  function abrirEm(alvo, x, y, retorno) {
    if (!alvo) return false;
    var provedor = provedores[alvo.getAttribute("data-menu-contexto")];
    if (!provedor) return false; // ainda sem ações para este tipo: menu do navegador
    var itens = provedor(alvo) || [];
    if (!itens.length) return false;
    fechar();
    var menu = montar(itens, alvo);
    document.body.appendChild(menu);
    posicionar(menu, x, y);
    aberto = { menu: menu, origem: alvo, retorno: retorno || null, devolverFoco: alvo.matches("a, button, [tabindex]") };
    var primeiro = menu.querySelector("[role=menuitem]:not([disabled])");
    if (primeiro) primeiro.focus({ preventScroll: true });
    return true;
  }

  document.addEventListener("contextmenu", function (evento) {
    if (!(evento.target instanceof Element)) return;
    // Dentro de um campo de texto o menu nativo (colar, corrigir) é o que a pessoa quer.
    if (evento.target.closest("input, textarea, [contenteditable]")) return;
    var alvo = evento.target.closest("[data-menu-contexto]");
    if (!alvo) return;
    if (abrirEm(alvo, evento.clientX, evento.clientY)) evento.preventDefault();
  });

  document.addEventListener("pointerdown", function (evento) {
    if (aberto && !(evento.target instanceof Element && aberto.menu.contains(evento.target))) fechar();
  }, true);
  document.addEventListener("keydown", function (evento) {
    if (!aberto) return;
    if (evento.key === "Escape") { evento.preventDefault(); fechar(); return; }
    if (["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft"].indexOf(evento.key) < 0) return;
    var itens = Array.prototype.filter.call(aberto.menu.querySelectorAll("[role=menuitem]"), function (el) { return !el.disabled; });
    if (!itens.length) return;
    evento.preventDefault();
    var i = itens.indexOf(document.activeElement);
    var frente = evento.key === "ArrowDown" || evento.key === "ArrowRight";
    var proximo = frente ? (i + 1) % itens.length : (i - 1 + itens.length) % itens.length;
    itens[proximo].focus();
  });
  window.addEventListener("scroll", fechar, true);
  window.addEventListener("resize", fechar);
  window.addEventListener("blur", fechar);

  /* POST de fundo numa rota (com o token de CSRF); depois confere o bloco vivo onde o
     elemento está, como o arraste faz. Os provedores usam isto para agir sem recarregar. */
  function enviar(endereco, campos, origem) {
    var meta = document.querySelector('meta[name="csrf-token"]');
    var bloco = (origem && origem.closest("[data-vivo]")) || null;
    fetch(endereco, {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": meta ? meta.getAttribute("content") : "", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(campos || {}).toString(),
    }).then(function (resposta) {
      // 409 = alguém mexeu antes; em qualquer caso a tela passa a mostrar o que o servidor tem.
      if (!resposta.ok && resposta.status !== 409) throw new Error(String(resposta.status));
      if (bloco && bloco.isConnected) bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
      else window.location.reload();
    }).catch(function () {
      window.location.reload();
    });
  }

  window.ZenMenu = { registrar: registrar, fechar: fechar, enviar: enviar, abrirEm: abrirEm };
})();
