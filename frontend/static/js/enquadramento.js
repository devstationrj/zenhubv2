// O enquadramento das imagens personalizadas (03/11/2026). Toda tela logada leva no
// <body> o mapa data-ajustes = { "caminho em media/": [focoX, focoY, zoom] } (de
// core_ajusteimagem). Aqui, cada <img src="/media/..."> que está no mapa ganha o
// ponto de foco (object-position) e a aproximação (transform: scale, com a origem no
// foco). Vale para capas, miniaturas e avatares, todos com object-fit: cover dentro
// de um contêiner que corta. Os blocos que o tempo real troca entram pelo observador.
(function () {
  "use strict";

  var mapa = null;
  try { mapa = JSON.parse(document.body.getAttribute("data-ajustes") || "{}"); } catch { mapa = {}; }
  if (!mapa || !Object.keys(mapa).length) return;

  function caminhoDe(img) {
    var src = img.getAttribute("src") || "";
    var m = /^\/media\/([^?#]+)/.exec(src);
    if (!m) return null;
    try { return decodeURIComponent(m[1]); } catch { return m[1]; }
  }

  function aplicar(img) {
    if (img.hasAttribute("data-ajuste-imagem-alvo") || img.closest("[data-ajuste-previa]")) return; // a tela de ajuste cuida de si
    var caminho = caminhoDe(img);
    var a = caminho && mapa[caminho];
    if (!a) return;
    var x = Number(a[0]), y = Number(a[1]), z = Number(a[2]) / 100;
    img.style.objectPosition = x + "% " + y + "%";
    if (z > 1) {
      // A aproximação é um scale com origem no foco. Para a imagem não vazar da caixa
      // dela (nem cobrir o título embaixo), um clip-path inset recorta, no espaço local
      // da imagem, exatamente a parte que depois do scale cai dentro da caixa original.
      var k = 1 - 1 / z;
      img.style.transformOrigin = x + "% " + y + "%";
      img.style.transform = "scale(" + z + ")";
      img.style.clipPath = "inset(" + (y * k) + "% " + ((100 - x) * k) + "% " + ((100 - y) * k) + "% " + (x * k) + "%)";
    }
    img.setAttribute("data-enquadrada", "");
  }

  function varrer(raiz) {
    if (raiz.nodeType !== 1) return;
    if (raiz.tagName === "IMG") aplicar(raiz);
    raiz.querySelectorAll("img").forEach(aplicar);
  }

  varrer(document.body);
  new MutationObserver(function (mutacoes) {
    mutacoes.forEach(function (m) { m.addedNodes.forEach(varrer); });
  }).observe(document.body, { childList: true, subtree: true });
})();
