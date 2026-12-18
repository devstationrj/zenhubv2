/* Zen Plus — arrumar os cards do Início (18/12/2026).

   Mouse: segure o cabeçalho de um card (fora dos links) e arraste para outro lugar.
   Toque: segure a alça ⠿ do card e arraste.
   Teclado: foque a alça ⠿ e use as setas (←/↑ antes, →/↓ depois).

   A ordem fica guardada na conta (POST /inicio/ordem/) e vale em qualquer aparelho.
   Sem este arquivo, os cards aparecem na ordem guardada; só não dá para arrastar.
*/
(function () {
  "use strict";
  var grade = document.querySelector("[data-ordenar-inicio]");
  if (!grade) return;
  var pendente = null, arrasto = null, ignorarClique = false;

  function cards() { return Array.prototype.filter.call(grade.children, function (el) { return el.hasAttribute("data-card-inicio"); }); }
  function ordem() { return cards().map(function (el) { return el.getAttribute("data-card-inicio"); }); }

  function avisar(texto) {
    var aviso = document.createElement("div");
    aviso.className = "toast"; aviso.setAttribute("role", "status"); aviso.textContent = texto;
    document.body.appendChild(aviso);
    window.setTimeout(function () { aviso.remove(); }, 3600);
  }
  function salvar(anterior) {
    var atual = ordem();
    if (atual.join(",") === anterior.join(",")) return;
    var meta = document.querySelector('meta[name="csrf-token"]');
    fetch(grade.getAttribute("data-ordenar-inicio"), {
      method: "POST", credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": meta ? meta.content : "", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ordem: atual.join(",") }).toString(),
    }).then(function (r) {
      if (r.status === 401) { window.location.reload(); return; }
      if (!r.ok) throw new Error(String(r.status));
    }).catch(function () {
      // Volta ao que estava: a tela não mente sobre o que ficou guardado.
      var porChave = {};
      cards().forEach(function (el) { porChave[el.getAttribute("data-card-inicio")] = el; });
      anterior.forEach(function (c) { if (porChave[c]) grade.appendChild(porChave[c]); });
      avisar("Não deu para guardar a nova ordem. Tente de novo.");
    });
  }

  /* ------------------------------------------------------------ arrastar */
  function podeComecar(ev) {
    if (!(ev.target instanceof Element) || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey) return null;
    var card = ev.target.closest("[data-card-inicio]");
    if (!card || card.parentNode !== grade || cards().length < 2) return null;
    var alca = ev.target.closest("[data-card-alca]");
    if (alca) return card;
    // Pelo cabeçalho só com mouse: no toque, o cabeçalho continua rolando a página.
    if (ev.pointerType !== "mouse" || !ev.target.closest(".zen-day-card > header") || ev.target.closest("a, button, input, select, textarea")) return null;
    return card;
  }
  grade.addEventListener("pointerdown", function (ev) {
    ignorarClique = false;
    if (arrasto) return;
    var card = podeComecar(ev);
    if (!card) return;
    pendente = { card: card, id: ev.pointerId, x: ev.clientX, y: ev.clientY, toque: ev.pointerType !== "mouse" };
    if (pendente.toque) ev.preventDefault();
  });
  grade.addEventListener("dragstart", function (ev) { if (pendente || arrasto) ev.preventDefault(); });

  document.addEventListener("pointermove", function (ev) {
    if (pendente && pendente.id === ev.pointerId) {
      if (Math.hypot(ev.clientX - pendente.x, ev.clientY - pendente.y) < 6) return;
      var p = pendente, r = p.card.getBoundingClientRect();
      pendente = null;
      var fantasma = p.card.cloneNode(true);
      fantasma.removeAttribute("data-card-inicio");
      fantasma.querySelectorAll("[id]").forEach(function (el) { el.removeAttribute("id"); });
      fantasma.classList.add("zen-card-fantasma");
      fantasma.setAttribute("aria-hidden", "true");
      fantasma.inert = true;
      fantasma.style.width = r.width + "px";
      fantasma.style.height = r.height + "px";
      document.body.appendChild(fantasma);
      arrasto = { card: p.card, id: p.id, fantasma: fantasma, anterior: ordem(), proximo: p.card.nextElementSibling,
        dx: p.x - r.left, dy: p.y - r.top, largura: r.width, altura: r.height, x: ev.clientX, y: ev.clientY };
      p.card.classList.add("zen-card-vaga");
      document.body.classList.add("ordenando-inicio");
      var selecao = window.getSelection && window.getSelection();
      if (selecao) selecao.removeAllRanges();
      try { grade.setPointerCapture(p.id); } catch (e) { /* o ponteiro já saiu */ }
      arrasto.quadro = requestAnimationFrame(rolar);
    }
    var a = arrasto;
    if (!a || a.id !== ev.pointerId) return;
    ev.preventDefault();
    a.x = ev.clientX; a.y = ev.clientY;
    posicionar(a);
  }, { passive: false });

  function posicionar(a) {
    a.fantasma.style.transform = "translate3d(" + (a.x - a.dx) + "px," + (a.y - a.dy) + "px,0) rotate(1deg)";
    a.fantasma.hidden = true;
    var alvo = document.elementFromPoint(a.x, a.y);
    a.fantasma.hidden = false;
    var card = alvo && alvo.closest("[data-card-inicio]");
    if (!card || card === a.card || card.parentNode !== grade) return;
    var r = card.getBoundingClientRect();
    var mesmaLinha = Math.abs(a.y - (r.top + r.height / 2)) < r.height / 2;
    var depois = mesmaLinha ? a.x > r.left + r.width / 2 : a.y > r.top + r.height / 2;
    grade.insertBefore(a.card, depois ? card.nextElementSibling : card);
  }
  function rolar(tempo) {
    var a = arrasto;
    if (!a) return;
    var dt = a.tempo ? Math.min(32, tempo - a.tempo) : 16;
    a.tempo = tempo;
    var v = a.y < 70 ? -Math.min(1, (70 - a.y) / 70) : a.y > innerHeight - 70 ? Math.min(1, (a.y - innerHeight + 70) / 70) : 0;
    if (v) { window.scrollBy(0, v * dt * 0.9); posicionar(a); }
    a.quadro = requestAnimationFrame(rolar);
  }
  function soltar(cancelar) {
    pendente = null;
    var a = arrasto;
    if (!a) return;
    arrasto = null;
    cancelAnimationFrame(a.quadro);
    a.fantasma.remove();
    a.card.classList.remove("zen-card-vaga");
    document.body.classList.remove("ordenando-inicio");
    try { if (grade.hasPointerCapture(a.id)) grade.releasePointerCapture(a.id); } catch (e) { /* nada a soltar */ }
    ignorarClique = true;
    window.setTimeout(function () { ignorarClique = false; }, 0);
    if (cancelar) { grade.insertBefore(a.card, a.proximo); return; }
    salvar(a.anterior);
  }
  document.addEventListener("pointerup", function (ev) {
    if (pendente && pendente.id === ev.pointerId) pendente = null;
    if (arrasto && arrasto.id === ev.pointerId) soltar(false);
  });
  document.addEventListener("pointercancel", function (ev) {
    if (pendente && pendente.id === ev.pointerId) pendente = null;
    if (arrasto && arrasto.id === ev.pointerId) soltar(true);
  });
  window.addEventListener("blur", function () { soltar(true); });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape" && arrasto) soltar(true); });
  // Soltar o card não pode "clicar" no link que ficou embaixo do ponteiro.
  document.addEventListener("click", function (ev) {
    if (ignorarClique) { ev.preventDefault(); ev.stopImmediatePropagation(); ignorarClique = false; }
  }, true);

  /* ------------------------------------------------------------- teclado */
  grade.addEventListener("keydown", function (ev) {
    var alca = ev.target instanceof Element && ev.target.closest("[data-card-alca]");
    if (!alca) return;
    var antes = ev.key === "ArrowUp" || ev.key === "ArrowLeft";
    var depois = ev.key === "ArrowDown" || ev.key === "ArrowRight";
    if (!antes && !depois) return;
    ev.preventDefault();
    var card = alca.closest("[data-card-inicio]"), lista = cards(), i = lista.indexOf(card);
    var anterior = ordem();
    if (antes && i > 0) grade.insertBefore(card, lista[i - 1]);
    else if (depois && i < lista.length - 1) grade.insertBefore(card, lista[i + 1].nextElementSibling);
    else return;
    alca.focus();
    var titulo = card.querySelector("h2");
    var vivo = document.getElementById("zen-home-ordem-vivo");
    if (vivo) vivo.textContent = (titulo ? titulo.textContent : "Card") + ": posição " + (cards().indexOf(card) + 1) + " de " + lista.length + ".";
    salvar(anterior);
  });
  grade.addEventListener("click", function (ev) {
    if (ev.target instanceof Element && ev.target.closest("[data-card-alca]")) ev.preventDefault();
  });
})();
