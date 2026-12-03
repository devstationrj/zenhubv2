/*
 * Tema do Zen Plus: Noite, Dia ou Auto (21/10/2026).
 *
 * Este arquivo carrega no <head>, sem defer e ANTES das folhas de estilo:
 * ele põe data-tema="noite" ou "dia" no <html> antes do navegador pintar,
 * para a página não piscar de uma cor para a outra. Por isso só mexe no
 * <html> na largada; o botão com sol e lua no topo só existe depois e é
 * ligado por delegação.
 *
 *   - "dia" é o padrão: o claro, cartões brancos sobre cinza;
 *   - "noite" usa o fundo cinza-escuro da referência;
 *   - "auto" mantém compatibilidade com escolhas antigas: Dia das 6h às 18h,
 *     Noite fora disso. O botão passa a salvar uma escolha explícita.
 *
 * A escolha fica no navegador de cada pessoa (localStorage). O céu
 * (estrelas.js) escuta "tema:mudou" para parar ou voltar a desenhar.
 */
(function () {
  "use strict";

  var CHAVE = "central-zen:tema";
  var raiz = document.documentElement;
  var escolha = guardada();

  function guardada() {
    try {
      var v = localStorage.getItem(CHAVE);
      return v === "dia" || v === "noite" || v === "auto" ? v : "dia";
    } catch (e) {
      return "dia"; // navegador sem storage: a escolha vale só nesta visita
    }
  }

  function guardar(v) {
    try {
      localStorage.setItem(CHAVE, v);
    } catch (e) {
      /* privado ou bloqueado: segue sem guardar */
    }
  }

  function porHora() {
    var h = new Date().getHours();
    return h >= 6 && h < 18 ? "dia" : "noite";
  }

  function marcar() {
    var botoes = document.querySelectorAll("[data-tema-botao]");
    for (var i = 0; i < botoes.length; i++) {
      var b = botoes[i];
      b.setAttribute("aria-pressed", b.getAttribute("data-tema-botao") === escolha ? "true" : "false");
    }
    var alternadores = document.querySelectorAll("[data-tema-alternar]");
    var rotulo = raiz.getAttribute("data-tema") === "noite" ? "Ativar modo dia" : "Ativar modo noite";
    for (var j = 0; j < alternadores.length; j++) {
      alternadores[j].setAttribute("aria-label", rotulo);
      alternadores[j].setAttribute("title", rotulo);
    }
  }

  function aplicar() {
    var efetivo = escolha === "auto" ? porHora() : escolha;
    var mudou = raiz.getAttribute("data-tema") !== efetivo;
    raiz.setAttribute("data-tema", efetivo);
    raiz.setAttribute("data-tema-escolha", escolha);
    if (mudou && typeof CustomEvent === "function") {
      document.dispatchEvent(new CustomEvent("tema:mudou", { detail: { tema: efetivo, escolha: escolha } }));
    }
    marcar();
  }

  function escolher(v) {
    if (v !== "dia" && v !== "noite" && v !== "auto") return false;
    escolha = v;
    guardar(escolha);
    aplicar();
    return true;
  }

  // A mesma preferência é usada pela Central, Meetings e janelas destacadas.
  window.ZenTema = { escolher: escolher };
  window.addEventListener("storage", function (ev) {
    if (ev.key === CHAVE || ev.key === null) {
      escolha = guardada();
      aplicar();
    }
  });
  aplicar();

  // A barra lateral recolhida (só ícones) também é escolha do navegador, e
  // precisa valer antes de pintar: senão a barra abriria e fecharia a cada tela.
  try {
    if (localStorage.getItem("central-zen:nav") === "recolhida") raiz.classList.add("nav-recolhida");
  } catch (e) {
    /* sem storage: a barra abre inteira */
  }

  document.addEventListener("click", function (ev) {
    var alvo = ev.target;
    var alternar = alvo && alvo.closest ? alvo.closest("[data-tema-alternar]") : null;
    if (alternar) {
      escolher(raiz.getAttribute("data-tema") === "noite" ? "dia" : "noite");
      return;
    }
    var botao = alvo && alvo.closest ? alvo.closest("[data-tema-botao]") : null;
    if (!botao) return;
    escolher(botao.getAttribute("data-tema-botao"));
  });

  document.addEventListener("DOMContentLoaded", marcar);

  // No automático, a virada das 6h e das 18h chega sozinha.
  setInterval(function () {
    if (escolha === "auto") aplicar();
  }, 60000);
})();
