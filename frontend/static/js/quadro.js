/* Central de Marketing — arrastar cartões, no jeito do Trello.

   Vale para a agenda (arrastar muda o dia) e para os quadros das Demandas
   (arrastar muda a lista e a ordem). O HTML diz tudo:
     - [data-quadro="<campo>"]  o quadro; <campo> é o nome que o servidor
                                espera ("data" na agenda, "lista" nos quadros);
     - [data-ordem]             no quadro: a ordem dentro da coluna também vale
                                (soltar mais acima na mesma lista grava), e o
                                servidor recebe "antes" = o cartão logo abaixo;
     - [data-soltar-em="<valor>"] cada coluna, e o valor que ela representa;
     - [data-arrastar]          o cartão; data-mover é para onde avisar e
                                data-de é onde ele estava quando a tela o viu.

   O cartão pego fica "pendurado" no ponto em que foi agarrado: inclina um
   pouco e balança com o movimento (uma mola simples), e os outros cartões
   deslizam para abrir espaço. Quando alguém muda o quadro (tempo-real.js
   troca o HTML), os cartões que mudaram de lugar também deslizam até lá.

   No celular, segure o cartão um instante para pegá-lo; arrastar direto
   continua rolando a tela. Com "reduzir movimento" ligado no sistema, nada
   balança nem desliza. Sem este arquivo, o cartão abre o detalhe no clique
   e muda de dia/etapa pelo formulário, como antes.
*/
(function () {
  "use strict";

  var reduzir = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var LIMIAR = 6;            // px de movimento antes de o clique virar arrasto (mouse)
  var SEGURAR_TOQUE = 280;   // ms parado para pegar o cartão no toque
  var INCLINACAO = 3;        // graus, parado — como o Trello
  var BORDA = 70;            // px perto da borda que faz a tela rolar sozinha
  var visual = window.getComputedStyle(document.documentElement);
  var SUAVE = visual.getPropertyValue("--cartao-curva").trim() || "cubic-bezier(.2,.8,.2,1)";
  var TEMPO_MOVER = tempo("--cartao-deslocamento", 160);
  var TEMPO_ENTRAR = tempo("--cartao-entrada", 120);
  var TEMPO_POUSAR = tempo("--cartao-pouso", 140);
  var animacoes = new WeakMap();

  function tempo(nome, padrao) {
    var valor = visual.getPropertyValue(nome).trim();
    var n = parseFloat(valor);
    return Number.isFinite(n) ? Math.max(0, n * (valor.endsWith("ms") ? 1 : 1000)) : padrao;
  }

  function pararAnimacao(el) {
    var animacao = animacoes.get(el);
    if (animacao) animacao.cancel();
    animacoes.delete(el);
  }

  function animar(el, quadros, duracao) {
    if (!duracao) return;
    var animacao = el.animate(quadros, { duration: duracao, easing: SUAVE });
    animacoes.set(el, animacao);
    animacao.onfinish = function () {
      if (animacoes.get(el) === animacao) animacoes.delete(el);
    };
  }

  var arrasto = null;        // o arrasto em andamento
  var engatilhado = null;    // botão apertado, ainda sem virar arrasto
  var engolirClique = false;

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  /* ------------------------------------------------ deslizar (FLIP) */

  function retratos(raiz) {
    var mapa = {};
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-cartao]"), function (el) {
      mapa[el.getAttribute("data-cartao")] = el.getBoundingClientRect();
    });
    return mapa;
  }

  // Cada cartão sai de onde estava (antes) e desliza até onde está agora.
  function deslizar(raiz, antes, pular, novosAparecem) {
    if (reduzir || !Element.prototype.animate) return;
    var cartoes = Array.prototype.filter.call(raiz.querySelectorAll("[data-cartao]"), function (el) { return el !== pular; });
    // Uma animacao por cartao. Mede todos os destinos antes de animar para
    // nao alternar leitura de layout com escrita a cada cartao da lista.
    cartoes.forEach(pararAnimacao);
    var movimentos = cartoes.map(function (el) {
      var r0 = antes[el.getAttribute("data-cartao")];
      if (!r0) {
        return novosAparecem ? { el: el, quadros: [{ opacity: 0, transform: "scale(.98)" }, { opacity: 1, transform: "none" }], duracao: TEMPO_ENTRAR } : null;
      }
      var r1 = el.getBoundingClientRect();
      var dx = r0.left - r1.left;
      var dy = r0.top - r1.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
      return { el: el, quadros: [{ transform: "translate(" + dx + "px," + dy + "px)" }, { transform: "none" }], duracao: TEMPO_MOVER };
    });
    movimentos.forEach(function (movimento) {
      if (movimento) animar(movimento.el, movimento.quadros, movimento.duracao);
    });
  }

  // Mudança que veio do servidor (de outra pessoa, ou a confirmação da nossa).
  Array.prototype.forEach.call(document.querySelectorAll("[data-quadro]"), function (quadro) {
    var antes = null;
    quadro.addEventListener("vivo:antes", function () { antes = retratos(quadro); });
    quadro.addEventListener("vivo:depois", function () {
      if (antes) deslizar(quadro, antes, null, true);
      antes = null;
    });
  });

  /* ------------------------------------------------ pegar */

  function podePegar(evento) {
    if (arrasto || evento.button !== 0 || !(evento.target instanceof Element)) return null;
    if (evento.target.closest("button, input, select, textarea, label, form")) return null;
    var cartao = evento.target.closest("[data-arrastar]");
    if (!cartao || !cartao.closest("[data-quadro]") || !cartao.closest("[data-soltar-em]")) return null;
    if (cartao.closest("[data-quadro]").hasAttribute("data-segurar")) return null;
    return cartao;
  }

  document.addEventListener("pointerdown", function (evento) {
    var cartao = podePegar(evento);
    if (!cartao) return;
    engatilhado = { cartao: cartao, x: evento.clientX, y: evento.clientY, id: evento.pointerId, toque: evento.pointerType !== "mouse", timer: null };
    if (engatilhado.toque) {
      engatilhado.timer = window.setTimeout(function () {
        if (!engatilhado) return;
        var e = engatilhado;
        engatilhado = null;
        if (navigator.vibrate) navigator.vibrate(12);
        comecar(e.cartao, e.x, e.y, e.id);
      }, SEGURAR_TOQUE);
    }
  });

  // O link e a imagem dentro do cartão têm o "arrastar" nativo do navegador,
  // que brigaria com este.
  document.addEventListener("dragstart", function (evento) {
    if (evento.target instanceof Element && evento.target.closest("[data-arrastar]")) evento.preventDefault();
  });
  // Segurar o dedo num link abre o menu do celular; aqui, segurar é pegar.
  document.addEventListener("contextmenu", function (evento) {
    if (arrasto || (engatilhado && engatilhado.toque)) evento.preventDefault();
  });

  function comecar(cartao, x, y, pointerId) {
    var quadro = cartao.closest("[data-quadro]");
    if (!quadro || !cartao.isConnected) return;
    var r = cartao.getBoundingClientRect();
    pararAnimacao(cartao);

    var fantasma = cartao.cloneNode(true);
    fantasma.classList.add("cartao-fantasma");
    fantasma.removeAttribute("data-cartao");
    fantasma.setAttribute("aria-hidden", "true");
    fantasma.style.width = r.width + "px";
    fantasma.style.height = r.height + "px";
    var ox = x - r.left;
    var oy = y - r.top;
    // Pendurado no ponto em que foi agarrado: é em volta dele que o cartão gira.
    fantasma.style.transformOrigin = ox + "px " + oy + "px";
    document.body.appendChild(fantasma);

    cartao.style.height = r.height + "px";
    cartao.classList.add("cartao-vaga");
    quadro.setAttribute("data-segurar", "");
    document.body.classList.add("arrastando-cartao");

    arrasto = {
      cartao: cartao, quadro: quadro, fantasma: fantasma, pointerId: pointerId,
      origem: cartao.parentNode, depoisDaOrigem: cartao.nextSibling,
      ox: ox, oy: oy, x: x, y: y, ultimoX: x,
      angulo: 0, giro: 0, vx: 0, escala: 1, inicio: performance.now(),
      coluna: null, quadroFrame: 0,
    };
    var selecao = window.getSelection();
    if (selecao) selecao.removeAllRanges();
    try { quadro.setPointerCapture(pointerId); } catch (e) { /* ponteiro ja encerrado */ }
    marcarColuna(cartao.closest("[data-soltar-em]"));
    arrasto.quadroFrame = window.requestAnimationFrame(passo);
  }

  /* ------------------------------------------------ carregar */

  document.addEventListener("pointermove", function (evento) {
    if (evento.pointerType === "mouse" && !(evento.buttons & 1)) {
      if (engatilhado && evento.pointerId === engatilhado.id) limparGatilho();
      if (arrasto && evento.pointerId === arrasto.pointerId) soltar(true);
      return;
    }
    if (engatilhado && evento.pointerId === engatilhado.id) {
      var dx = evento.clientX - engatilhado.x;
      var dy = evento.clientY - engatilhado.y;
      if (Math.hypot(dx, dy) > (engatilhado.toque ? 8 : LIMIAR)) {
        var e = engatilhado;
        window.clearTimeout(e.timer);
        engatilhado = null;
        // No toque, mexer antes da hora é rolar a tela, não pegar o cartão.
        if (!e.toque) comecar(e.cartao, e.x, e.y, e.id);
      }
    }
    if (!arrasto || evento.pointerId !== arrasto.pointerId) return;
    if (arrasto.soltando) return;
    evento.preventDefault();
    arrasto.x = evento.clientX;
    arrasto.y = evento.clientY;
    procurarLugar();
  });

  // Com o cartão na mão, o dedo não rola a tela.
  document.addEventListener("touchmove", function (evento) {
    if (arrasto) evento.preventDefault();
  }, { passive: false });

  // Um quadro de animação: posição, mola da inclinação e rolagem nas bordas.
  function passo(agora) {
    if (!arrasto || arrasto.soltando) return;
    var a = arrasto;

    // Velocidade horizontal suavizada: é ela que faz o cartão balançar.
    a.vx = a.vx * 0.7 + (a.x - a.ultimoX) * 0.3;
    a.ultimoX = a.x;
    var alvo = reduzir ? 0 : INCLINACAO + Math.max(-14, Math.min(14, a.vx * 0.9));
    if (reduzir) a.angulo = 0;
    else {
      a.giro = (a.giro + (alvo - a.angulo) * 0.16) * 0.78;
      a.angulo += a.giro;
    }
    a.escala = reduzir ? 1 : 1 + 0.04 * Math.min(1, (agora - a.inicio) / 140);
    a.fantasma.style.transform = transformacao(a.x - a.ox, a.y - a.oy, a.angulo, a.escala);

    rolarNaBorda();
    a.quadroFrame = window.requestAnimationFrame(passo);
  }

  function transformacao(x, y, angulo, escala) {
    return "translate3d(" + x + "px," + y + "px,0) rotate(" + angulo.toFixed(2) + "deg) scale(" + escala.toFixed(3) + ")";
  }

  function rolarNaBorda() {
    var a = arrasto;
    var q = a.quadro;
    var r = q.getBoundingClientRect();
    var rolou = false;
    if (q.scrollWidth > q.clientWidth) {
      if (a.x < r.left + BORDA) { q.scrollLeft -= velocidade(r.left + BORDA - a.x); rolou = true; }
      else if (a.x > r.right - BORDA) { q.scrollLeft += velocidade(a.x - (r.right - BORDA)); rolou = true; }
    }
    var pilha = colunaEmbaixo();
    if (pilha && pilha.scrollHeight > pilha.clientHeight) {
      var caixa = pilha.getBoundingClientRect();
      if (a.y < caixa.top + BORDA) { pilha.scrollTop -= velocidade(caixa.top + BORDA - a.y); rolou = true; }
      else if (a.y > caixa.bottom - BORDA) { pilha.scrollTop += velocidade(a.y - (caixa.bottom - BORDA)); rolou = true; }
    }
    if (a.y < BORDA) { window.scrollBy(0, -velocidade(BORDA - a.y)); rolou = true; }
    else if (a.y > window.innerHeight - BORDA) { window.scrollBy(0, velocidade(a.y - (window.innerHeight - BORDA))); rolou = true; }
    if (rolou) procurarLugar();
  }

  function velocidade(dentro) {
    return Math.ceil(Math.min(BORDA, dentro) / BORDA * 18);
  }

  /** A coluna embaixo do ponteiro — ou a da mesma faixa horizontal, se ele estiver no cabeçalho ou abaixo. */
  function colunaEmbaixo() {
    var a = arrasto;
    var el = document.elementFromPoint(a.x, a.y);
    var pilha = el && el.closest("[data-soltar-em]");
    if (pilha && a.quadro.contains(pilha)) return pilha;
    var achada = null;
    Array.prototype.forEach.call(a.quadro.querySelectorAll("[data-soltar-em]"), function (p) {
      var caixa = (p.closest(".day, .col") || p).getBoundingClientRect();
      if (a.x >= caixa.left && a.x <= caixa.right) achada = p;
    });
    return achada;
  }

  function procurarLugar() {
    var a = arrasto;
    var pilha = colunaEmbaixo();
    if (!pilha) return;

    var cartoes = Array.prototype.filter.call(pilha.children, function (el) {
      return el.hasAttribute("data-cartao") && el !== a.cartao;
    });
    var antesDe = null;
    for (var i = 0; i < cartoes.length; i++) {
      var r = cartoes[i].getBoundingClientRect();
      if (a.y < r.top + r.height / 2) { antesDe = cartoes[i]; break; }
    }
    // No fim da coluna, mas antes do "+ adicionar" (que o React embrulha em .acao-raiz).
    if (!antesDe) antesDe = cartoes.length ? cartoes[cartoes.length - 1].nextSibling : pilha.firstChild;
    while (antesDe && antesDe !== a.cartao && antesDe.nodeType === 1 && !antesDe.hasAttribute("data-cartao") &&
      !antesDe.classList.contains("add") && !antesDe.classList.contains("acao-raiz")) {
      antesDe = antesDe.nextSibling;
    }
    if (a.cartao.parentNode === pilha && (a.cartao.nextSibling === antesDe || antesDe === a.cartao)) return;

    var origem = a.cartao.parentNode;
    var antes = retratos(a.quadro);
    pilha.insertBefore(a.cartao, antesDe);
    marcarColuna(pilha);
    deslizar(origem === pilha ? pilha : a.quadro, antes, a.cartao, false);
  }

  function marcarColuna(pilha) {
    var a = arrasto;
    if (a.coluna === pilha) return;
    if (a.coluna) (a.coluna.closest(".day, .col") || a.coluna).classList.remove("recebendo");
    a.coluna = pilha;
    if (pilha) (pilha.closest(".day, .col") || pilha).classList.add("recebendo");
  }

  /* ------------------------------------------------ soltar */

  document.addEventListener("pointerup", function (evento) {
    if (engatilhado && evento.pointerId === engatilhado.id) {
      window.clearTimeout(engatilhado.timer);
      engatilhado = null;
    }
    if (arrasto && evento.pointerId === arrasto.pointerId) soltar(false);
  });
  document.addEventListener("pointercancel", function (evento) {
    if (engatilhado && evento.pointerId === engatilhado.id) {
      window.clearTimeout(engatilhado.timer);
      engatilhado = null;
    }
    if (arrasto && evento.pointerId === arrasto.pointerId) soltar(true);
  });
  document.addEventListener("lostpointercapture", function (evento) {
    if (arrasto && evento.pointerId === arrasto.pointerId && !arrasto.soltando) soltar(true);
  });
  function limparGatilho() {
    if (!engatilhado) return;
    window.clearTimeout(engatilhado.timer);
    engatilhado = null;
  }
  window.addEventListener("blur", function () {
    limparGatilho();
    if (arrasto) soltar(true);
  });
  document.addEventListener("keydown", function (evento) {
    if (evento.key !== "Escape") return;
    limparGatilho();
    if (arrasto) soltar(true);
  });

  // Soltar não é clicar: o clique que vem junto não abre o cartão.
  document.addEventListener("click", function (evento) {
    if (!engolirClique) return;
    engolirClique = false;
    evento.preventDefault();
    evento.stopPropagation();
  }, true);

  function soltar(desistiu) {
    var a = arrasto;
    if (!a || a.soltando) return;
    a.soltando = true;
    if (a.quadro.hasPointerCapture(a.pointerId)) a.quadro.releasePointerCapture(a.pointerId);
    window.cancelAnimationFrame(a.quadroFrame);
    engolirClique = true;
    window.setTimeout(function () { engolirClique = false; }, 0);

    var pilha = a.cartao.closest("[data-soltar-em]");
    var destino = pilha ? pilha.getAttribute("data-soltar-em") : null;
    var de = a.cartao.getAttribute("data-de");
    var ordena = a.quadro.hasAttribute("data-ordem");
    var mexeu = a.cartao.parentNode !== a.origem || a.cartao.nextSibling !== a.depoisDaOrigem;
    var mudou = !desistiu && destino && (destino !== de || (ordena && mexeu));

    // Desistiu ou soltou na mesma coluna: o cartão volta para onde estava (na
    // agenda, a ordem dentro do dia é a do horário, não a do arrasto).
    if (!mudou && (a.cartao.parentNode !== a.origem || a.cartao.nextSibling !== a.depoisDaOrigem)) {
      var antes = retratos(a.quadro);
      a.origem.insertBefore(a.cartao, a.depoisDaOrigem && a.depoisDaOrigem.parentNode === a.origem ? a.depoisDaOrigem : null);
      deslizar(a.quadro, antes, a.cartao, false);
    }

    pousar(a, function () {
      a.cartao.classList.remove("cartao-vaga");
      a.cartao.style.height = "";
      marcarColuna(null);
      a.quadro.removeAttribute("data-segurar");
      document.body.classList.remove("arrastando-cartao");
      arrasto = null;
      if (mudou) avisarServidor(a, destino, de);
      else document.dispatchEvent(new CustomEvent("vivo:liberar"));
    });
  }

  // O fantasma desce até a vaga, endireitando — e some no lugar do cartão.
  function pousar(a, depois) {
    var r = a.cartao.getBoundingClientRect();
    var atual = a.fantasma.style.transform;
    if (reduzir || !TEMPO_POUSAR || !a.fantasma.animate) {
      a.fantasma.remove();
      depois();
      return;
    }
    var anim = a.fantasma.animate(
      [{ transform: atual }, { transform: transformacao(r.left, r.top, 0, 1) }],
      { duration: TEMPO_POUSAR, easing: SUAVE, fill: "forwards" },
    );
    anim.onfinish = function () {
      a.fantasma.remove();
      depois();
    };
  }

  function avisarServidor(a, destino, de) {
    var campo = a.quadro.getAttribute("data-quadro");
    var corpo = new URLSearchParams();
    corpo.set(campo, destino);
    corpo.set("de", de);
    if (a.quadro.hasAttribute("data-ordem")) {
      // O cartão de baixo diz o lugar; sem ninguém embaixo, vai para o fim da lista.
      var abaixo = a.cartao.nextElementSibling;
      while (abaixo && !abaixo.hasAttribute("data-cartao")) abaixo = abaixo.nextElementSibling;
      corpo.set("antes", abaixo ? abaixo.getAttribute("data-cartao") : "");
    }
    a.cartao.setAttribute("data-de", destino);

    fetch(a.cartao.getAttribute("data-mover"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf(), "Content-Type": "application/x-www-form-urlencoded" },
      body: corpo.toString(),
    })
      .then(function (resposta) {
        if (resposta.status === 401) { window.location.reload(); return; }
        if (resposta.status === 409) aviso("Outra pessoa mudou este cartão antes. Ele voltou para onde está agora.");
        else if (!resposta.ok) aviso("Não deu para mover o cartão. Tente de novo.");
      })
      .catch(function () {
        aviso("Sem conexão: o cartão não foi movido.");
      })
      .then(function () {
        // Confere o quadro: confirma a posição (na ordem certa) ou desfaz, deslizando.
        a.quadro.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
        document.dispatchEvent(new CustomEvent("vivo:liberar"));
      });
  }

  function aviso(texto) {
    var t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = texto;
    document.body.appendChild(t);
    window.setTimeout(function () { t.remove(); }, 4200);
  }
})();
