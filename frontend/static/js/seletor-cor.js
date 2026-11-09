// O seletor de cor do Zen Plus (05/11/2026), no jeito do "Editar cores" do Windows:
// o mapa de matiz e saturacao, a regua de brilho, a previa, o hexadecimal e o RGB,
// as cores basicas e as cores personalizadas (as da paleta da Administracao).
//
// Dois lugares o usam:
//  - [data-seletor-cor]: o campo `hex` do cadastro de cor. O painel fica sempre aberto
//    e o campo de texto vira so a mostra do hexadecimal (nao se digita a cor).
//  - [data-paleta]: o painel de bolinhas de todo campo de cor. A bolinha "Outra cor"
//    abre o painel embaixo; a cor escolhida pinta a bolinha e vai no <input type="color">
//    escondido (que continua sendo o campo enviado: sem JavaScript, o seletor nativo vale).
(function () {
  "use strict";

  var BASICAS = [
    "#FF8080", "#FF0000", "#A05050", "#C06060", "#800000", "#80FFFF", "#00FFFF", "#4080FF", "#0040FF", "#0000FF", "#0040A0", "#000080",
    "#FFFF80", "#FFFF00", "#FF8040", "#FF8000", "#A05000", "#808000", "#8080FF", "#8000FF", "#4080C0", "#000040", "#800080", "#400080",
    "#80FF80", "#80FF00", "#40FF40", "#00FF40", "#00FF80", "#808040", "#FF80C0", "#FF80FF", "#FF00FF", "#FF0080", "#8080C0", "#A00040",
    "#008000", "#408040", "#008080", "#408080", "#004000", "#004040", "#800040", "#400040", "#000000", "#808080", "#C0C0C0", "#FFFFFF",
  ];

  function limita(n, a, b) { return Math.min(b, Math.max(a, n)); }
  function doisDigitos(n) { var s = Math.round(limita(n, 0, 255)).toString(16).toUpperCase(); return s.length < 2 ? "0" + s : s; }
  function hexDe(r, g, b) { return "#" + doisDigitos(r) + doisDigitos(g) + doisDigitos(b); }
  function rgbDe(hex) {
    var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim());
    if (!m) return null;
    var n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  // h em graus (0-360), s e v de 0 a 1.
  function hsvParaRgb(h, s, v) {
    var c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c, r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
  }
  function rgbParaHsv(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, h = 0;
    if (d) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    if (h < 0) h += 360;
    return [h, max ? d / max : 0, max];
  }

  function el(tag, classe, texto) {
    var e = document.createElement(tag);
    if (classe) e.className = classe;
    if (texto !== undefined) e.textContent = texto;
    return e;
  }

  /**
   * Monta o painel dentro de `raiz`. `personalizadas` sao hexadecimais da paleta.
   * Devolve { definir(hex), aoMudar(fn) }: definir nao dispara aoMudar.
   */
  function montarSeletor(raiz, personalizadas) {
    var estado = { h: 240, s: 1, v: 1 };
    var ouvintes = [];

    var mapa = el("div", "seletor-cor-mapa");
    mapa.tabIndex = 0; mapa.setAttribute("role", "application"); mapa.setAttribute("aria-label", "Matiz e saturação: arraste, ou use as setas");
    var mira = el("span", "seletor-cor-mira"); mapa.appendChild(mira);

    var previa = el("div", "seletor-cor-previa"); previa.setAttribute("aria-hidden", "true");

    var brilho = el("div", "seletor-cor-brilho");
    brilho.tabIndex = 0; brilho.setAttribute("role", "slider"); brilho.setAttribute("aria-label", "Brilho");
    brilho.setAttribute("aria-valuemin", "0"); brilho.setAttribute("aria-valuemax", "100");
    var cursor = el("span", "seletor-cor-cursor"); brilho.appendChild(cursor);

    var campos = el("div", "seletor-cor-campos");
    var hexSaida = el("output", "seletor-cor-hex", "#0000FF"); hexSaida.setAttribute("aria-live", "polite");
    campos.appendChild(hexSaida);
    var rgbInputs = ["Vermelho", "Verde", "Azul"].map(function (rotulo) {
      var linha = el("label", "seletor-cor-canal");
      var input = el("input"); input.type = "number"; input.min = "0"; input.max = "255"; input.step = "1"; input.inputMode = "numeric";
      linha.appendChild(input); linha.appendChild(el("span", null, rotulo));
      campos.appendChild(linha);
      return input;
    });

    var topo = el("div", "seletor-cor-topo");
    topo.appendChild(mapa); topo.appendChild(previa); topo.appendChild(brilho); topo.appendChild(campos);
    raiz.appendChild(topo);

    function grade(titulo, hexes, classe) {
      var bloco = el("div", "seletor-cor-grupo " + classe);
      bloco.appendChild(el("h4", null, titulo));
      var lista = el("div", "seletor-cor-grade");
      if (!hexes.length) lista.appendChild(el("span", "seletor-cor-vazio", "Nenhuma ainda. As cores salvas aparecem aqui."));
      hexes.forEach(function (hex) {
        var b = el("button", "seletor-cor-amostra"); b.type = "button"; b.title = hex;
        b.setAttribute("aria-label", "Cor " + hex); b.dataset.hex = hex; b.style.setProperty("--amostra", hex);
        b.addEventListener("click", function () { definir(hex); avisar(); });
        lista.appendChild(b);
      });
      bloco.appendChild(lista);
      raiz.appendChild(bloco);
      return lista;
    }
    var gradeBasicas = grade("Cores básicas", BASICAS, "seletor-cor-basicas");
    var gradePersonalizadas = grade("Cores personalizadas", personalizadas, "seletor-cor-personalizadas");

    function hexAtual() { var c = hsvParaRgb(estado.h, estado.s, estado.v); return hexDe(c[0], c[1], c[2]); }
    function pintar() {
      var hex = hexAtual();
      var c = hsvParaRgb(estado.h, estado.s, 1);
      mira.style.left = (estado.h / 360 * 100) + "%";
      mira.style.top = ((1 - estado.s) * 100) + "%";
      brilho.style.setProperty("--topo", hexDe(c[0], c[1], c[2]));
      brilho.setAttribute("aria-valuenow", String(Math.round(estado.v * 100)));
      cursor.style.top = ((1 - estado.v) * 100) + "%";
      previa.style.setProperty("--amostra", hex);
      hexSaida.value = hex; hexSaida.textContent = hex;
      var rgb = rgbDe(hex);
      rgbInputs.forEach(function (input, i) { if (document.activeElement !== input) input.value = String(rgb[i]); });
      [gradeBasicas, gradePersonalizadas].forEach(function (g) {
        Array.prototype.forEach.call(g.children, function (b) { if (b.dataset) b.setAttribute("aria-pressed", b.dataset.hex === hex ? "true" : "false"); });
      });
    }
    function avisar() { var hex = hexAtual(); ouvintes.forEach(function (fn) { fn(hex); }); }
    function definir(hex) {
      var rgb = rgbDe(hex);
      if (!rgb) return false;
      var hsv = rgbParaHsv(rgb[0], rgb[1], rgb[2]);
      // Preto e cinzas nao tem matiz: conserva a de antes, para a mira nao pular.
      if (hsv[1] > 0) estado.h = hsv[0];
      estado.s = hsv[1]; estado.v = hsv[2];
      pintar();
      return true;
    }

    // O mapa e a regua: arrastar com captura do ponteiro; setas no teclado.
    function arrastavel(alvo, aplicar) {
      var ativo = false;
      function ler(e) {
        var r = alvo.getBoundingClientRect();
        aplicar(limita((e.clientX - r.left) / r.width, 0, 1), limita((e.clientY - r.top) / r.height, 0, 1));
        pintar(); avisar();
      }
      alvo.addEventListener("pointerdown", function (e) {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        ativo = true; alvo.setPointerCapture(e.pointerId); alvo.focus({ preventScroll: true }); ler(e); e.preventDefault();
      });
      alvo.addEventListener("pointermove", function (e) { if (ativo) ler(e); });
      function soltar() { ativo = false; }
      alvo.addEventListener("pointerup", soltar); alvo.addEventListener("pointercancel", soltar); alvo.addEventListener("lostpointercapture", soltar);
    }
    arrastavel(mapa, function (x, y) { estado.h = x * 360; estado.s = 1 - y; });
    arrastavel(brilho, function (_x, y) { estado.v = 1 - y; });
    mapa.addEventListener("keydown", function (e) {
      var passo = e.shiftKey ? 10 : 1, mexeu = true;
      if (e.key === "ArrowLeft") estado.h = (estado.h - passo * 3.6 + 360) % 360;
      else if (e.key === "ArrowRight") estado.h = (estado.h + passo * 3.6) % 360;
      else if (e.key === "ArrowUp") estado.s = limita(estado.s + passo / 100, 0, 1);
      else if (e.key === "ArrowDown") estado.s = limita(estado.s - passo / 100, 0, 1);
      else mexeu = false;
      if (mexeu) { e.preventDefault(); pintar(); avisar(); }
    });
    brilho.addEventListener("keydown", function (e) {
      var passo = e.shiftKey ? 10 : 1, mexeu = true;
      if (e.key === "ArrowUp" || e.key === "ArrowRight") estado.v = limita(estado.v + passo / 100, 0, 1);
      else if (e.key === "ArrowDown" || e.key === "ArrowLeft") estado.v = limita(estado.v - passo / 100, 0, 1);
      else mexeu = false;
      if (mexeu) { e.preventDefault(); pintar(); avisar(); }
    });
    rgbInputs.forEach(function (input) {
      input.addEventListener("input", function () {
        var valores = rgbInputs.map(function (i) { return limita(Number(i.value) || 0, 0, 255); });
        definir(hexDe(valores[0], valores[1], valores[2])); avisar();
      });
    });

    pintar();
    return { definir: definir, aoMudar: function (fn) { ouvintes.push(fn); } };
  }

  function personalizadasDe(elemento) {
    try { var lista = JSON.parse(elemento.getAttribute("data-cores-personalizadas") || "[]"); return Array.isArray(lista) ? lista.filter(rgbDe) : []; }
    catch (_e) { return []; }
  }

  // 1. O cadastro de cor: o painel no lugar de digitar.
  document.querySelectorAll("[data-seletor-cor]").forEach(function (bloco) {
    var input = bloco.querySelector("input[type=text]");
    if (!input) return;
    var raiz = el("div", "seletor-cor");
    bloco.insertBefore(raiz, input);
    var seletor = montarSeletor(raiz, personalizadasDe(bloco));
    if (!seletor.definir(input.value)) { seletor.definir("#0004F6"); if (!input.value) input.value = "#0004F6"; }
    input.readOnly = true; input.classList.add("seletor-cor-mostra"); input.setAttribute("aria-label", "Cor escolhida (hexadecimal)");
    seletor.aoMudar(function (hex) { input.value = hex; });
  });

  // 2. As bolinhas de todo campo de cor: "Outra cor" abre o painel embaixo.
  document.querySelectorAll("[data-paleta]").forEach(function (painel) {
    var outra = painel.querySelector(".paleta-outra");
    var cor = painel.querySelector("[data-paleta-cor]");
    var amostra = painel.querySelector("[data-paleta-amostra]");
    var radio = outra && outra.querySelector('input[type="radio"]');
    if (!cor || !amostra || !radio) return;
    cor.tabIndex = -1; cor.setAttribute("aria-hidden", "true"); cor.style.pointerEvents = "none";
    function pintar() { amostra.style.setProperty("--paleta-outra", cor.value); }
    if (radio.checked) pintar();

    var caixa = el("div", "seletor-cor seletor-cor-dobravel");
    caixa.hidden = true; caixa.id = (cor.name || "cor") + "_painel";
    painel.parentNode.insertBefore(caixa, painel.nextSibling);
    var seletor = montarSeletor(caixa, personalizadasDe(painel));
    seletor.definir(cor.value);
    seletor.aoMudar(function (hex) { cor.value = hex; radio.checked = true; pintar(); });

    amostra.setAttribute("role", "button"); amostra.tabIndex = 0;
    amostra.setAttribute("aria-controls", caixa.id); amostra.setAttribute("aria-expanded", "false");
    function alternar(abrir) {
      caixa.hidden = !abrir; amostra.setAttribute("aria-expanded", abrir ? "true" : "false");
      if (abrir) { radio.checked = true; pintar(); }
    }
    amostra.addEventListener("click", function (e) { e.preventDefault(); alternar(caixa.hidden); });
    amostra.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); alternar(caixa.hidden); } });
    // Escolher uma bolinha fixa fecha o painel.
    painel.querySelectorAll('input[type="radio"]').forEach(function (r) {
      if (r !== radio) r.addEventListener("change", function () { if (r.checked) alternar(false); });
    });
  });
})();
