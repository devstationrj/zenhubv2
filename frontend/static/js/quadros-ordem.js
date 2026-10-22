(function () {
  "use strict";
  var pendente = null, arrasto = null, salvando = false, ignorarClique = false;
  function itens(grade) { return Array.from(grade.children).filter(function (el) { return el.hasAttribute("data-quadro-id"); }); }
  function ordem(grade) { return itens(grade).map(function (el) { return el.dataset.quadroId; }); }
  function liberar(a) { salvando = false; a.bloco.removeAttribute("data-segurar"); document.dispatchEvent(new CustomEvent("vivo:liberar")); }
  function conferir(a, mensagem) {
    a.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
    if (!mensagem) return;
    var aviso = document.createElement("div"); aviso.className = "toast"; aviso.setAttribute("role", "status"); aviso.textContent = mensagem;
    document.body.appendChild(aviso); window.setTimeout(function () { aviso.remove(); }, 4200);
  }
  document.addEventListener("pointerdown", function (ev) {
    ignorarClique = false;
    if (salvando || arrasto || ev.button !== 0 || ev.pointerType !== "mouse" || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || !(ev.target instanceof Element)) return;
    var busca = document.querySelector("[data-busca-quadros]"); if (busca && busca.value.trim()) return;
    if (ev.target.closest("button,input,textarea,select,form,details")) return;
    var item = ev.target.closest("[data-quadro-id]"), grade = item && item.closest("[data-ordenar-quadros]");
    if (!grade || itens(grade).length < 2 || itens(grade).some(function (el) { return el.hidden; })) return;
    var bloco = grade.closest("[data-vivo]");
    if (!bloco || bloco.hasAttribute("data-segurar")) return;
    pendente = { item: item, grade: grade, bloco: bloco, id: ev.pointerId, x: ev.clientX, y: ev.clientY };
  });
  document.addEventListener("dragstart", function (ev) { if (ev.target instanceof Element && ev.target.closest("[data-quadro-id]")) ev.preventDefault(); });
  document.addEventListener("pointermove", function (ev) {
    if (pendente && pendente.id === ev.pointerId) {
      if (!(ev.buttons & 1) || !pendente.item.isConnected) { pendente = null; return; }
      if (Math.hypot(ev.clientX - pendente.x, ev.clientY - pendente.y) < 6) return;
      var p = pendente, r = p.item.getBoundingClientRect(); pendente = null;
      var fantasma = p.item.cloneNode(true);
      fantasma.removeAttribute("data-quadro-id"); fantasma.removeAttribute("data-quadro-nome");
      fantasma.querySelectorAll("[id]").forEach(function (el) { el.removeAttribute("id"); });
      fantasma.classList.add("quadro-ordem-fantasma"); fantasma.inert = true; fantasma.setAttribute("aria-hidden", "true");
      fantasma.style.width = r.width + "px"; fantasma.style.height = r.height + "px";
      document.body.appendChild(fantasma);
      arrasto = Object.assign(p, { fantasma: fantasma, ordem: ordem(p.grade), proxima: p.item.nextElementSibling, dx: p.x - r.left, dy: p.y - r.top, largura: r.width, altura: r.height, atualX: ev.clientX, atualY: ev.clientY, frame: 0, tempo: 0 });
      p.bloco.setAttribute("data-segurar", ""); p.item.classList.add("quadro-ordem-vaga"); document.body.classList.add("ordenando-quadros");
      var selecao = window.getSelection(); if (selecao) selecao.removeAllRanges();
      try { p.grade.setPointerCapture(p.id); } catch (e) { /* ponteiro encerrado */ }
      arrasto.frame = requestAnimationFrame(rolar);
    }
    var a = arrasto; if (!a || a.id !== ev.pointerId) return;
    if (!(ev.buttons & 1)) return soltar(true);
    ev.preventDefault(); a.atualX = ev.clientX; a.atualY = ev.clientY; posicionar(a);
  }, { passive: false });
  function posicionar(a) {
    a.fantasma.style.transform = "translate3d(" + (a.atualX - a.dx) + "px," + (a.atualY - a.dy) + "px,0) rotate(1deg)";
    var alvo = document.elementFromPoint(a.atualX, a.atualY);
    var item = alvo && alvo.closest("[data-quadro-id]");
    if (!item || item === a.item || item.parentNode !== a.grade) return;
    var r = item.getBoundingClientRect(), centroY = a.atualY - a.dy + a.altura / 2, centroX = a.atualX - a.dx + a.largura / 2;
    var depois = Math.abs(centroY - (r.top + r.height / 2)) < r.height / 2 ? centroX > r.left + r.width / 2 : centroY > r.top + r.height / 2;
    a.grade.insertBefore(a.item, depois ? item.nextElementSibling : item);
  }
  function rolar(tempo) {
    var a = arrasto; if (!a) return;
    var dt = a.tempo ? Math.min(32, tempo - a.tempo) : 16; a.tempo = tempo;
    var v = a.atualY < 70 ? -Math.min(1, (70 - a.atualY) / 70) : a.atualY > innerHeight - 70 ? Math.min(1, (a.atualY - innerHeight + 70) / 70) : 0;
    if (v) { window.scrollBy(0, v * dt); posicionar(a); }
    a.frame = requestAnimationFrame(rolar);
  }
  function soltar(cancelar) {
    pendente = null;
    var a = arrasto; if (!a) return; arrasto = null;
    cancelAnimationFrame(a.frame); a.fantasma.remove(); a.item.classList.remove("quadro-ordem-vaga"); document.body.classList.remove("ordenando-quadros");
    if (a.grade.hasPointerCapture(a.id)) a.grade.releasePointerCapture(a.id);
    ignorarClique = true; window.setTimeout(function () { ignorarClique = false; }, 0);
    var r = a.grade.getBoundingClientRect();
    if (cancelar || a.atualX < r.left || a.atualX > r.right || a.atualY < r.top || a.atualY > r.bottom) {
      a.grade.insertBefore(a.item, a.proxima); liberar(a); return;
    }
    if (a.ordem.join(",") === ordem(a.grade).join(",")) { liberar(a); return; }
    var proxima = a.item.nextElementSibling;
    var corpo = new URLSearchParams({ quadro: a.item.dataset.quadroId, grupo: a.grade.dataset.ordenarQuadros, antes: proxima ? proxima.dataset.quadroId : "", ordem: a.ordem.join(",") });
    var token = document.querySelector('meta[name="csrf-token"]'); salvando = true;
    fetch(a.grade.dataset.ordenarUrl, { method: "POST", credentials: "same-origin", signal: AbortSignal.timeout(15000),
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": token ? token.content : "", "Content-Type": "application/x-www-form-urlencoded" }, body: corpo.toString(),
    }).then(function (res) {
      if (res.status === 401) { window.location.reload(); return; }
      if (!res.ok) { a.grade.insertBefore(a.item, a.proxima); conferir(a, res.status === 409 ? "Os quadros mudaram. A ordem atual foi recarregada." : "Não deu para salvar a ordem. Tente de novo."); }
      else conferir(a);
    }).catch(function () { a.grade.insertBefore(a.item, a.proxima); conferir(a, "Não foi possível confirmar a ordem. Confira sua conexão."); }).then(function () { liberar(a); });
  }
  document.addEventListener("pointerup", function (ev) { if (pendente && ev.pointerId === pendente.id) pendente = null; if (arrasto && ev.pointerId === arrasto.id) soltar(false); });
  ["pointercancel", "lostpointercapture"].forEach(function (nome) { document.addEventListener(nome, function (ev) { if (pendente && pendente.id === ev.pointerId) pendente = null; if (arrasto && arrasto.id === ev.pointerId) soltar(true); }); });
  window.addEventListener("blur", function () { soltar(true); }); document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") soltar(true); });
  document.addEventListener("click", function (ev) { if (ignorarClique) { ev.preventDefault(); ev.stopImmediatePropagation(); ignorarClique = false; } }, true);
})();
