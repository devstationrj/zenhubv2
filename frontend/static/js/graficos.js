/* Central de Marketing — a camada de passar o mouse dos gráficos de montanha.

   Cada <figure data-montanha> traz os pontos já calculados pelo servidor
   ([x, y, rótulo, valor] no espaço do viewBox). Aqui só se mostra:
     - uma linha vertical que segue o mouse e gruda no dia/mês mais próximo;
     - a caixinha com o valor (o valor em destaque, o rótulo embaixo);
     - no teclado, ← → percorrem os pontos com o gráfico em foco.
   A caixinha só realça: todo valor também está na tabela "Ver os números".

   Por delegação no documento: vale também para o bloco que o tempo-real.js
   troca sozinho quando chegam números novos.
*/
(function () {
  "use strict";

  function dadosDe(figura) {
    if (!figura._pontos) {
      try {
        figura._pontos = JSON.parse(figura.getAttribute("data-montanha") || "[]");
      } catch (e) {
        figura._pontos = [];
      }
    }
    return figura._pontos;
  }

  function mostrar(figura, indice) {
    var pontos = dadosDe(figura);
    if (!pontos.length) return;
    indice = Math.max(0, Math.min(pontos.length - 1, indice));
    figura._indice = indice;
    var p = pontos[indice];
    var svg = figura.querySelector("svg");
    var mira = svg.querySelector(".montanha-mira");
    var ponto = svg.querySelector(".montanha-mira-ponto");
    mira.setAttribute("x1", p[0]);
    mira.setAttribute("x2", p[0]);
    mira.setAttribute("visibility", "visible");
    ponto.setAttribute("cx", p[0]);
    ponto.setAttribute("cy", p[1]);
    ponto.setAttribute("visibility", "visible");

    var dica = figura.querySelector(".montanha-dica");
    // Texto que veio da plataforma: sempre textContent, nunca innerHTML.
    dica.querySelector("strong").textContent = p[3];
    dica.querySelector("span").textContent = p[2];
    dica.hidden = false;

    // Posiciona sobre o ponto, sem sair do cartão.
    var vb = svg.viewBox.baseVal;
    var larguraReal = svg.getBoundingClientRect().width;
    var escala = larguraReal / vb.width;
    var x = p[0] * escala;
    var y = p[1] * escala;
    var w = dica.offsetWidth;
    var esquerda = Math.max(0, Math.min(larguraReal - w, x - w / 2));
    var topo = y - dica.offsetHeight - 12;
    if (topo < 0) topo = y + 14;
    dica.style.transform = "translate(" + Math.round(esquerda) + "px," + Math.round(topo) + "px)";
  }

  function esconder(figura) {
    var svg = figura.querySelector("svg");
    svg.querySelector(".montanha-mira").setAttribute("visibility", "hidden");
    svg.querySelector(".montanha-mira-ponto").setAttribute("visibility", "hidden");
    figura.querySelector(".montanha-dica").hidden = true;
  }

  /** O ponto mais perto do mouse, na horizontal: quem lê mira uma data, não uma linha de 2px. */
  function maisPerto(figura, evento) {
    var svg = figura.querySelector("svg");
    var matriz = svg.getScreenCTM();
    if (!matriz) return -1;
    var pt = svg.createSVGPoint();
    pt.x = evento.clientX;
    pt.y = evento.clientY;
    var x = pt.matrixTransform(matriz.inverse()).x;
    var pontos = dadosDe(figura);
    var melhor = 0;
    for (var i = 1; i < pontos.length; i++) {
      if (Math.abs(pontos[i][0] - x) < Math.abs(pontos[melhor][0] - x)) melhor = i;
    }
    return melhor;
  }

  function figuraDe(alvo) {
    return alvo instanceof Element ? alvo.closest("figure[data-montanha]") : null;
  }

  document.addEventListener("pointermove", function (evento) {
    var figura = figuraDe(evento.target);
    if (!figura || !evento.target.closest("svg")) return;
    var i = maisPerto(figura, evento);
    if (i >= 0 && i !== figura._indice) mostrar(figura, i);
  });
  document.addEventListener("pointerout", function (evento) {
    var figura = figuraDe(evento.target);
    if (!figura) return;
    var para = evento.relatedTarget;
    if (para instanceof Node && figura.querySelector(".montanha-palco").contains(para)) return;
    if (document.activeElement !== figura.querySelector("svg")) {
      figura._indice = undefined;
      esconder(figura);
    }
  });

  document.addEventListener("focusin", function (evento) {
    var figura = figuraDe(evento.target);
    if (figura && evento.target.matches("svg")) mostrar(figura, dadosDe(figura).length - 1);
  });
  document.addEventListener("focusout", function (evento) {
    var figura = figuraDe(evento.target);
    if (figura && evento.target.matches("svg")) {
      figura._indice = undefined;
      esconder(figura);
    }
  });
  document.addEventListener("keydown", function (evento) {
    var figura = figuraDe(evento.target);
    if (!figura || !evento.target.matches("svg")) return;
    var i = figura._indice === undefined ? dadosDe(figura).length - 1 : figura._indice;
    if (evento.key === "ArrowLeft") i -= 1;
    else if (evento.key === "ArrowRight") i += 1;
    else if (evento.key === "Home") i = 0;
    else if (evento.key === "End") i = dadosDe(figura).length - 1;
    else return;
    evento.preventDefault();
    mostrar(figura, i);
  });

  // O bloco trocado pelo tempo-real traz figuras novas: o cache de pontos vai junto com a figura velha.
})();
