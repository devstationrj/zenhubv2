/*
 * Tema da Central de Marketing: Noite, Dia ou Auto (21/10/2026).
 *
 * Este arquivo carrega no <head>, sem defer e ANTES das folhas de estilo:
 * ele põe data-tema="noite" ou "dia" no <html> antes do navegador pintar,
 * para a página não piscar de uma cor para a outra. Por isso só mexe no
 * <html> na largada; os botões do seletor (na barra lateral) só existem
 * depois, e são ligados por delegação.
 *
 *   - "dia" é o padrão: o claro, cartões brancos sobre cinza;
 *   - "noite" é o preto, com o céu de estrelas atrás da área de trabalho;
 *   - "auto" escolhe pela hora (como o Halcyon faz): Dia das 6h às 18h,
 *     Noite fora disso, conferindo a cada minuto.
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
    var botao = alvo && alvo.closest ? alvo.closest("[data-tema-botao]") : null;
    if (!botao) return;
    escolha = botao.getAttribute("data-tema-botao");
    guardar(escolha);
    aplicar();
  });

  document.addEventListener("DOMContentLoaded", marcar);

  // No automático, a virada das 6h e das 18h chega sozinha.
  setInterval(function () {
    if (escolha === "auto") aplicar();
  }, 60000);
})();
