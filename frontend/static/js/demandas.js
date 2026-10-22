(function () {
  "use strict";
  var busca = document.querySelector("[data-busca-quadros]");
  if (busca) busca.addEventListener("input", filtrar);
  function filtrar() {
    var termo = busca.value.trim().toLocaleLowerCase("pt-BR");
    var n = 0;
    document.querySelectorAll("[data-quadro-nome]").forEach(function (el) {
      el.hidden = !el.dataset.quadroNome.toLocaleLowerCase("pt-BR").includes(termo);
      if (!el.hidden) n++;
    });
    document.querySelectorAll(".quadros-secao").forEach(function (el) {
      el.hidden = Boolean(termo) && !el.querySelector("[data-quadro-nome]:not([hidden])");
    });
    var vazio = document.querySelector("[data-quadros-sem-resultado]");
    if (vazio) vazio.hidden = !termo || n > 0;
    var dica = document.querySelector("[data-quadros-dica]");
    if (dica) dica.textContent = termo ? "Limpe a busca para arrastar e reorganizar todos os quadros." : "Arraste os quadros para organizar do seu jeito. A ordem fica salva só para você. No menu ⋯ também é possível mudar a posição.";
  }
  document.querySelectorAll("[data-vivo]").forEach(function (el) {
    el.addEventListener("vivo:depois", function () { if (busca) filtrar(); });
  });

  // Mouse no fundo: navegar lateralmente sem depender da barra de rolagem.
  // Cartoes e controles continuam com seus proprios gestos; no toque vale a rolagem nativa.
  var navegacao = null;
  var ignorarClique = false;
  document.addEventListener("pointerdown", function (ev) {
    ignorarClique = false;
    if (ev.pointerType !== "mouse" || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || !(ev.target instanceof Element)) return;
    if (ev.target.closest("[data-cartao],[data-mover-lista],a,button,input,select,textarea,label,form,summary,details,.lista-adicionar")) return;
    var quadro = ev.target.closest("[data-navegar-quadro]");
    if (!quadro || quadro.hasAttribute("data-segurar") || quadro.scrollWidth <= quadro.clientWidth) return;
    navegacao = { quadro: quadro, id: ev.pointerId, x: ev.clientX, y: ev.clientY, esquerda: quadro.scrollLeft, ativa: false, segurou: false };
  });
  document.addEventListener("pointermove", function (ev) {
    var n = navegacao;
    if (!n || ev.pointerId !== n.id) return;
    if (!(ev.buttons & 1)) return encerrar();
    var dx = ev.clientX - n.x;
    if (!n.ativa) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(ev.clientY - n.y)) return;
      n.ativa = true;
      n.segurou = !n.quadro.hasAttribute("data-segurar");
      n.quadro.setAttribute("data-segurar", "");
      n.quadro.classList.add("quadro-navegando");
      document.body.classList.add("navegando-quadro");
      var selecao = window.getSelection();
      if (selecao) selecao.removeAllRanges();
      try { n.quadro.setPointerCapture(n.id); } catch (e) { /* ponteiro ja encerrado */ }
    }
    ev.preventDefault();
    n.quadro.scrollLeft = n.esquerda - dx;
  });
  function encerrar() {
    var n = navegacao;
    if (!n) return;
    navegacao = null;
    if (!n.ativa) return;
    ignorarClique = true;
    window.setTimeout(function () { ignorarClique = false; }, 0);
    n.quadro.classList.remove("quadro-navegando");
    document.body.classList.remove("navegando-quadro");
    if (n.quadro.hasPointerCapture(n.id)) n.quadro.releasePointerCapture(n.id);
    if (n.segurou) {
      n.quadro.removeAttribute("data-segurar");
      document.dispatchEvent(new CustomEvent("vivo:liberar"));
    }
  }
  ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (nome) {
    document.addEventListener(nome, function (ev) { if (navegacao && ev.pointerId === navegacao.id) encerrar(); });
  });
  window.addEventListener("blur", encerrar);
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") encerrar(); });
  document.addEventListener("click", function (ev) {
    if (!ignorarClique) return;
    ignorarClique = false;
    ev.preventDefault();
    ev.stopPropagation();
  }, true);

  // A coluna inteira muda de lugar pelo cabecalho; cartoes mantem o gesto proprio.
  // No toque, so a alca inicia o arraste; o resto do quadro mantem a rolagem nativa.
  var listaPendente = null;
  var listaArrastada = null;
  var salvandoLista = false;
  function listasDo(quadro) { return Array.from(quadro.children).filter(function (el) { return el.hasAttribute("data-lista"); }); }
  function ordemDasListas(quadro) { return listasDo(quadro).map(function (el) { return el.dataset.lista; }); }
  document.addEventListener("pointerdown", function (ev) {
    if (salvandoLista || listaArrastada || ev.isPrimary === false || ev.button !== 0 || ev.ctrlKey || ev.metaKey || ev.altKey || ev.shiftKey || !(ev.target instanceof Element)) return;
    var alca = ev.target.closest("[data-alca-lista]");
    if (ev.pointerType !== "mouse" && !alca) return;
    if (!alca && ev.target.closest("a,button,input,select,textarea,label,form,summary,details")) return;
    var cabecalho = ev.target.closest("[data-mover-lista]");
    if (!cabecalho) return;
    var lista = cabecalho.closest("[data-lista]");
    var quadro = lista && lista.closest("[data-navegar-quadro]");
    if (!quadro || quadro.hasAttribute("data-segurar")) return;
    listaPendente = { lista: lista, quadro: quadro, url: cabecalho.dataset.moverLista, id: ev.pointerId, mouse: ev.pointerType === "mouse", x: ev.clientX, y: ev.clientY };
  });
  document.addEventListener("dragstart", function (ev) {
    if (ev.target instanceof Element && ev.target.closest("[data-mover-lista]")) ev.preventDefault();
  });
  document.addEventListener("pointermove", function (ev) {
    var p = listaPendente;
    if (p && p.id === ev.pointerId) {
      if ((p.mouse && !(ev.buttons & 1)) || !p.lista.isConnected) { listaPendente = null; return; }
      if (Math.hypot(ev.clientX - p.x, ev.clientY - p.y) < 6) return;
      listaPendente = null;
      var r = p.lista.getBoundingClientRect();
      var fantasma = p.lista.cloneNode(true);
      fantasma.removeAttribute("data-lista");
      fantasma.querySelectorAll("[id]").forEach(function (el) { el.removeAttribute("id"); });
      fantasma.classList.add("lista-fantasma");
      fantasma.setAttribute("aria-hidden", "true");
      fantasma.inert = true;
      fantasma.style.width = r.width + "px";
      fantasma.style.height = r.height + "px";
      document.body.appendChild(fantasma);
      listaArrastada = Object.assign(p, { fantasma: fantasma, ordem: ordemDasListas(p.quadro), proxima: p.lista.nextElementSibling,
        dx: p.x - r.left, topo: r.top, largura: r.width, atualX: ev.clientX, atualY: ev.clientY, frame: 0, tempo: 0 });
      p.quadro.setAttribute("data-segurar", "");
      p.quadro.classList.add("quadro-reordenando");
      p.lista.classList.add("lista-vaga");
      document.body.classList.add("arrastando-lista");
      var selecao = window.getSelection();
      if (selecao) selecao.removeAllRanges();
      try { p.quadro.setPointerCapture(p.id); } catch (e) { /* ponteiro encerrado */ }
      listaArrastada.frame = requestAnimationFrame(rolarLista);
    }
    var a = listaArrastada;
    if (!a || a.id !== ev.pointerId) return;
    if (a.mouse && !(ev.buttons & 1)) return soltarLista(true);
    ev.preventDefault();
    a.atualX = ev.clientX;
    a.atualY = ev.clientY;
    posicionarLista(a);
  }, { passive: false });
  function posicionarLista(a) {
    a.fantasma.style.transform = "translate3d(" + (a.atualX - a.dx) + "px," + (a.topo + Math.max(-12, Math.min(12, a.atualY - a.y))) + "px,0) rotate(1deg)";
    var r = a.quadro.getBoundingClientRect();
    if (a.atualX < r.left || a.atualX > r.right || a.atualY < r.top || a.atualY > r.bottom) return;
    var centro = a.atualX - a.dx + a.largura / 2;
    var antes = listasDo(a.quadro).find(function (el) { var b = el.getBoundingClientRect(); return el !== a.lista && centro < b.left + b.width / 2; });
    var destino = antes || a.quadro.querySelector(".lista-nova");
    if (a.lista.nextElementSibling !== destino) a.quadro.insertBefore(a.lista, destino);
  }
  function rolarLista(tempo) {
    var a = listaArrastada;
    if (!a) return;
    var r = a.quadro.getBoundingClientRect();
    var dt = a.tempo ? Math.min(32, tempo - a.tempo) : 16;
    a.tempo = tempo;
    if (a.atualY >= r.top && a.atualY <= r.bottom) {
      var velocidade = a.atualX < r.left + 60 ? -Math.min(1, (r.left + 60 - a.atualX) / 60) :
        a.atualX > r.right - 60 ? Math.min(1, (a.atualX - r.right + 60) / 60) : 0;
      if (velocidade) { a.quadro.scrollLeft += velocidade * dt; posicionarLista(a); }
    }
    a.frame = requestAnimationFrame(rolarLista);
  }
  function liberarLista(a) {
    salvandoLista = false;
    a.quadro.removeAttribute("data-segurar");
    document.dispatchEvent(new CustomEvent("vivo:liberar"));
  }
  function conferirLista(a, texto) {
    if (texto) {
      var aviso = document.createElement("div");
      aviso.className = "toast";
      aviso.setAttribute("role", "status");
      aviso.textContent = texto;
      document.body.appendChild(aviso);
      window.setTimeout(function () { aviso.remove(); }, 4200);
    }
    a.quadro.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
  }
  function soltarLista(cancelar) {
    listaPendente = null;
    var a = listaArrastada;
    if (!a) return;
    listaArrastada = null; // liberar a captura nao pode cancelar uma segunda vez.
    cancelAnimationFrame(a.frame);
    a.fantasma.remove();
    a.lista.classList.remove("lista-vaga");
    a.quadro.classList.remove("quadro-reordenando");
    document.body.classList.remove("arrastando-lista");
    if (a.quadro.hasPointerCapture(a.id)) a.quadro.releasePointerCapture(a.id);
    ignorarClique = true;
    window.setTimeout(function () { ignorarClique = false; }, 0);
    var r = a.quadro.getBoundingClientRect();
    if (cancelar || a.atualX < r.left || a.atualX > r.right || a.atualY < r.top || a.atualY > r.bottom) {
      a.quadro.insertBefore(a.lista, a.proxima);
      liberarLista(a);
      return;
    }
    if (a.ordem.join(",") === ordemDasListas(a.quadro).join(",")) { liberarLista(a); return; }
    var proxima = a.lista.nextElementSibling;
    var corpo = new URLSearchParams({ antes: proxima && proxima.dataset.lista || "", ordem: a.ordem.join(","), arquivadas: a.quadro.dataset.listasArquivadas });
    var token = document.querySelector('meta[name="csrf-token"]');
    salvandoLista = true;
    fetch(a.url, {
      method: "POST", credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": token ? token.content : "", "Content-Type": "application/x-www-form-urlencoded" },
      body: corpo.toString(), signal: AbortSignal.timeout(15000),
    }).then(function (resposta) {
      if (resposta.status === 401) { window.location.reload(); return; }
      if (!resposta.ok) {
        a.quadro.insertBefore(a.lista, a.proxima);
        conferirLista(a, resposta.status === 409 ? "As listas mudaram durante o arraste. A ordem atual foi recarregada." : "Não deu para mover a lista. Tente de novo.");
      } else conferirLista(a);
    }).catch(function () {
      a.quadro.insertBefore(a.lista, a.proxima);
      conferirLista(a, "Não foi possível confirmar o movimento. Confira sua conexão e tente de novo.");
    }).then(function () { liberarLista(a); });
  }
  document.addEventListener("pointerup", function (ev) {
    if (listaPendente && listaPendente.id === ev.pointerId) listaPendente = null;
    if (listaArrastada && listaArrastada.id === ev.pointerId) soltarLista(false);
  });
  ["pointercancel", "lostpointercapture"].forEach(function (nome) {
    document.addEventListener(nome, function (ev) {
      if (listaPendente && listaPendente.id === ev.pointerId) listaPendente = null;
      // No toque, a captura implicita da alca passa para o quadro ao iniciar.
      if (listaArrastada && listaArrastada.id === ev.pointerId && (nome !== "lostpointercapture" || ev.target === listaArrastada.quadro)) soltarLista(true);
    });
  });
  window.addEventListener("blur", function () { soltarLista(true); });
  document.addEventListener("keydown", function (ev) { if (ev.key === "Escape") soltarLista(true); });
  // Clique/Enter na alca abre o mesmo menu usado como alternativa ao arraste.
  document.addEventListener("click", function (ev) {
    var alca = ev.target instanceof Element && ev.target.closest("[data-alca-lista]");
    if (!alca) return;
    var menu = alca.closest("header").querySelector(".lista-menu");
    if (!menu) return;
    menu.open = !menu.open;
    alca.setAttribute("aria-expanded", String(menu.open));
    if (menu.open) menu.querySelector("summary").focus();
  });
  document.addEventListener("toggle", function (ev) {
    if (!(ev.target instanceof Element) || !ev.target.matches(".lista-menu")) return;
    var alca = ev.target.closest("header").querySelector("[data-alca-lista]");
    if (alca) alca.setAttribute("aria-expanded", String(ev.target.open));
  }, true);
})();
