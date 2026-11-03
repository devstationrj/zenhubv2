// A tela de ajustar o enquadramento (03/11/2026): arrastar a imagem dentro do recorte
// move o foco; a régua aproxima; as prévias (capa, miniatura, avatar) acompanham. Os
// campos numéricos são a verdade — é o que o formulário manda — e o arraste só os
// preenche. Sem JavaScript a página continua funcionando pelos campos.
(function () {
  "use strict";

  var form = document.querySelector("[data-ajuste-imagem]");
  if (!form) return;
  var recorte = form.querySelector("[data-ajuste-recorte]");
  var alvo = form.querySelector("[data-ajuste-imagem-alvo]");
  var campoX = form.querySelector("[data-ajuste-x]");
  var campoY = form.querySelector("[data-ajuste-y]");
  var campoZoom = form.querySelector("[data-ajuste-zoom]");
  var saidaZoom = form.querySelector("[data-ajuste-zoom-valor]");
  var previas = Array.prototype.slice.call(form.querySelectorAll("[data-ajuste-previa] img"));
  var minimo = Number(form.getAttribute("data-zoom-minimo")) || 100;
  var maximo = Number(form.getAttribute("data-zoom-maximo")) || 250;

  function limitar(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function ler() {
    return {
      x: limitar(Math.round(Number(campoX.value) || 0), 0, 100),
      y: limitar(Math.round(Number(campoY.value) || 0), 0, 100),
      z: limitar(Math.round(Number(campoZoom.value) || minimo), minimo, maximo),
    };
  }
  // O mesmo desenho do enquadramento.js: scale com origem no foco e um clip-path que
  // segura a imagem dentro da própria caixa.
  function pintar(img, a) {
    var z = a.z / 100, k = 1 - 1 / z;
    img.style.objectPosition = a.x + "% " + a.y + "%";
    img.style.transformOrigin = a.x + "% " + a.y + "%";
    img.style.transform = z > 1 ? "scale(" + z + ")" : "";
    img.style.clipPath = z > 1 ? "inset(" + (a.y * k) + "% " + ((100 - a.x) * k) + "% " + ((100 - a.y) * k) + "% " + (a.x * k) + "%)" : "";
  }
  function aplicar() {
    var a = ler();
    pintar(alvo, a);
    previas.forEach(function (p) { pintar(p, a); });
    saidaZoom.textContent = a.z + "%";
    recorte.style.setProperty("--mira-x", a.x + "%");
    recorte.style.setProperty("--mira-y", a.y + "%");
  }
  function gravar(x, y) {
    campoX.value = limitar(Math.round(x), 0, 100);
    campoY.value = limitar(Math.round(y), 0, 100);
    aplicar();
  }

  [campoX, campoY, campoZoom].forEach(function (c) { c.addEventListener("input", aplicar); });
  form.querySelector("[data-ajuste-centralizar]").addEventListener("click", function () {
    campoX.value = 50; campoY.value = 50; campoZoom.value = 100; aplicar();
  });

  // Arrastar: mover o ponteiro para a direita traz a parte direita da imagem para o
  // centro — ou seja, o foco anda junto com o ponteiro (em % do recorte).
  var arraste = null;
  var moveu = false; // um arraste de verdade nao conta como clique no fim
  recorte.addEventListener("pointerdown", function (e) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.preventDefault();
    var a = ler();
    moveu = false;
    arraste = { x0: e.clientX, y0: e.clientY, fx: a.x, fy: a.y, largura: recorte.clientWidth, altura: recorte.clientHeight };
    recorte.setPointerCapture(e.pointerId);
    recorte.classList.add("arrastando");
  });
  recorte.addEventListener("pointermove", function (e) {
    if (!arraste) return;
    if (Math.abs(e.clientX - arraste.x0) > 3 || Math.abs(e.clientY - arraste.y0) > 3) moveu = true;
    if (!moveu) return;
    var dx = (e.clientX - arraste.x0) / arraste.largura * 100;
    var dy = (e.clientY - arraste.y0) / arraste.altura * 100;
    gravar(arraste.fx - dx, arraste.fy - dy);
  });
  function soltar() { arraste = null; recorte.classList.remove("arrastando"); }
  recorte.addEventListener("pointerup", soltar);
  recorte.addEventListener("pointercancel", soltar);
  recorte.addEventListener("lostpointercapture", soltar);
  // Um clique simples leva o foco para o ponto clicado.
  recorte.addEventListener("click", function (e) {
    if (moveu) { moveu = false; return; }
    var r = recorte.getBoundingClientRect();
    gravar((e.clientX - r.left) / r.width * 100, (e.clientY - r.top) / r.height * 100);
  });
  recorte.addEventListener("keydown", function (e) {
    var a = ler(), passo = e.shiftKey ? 10 : 2;
    if (e.key === "ArrowLeft") gravar(a.x - passo, a.y);
    else if (e.key === "ArrowRight") gravar(a.x + passo, a.y);
    else if (e.key === "ArrowUp") gravar(a.x, a.y - passo);
    else if (e.key === "ArrowDown") gravar(a.x, a.y + passo);
    else return;
    e.preventDefault();
  });
  recorte.setAttribute("tabindex", "0");
  aplicar();
})();
