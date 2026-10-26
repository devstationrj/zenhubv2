// As gavetas do topo (22/10/2026): o balão do chat e o sino. Cada botão abre um
// painel com um bloco vivo (tempo-real.js); ao abrir, o bloco é pedido na hora
// (vivo:conferir). O número no botão sai de data-contador-valor, que o bloco
// traz — então o tempo real atualiza o contador mesmo com a gaveta fechada.
// "Marcar todas como lidas" vai por fetch, sem sair da tela.
(function () {
  "use strict";

  var gavetas = Array.prototype.slice.call(document.querySelectorAll("[data-gaveta]"));
  if (!gavetas.length) return;

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  function fechar(g) {
    g.painel.hidden = true;
    g.botao.setAttribute("aria-expanded", "false");
    g.raiz.classList.remove("aberta");
  }
  function abrir(g) {
    gavetas.forEach(function (o) { if (o !== g) fechar(o); });
    g.painel.hidden = false;
    g.botao.setAttribute("aria-expanded", "true");
    g.raiz.classList.add("aberta");
    g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
  }

  function atualizarContador(g) {
    var topo = g.bloco.querySelector("[data-contador-valor]");
    if (!topo) return;
    var n = Number(topo.getAttribute("data-contador-valor")) || 0;
    var antes = g.ultimo === undefined ? n : g.ultimo;
    if (g.raiz.getAttribute("data-gaveta") === "sino") {
      var agenda = Number(topo.getAttribute("data-agenda-nao-lidas")) || 0;
      var chat = Number(topo.getAttribute("data-chat-nao-lidas")) || 0;
      var novaAgenda = g.agenda !== undefined && agenda > g.agenda;
      var novoChat = g.chat !== undefined && chat > g.chat;
      if (novaAgenda || novoChat) {
        var agora = Date.now();
        if (agora - ultimoSom > 1500) { tocar(novaAgenda ? "notificacao" : "mensagem"); ultimoSom = agora; }
        avisoDoNavegador(novaAgenda ? "A agenda compartilhada foi atualizada." : chat + (chat === 1 ? " mensagem não lida no chat." : " mensagens não lidas no chat."));
      }
      g.agenda = agenda;
      g.chat = chat;
    }
    g.ultimo = n;
    g.contador.textContent = n > 99 ? "99+" : String(n);
    g.contador.hidden = n === 0;
    g.botao.classList.toggle("com-novas", n > 0);
    // Chegou coisa nova: o numero pulsa e o botao balanca (o sino "toca").
    if (n > antes) {
      ["pulsando", "balancando"].forEach(function (c, i) {
        var el = i ? g.botao : g.contador;
        el.classList.remove(c);
        void el.offsetWidth;
        el.classList.add(c);
      });
    }
  }

  gavetas = gavetas.map(function (raiz) {
    var g = {
      raiz: raiz,
      botao: raiz.querySelector("[data-gaveta-abrir]"),
      painel: raiz.querySelector(".topo-painel"),
      bloco: raiz.querySelector("[data-gaveta-bloco]"),
      contador: raiz.querySelector("[data-contador]"),
    };
    g.botao.addEventListener("click", function () {
      if (g.painel.hidden) abrir(g);
      else fechar(g);
    });
    g.bloco.addEventListener("vivo:depois", function () { atualizarContador(g); });
    // Ler todas sem sair da tela.
    g.bloco.addEventListener("submit", function (evento) {
      var form = evento.target;
      if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-ler-todas")) return;
      evento.preventDefault();
      fetch(form.getAttribute("action"), {
        method: "POST", credentials: "same-origin",
        headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf() },
      }).then(function () { g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true })); });
    });
    return g;
  });

  // Ao carregar, os blocos pedem o conteudo uma vez para o contador ficar certo
  // (o tempo real so avisa de mudancas a partir de agora).
  window.setTimeout(function () {
    gavetas.forEach(function (g) { g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true })); });
  }, 300);

  /* ------------------------------------------- som e aviso do navegador */
  // Toca um "plim" curto (Web Audio, sem arquivo) quando chega uma notificacao ou
  // uma mensagem de outra pessoa; com a aba escondida, mostra o aviso do navegador
  // (se a pessoa permitiu). As duas escolhas ficam no navegador de cada um.
  var CHAVE_SOM = "central-zen:som";
  var CHAVE_AVISOS = "central-zen:avisos";
  function guardado(chave, padrao) {
    try { var v = localStorage.getItem(chave); return v === null ? padrao : v === "1"; } catch (e) { return padrao; }
  }
  function guardar(chave, valor) {
    try { localStorage.setItem(chave, valor ? "1" : "0"); } catch (e) { /* sem storage */ }
  }
  var somLigado = guardado(CHAVE_SOM, true);
  var avisosLigados = guardado(CHAVE_AVISOS, false) && window.Notification && Notification.permission === "granted";
  var contextoAudio = null;

  // Tres sons curtos, sintetizados (sem arquivo): "mensagem" (duas notas subindo),
  // "notificacao" (tres notas, de sino) e "enviada" (um "pop" seco ao mandar).
  var SONS = {
    mensagem: { tipo: "sine", volume: 0.12, notas: [[880, 0, 0.22], [1174.66, 0.09, 0.22]] },
    notificacao: { tipo: "triangle", volume: 0.1, notas: [[1046.5, 0, 0.18], [1318.5, 0.11, 0.18], [1568, 0.22, 0.3]] },
    enviada: { tipo: "sine", volume: 0.07, notas: [[660, 0, 0.07], [990, 0.04, 0.1]] },
  };
  function tocar(nome) {
    if (!somLigado) return;
    var som = SONS[nome] || SONS.mensagem;
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      contextoAudio = contextoAudio || new AC();
      if (contextoAudio.state === "suspended") contextoAudio.resume();
      var agora = contextoAudio.currentTime;
      som.notas.forEach(function (nota) {
        var osc = contextoAudio.createOscillator();
        var ganho = contextoAudio.createGain();
        osc.type = som.tipo;
        osc.frequency.value = nota[0];
        ganho.gain.setValueAtTime(0.0001, agora + nota[1]);
        ganho.gain.exponentialRampToValueAtTime(som.volume, agora + nota[1] + 0.01);
        ganho.gain.exponentialRampToValueAtTime(0.0001, agora + nota[1] + nota[2]);
        osc.connect(ganho).connect(contextoAudio.destination);
        osc.start(agora + nota[1]);
        osc.stop(agora + nota[1] + nota[2] + 0.03);
      });
    } catch (e) { /* navegador sem audio */ }
  }
  function plim() { tocar("mensagem"); }
  // O chat (chat.js) toca o "enviada" por aqui, para respeitar a mesma escolha de som.
  window.centralZenSom = tocar;
  function avisoDoNavegador(texto) {
    if (!avisosLigados || document.visibilityState === "visible") return;
    try {
      var n = new Notification("Central Zen", { body: texto, tag: "central-zen", renotify: true });
      n.onclick = function () { window.focus(); n.close(); };
    } catch (e) { /* bloqueado */ }
  }
  var ultimoSom = 0;
  document.addEventListener("vivo:mudou", function (evento) {
    var d = evento.detail || {};
    if (!d.novidade || d.minha) return;
    var meuSino = /^notificacoes:/.test(d.assunto);
    var conversa = /^conversa:/.test(d.assunto) || /^chat:\d+$/.test(d.assunto);
    if (!meuSino && !conversa) return;
    var agora = Date.now();
    if (agora - ultimoSom > 1500) { tocar(meuSino ? "notificacao" : "mensagem"); ultimoSom = agora; }
    if (meuSino) avisoDoNavegador(d.novidade.texto);
  });

  function marcarPreferencias(raiz) {
    var som = raiz.querySelector("[data-som]");
    var avisos = raiz.querySelector("[data-avisos]");
    if (som) { som.setAttribute("aria-pressed", somLigado ? "true" : "false"); som.textContent = somLigado ? "🔔 Som ligado" : "🔕 Som desligado"; }
    if (avisos) {
      var da = window.Notification ? (avisosLigados ? "ligados" : Notification.permission === "denied" ? "bloqueados" : "desligados") : "indisponíveis";
      avisos.setAttribute("aria-pressed", avisosLigados ? "true" : "false");
      avisos.textContent = "🖥 Avisos do navegador " + da;
      avisos.disabled = !window.Notification || Notification.permission === "denied";
    }
  }
  gavetas.forEach(function (g) {
    g.bloco.addEventListener("vivo:depois", function () { marcarPreferencias(g.bloco); });
    g.bloco.addEventListener("click", function (evento) {
      var alvo = evento.target instanceof Element ? evento.target : null;
      if (!alvo) return;
      if (alvo.closest("[data-som]")) {
        somLigado = !somLigado;
        guardar(CHAVE_SOM, somLigado);
        if (somLigado) plim();
        marcarPreferencias(g.bloco);
      } else if (alvo.closest("[data-avisos]")) {
        if (avisosLigados) { avisosLigados = false; guardar(CHAVE_AVISOS, false); marcarPreferencias(g.bloco); return; }
        if (!window.Notification) return;
        Notification.requestPermission().then(function (p) {
          avisosLigados = p === "granted";
          guardar(CHAVE_AVISOS, avisosLigados);
          marcarPreferencias(g.bloco);
        });
      }
    });
  });

  document.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    gavetas.forEach(function (g) {
      if (!g.painel.hidden && alvo && !g.raiz.contains(alvo)) fechar(g);
    });
  });
  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape") gavetas.forEach(fechar);
  });
})();
