// As gavetas do topo (22/10/2026): o balão do chat e o sino. Cada botão abre um
// painel com um bloco vivo (tempo-real.js); ao abrir, o bloco é pedido na hora
// (vivo:conferir). O número no botão sai de data-contador-valor, que o bloco
// traz — então o tempo real atualiza o contador mesmo com a gaveta fechada.
// "Marcar todas como lidas" vai por fetch, sem sair da tela.
(function () {
  "use strict";

  var gavetas = Array.prototype.slice.call(document.querySelectorAll("[data-gaveta]"));
  if (!gavetas.length) return;
  var silencioAte=Number(document.querySelector('meta[name="zen-silencio-ate"]')?.content)||0;
  function silencioso(){return silencioAte>Date.now();}

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  function fechar(g) {
    var restore = !g.painel.hidden && g.painel.contains(document.activeElement);
    g.painel.hidden = true;
    g.botao.setAttribute("aria-expanded", "false");
    g.raiz.classList.remove("aberta");
    if (restore) g.botao.focus();
  }
  function abrir(g) {
    gavetas.forEach(function (o) { if (o !== g) fechar(o); });
    g.painel.hidden = false;
    g.botao.setAttribute("aria-expanded", "true");
    g.raiz.classList.add("aberta");
    if (g.raiz.classList.contains("zen-chat-flutuante")) g.painel.querySelector("[data-chat-fechar]")?.focus();
    g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
  }

  function atualizarContador(g) {
    var topo = g.bloco.querySelector("[data-contador-valor]");
    if (!topo) return;
    var n = Number(topo.getAttribute("data-contador-valor")) || 0;
    var antes = g.ultimo === undefined ? n : g.ultimo;
    if (g.raiz.getAttribute("data-gaveta") === "sino") {
      silencioAte=Number(topo.getAttribute("data-silencio-ate"))||0;
      var agenda = Number(topo.getAttribute("data-agenda-nao-lidas")) || 0;
      var chat = Number(topo.getAttribute("data-chat-nao-lidas")) || 0;
      var novaAgenda = g.agenda !== undefined && agenda > g.agenda;
      var novoChat = g.chat !== undefined && chat > g.chat;
      if (novaAgenda || novoChat) {
        var agora = Date.now();
        if (agora - ultimoSom > 1500) { tocar(novaAgenda ? "notificacao" : "mensagem"); ultimoSom = agora; }
        avisoDoNavegador(novaAgenda ? "Você tem uma nova notificação na agenda." : chat + (chat === 1 ? " mensagem não lida no chat." : " mensagens não lidas no chat."));
      }
      g.agenda = agenda;
      g.chat = chat;
    }
    g.ultimo = n;
    g.contador.textContent = n > 99 ? "99+" : String(n);
    g.contador.hidden = n === 0;
    g.botao.classList.toggle("com-novas", n > 0);
    if(g.raiz.getAttribute("data-gaveta")==="sino")g.botao.setAttribute("aria-label",n?"Notificações: "+n+(n===1?" não lida":" não lidas"):"Notificações");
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
      var button=form.querySelector("button[type=submit]"),status=form.querySelector("[data-notif-status]");
      if(button?.disabled)return;
      if(button){button.disabled=true;button.setAttribute("aria-busy","true");}
      if(status)status.textContent="";
      fetch(form.getAttribute("action"), {
        method: "POST", credentials: "same-origin",
        headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf() },
      }).then(function (response) { if(!response.ok)throw new Error("Falha ao marcar notificações");g.bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true })); }).catch(function(){if(status)status.textContent="Não foi possível marcar as notificações. Tente novamente.";}).finally(function(){if(button){button.disabled=false;button.removeAttribute("aria-busy");}});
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
    if (!somLigado || silencioso()) return;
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
    if (!avisosLigados || silencioso() || document.visibilityState === "visible") return;
    try {
      var n = new Notification("Zen Plus", { body: texto, tag: "central-zen", renotify: true });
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

  /* ------------------------------------------- avisos no celular (push) */
  // "Avisar neste aparelho": registra o service worker (/sw.js), pede permissao e
  // guarda no servidor o endereco de entrega deste navegador. A partir dai os
  // avisos do sino e as mensagens do chat chegam com o Zen Plus fechado. Ligar e
  // desligar e por aparelho (a inscricao vive no navegador, nao na conta).
  function pushSuportado() {
    return Boolean(window.isSecureContext && "serviceWorker" in navigator && window.PushManager && window.Notification);
  }
  function chaveParaBytes(base64) {
    var preenchida = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    var bruta = window.atob(preenchida.replace(/-/g, "+").replace(/_/g, "/"));
    var bytes = new Uint8Array(bruta.length);
    for (var i = 0; i < bruta.length; i++) bytes[i] = bruta.charCodeAt(i);
    return bytes;
  }
  function postarForm(url, campos) {
    var corpo = new URLSearchParams();
    Object.keys(campos).forEach(function (k) { corpo.set(k, campos[k]); });
    return fetch(url, {
      method: "POST", credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf(), "Content-Type": "application/x-www-form-urlencoded" },
      body: corpo.toString(),
    });
  }
  function inscricaoAtual(botao) {
    if (!pushSuportado()) return Promise.resolve(null);
    return navigator.serviceWorker.getRegistration(botao.getAttribute("data-push-sw")).then(function (r) {
      return r ? r.pushManager.getSubscription() : null;
    }).catch(function () { return null; });
  }
  var pushOcupado = false;
  function marcarPush(raiz) {
    var botao = raiz.querySelector("[data-push]");
    if (!botao) return;
    var ativo = botao.getAttribute("data-push-ativo") === "1";
    if (!ativo) { botao.textContent = "Avisos no celular desligados no servidor"; botao.disabled = true; botao.title = "Falta configurar as chaves (gerar-chaves-push no servidor)."; return; }
    if (!pushSuportado()) { botao.textContent = "Avisos no celular indisponíveis aqui"; botao.disabled = true; botao.title = "Este navegador não recebe avisos com o site fechado. No iPhone, adicione o Zen Plus à tela inicial."; return; }
    if (window.Notification && Notification.permission === "denied") { botao.textContent = "Avisos bloqueados neste aparelho"; botao.disabled = true; botao.title = "Libere as notificações do site nas configurações do navegador."; return; }
    botao.disabled = pushOcupado;
    inscricaoAtual(botao).then(function (s) {
      var ligado = Boolean(s);
      botao.setAttribute("aria-pressed", ligado ? "true" : "false");
      botao.textContent = ligado ? "Avisando neste aparelho" : "Avisar neste aparelho";
      botao.title = ligado ? "Clique para parar de avisar neste aparelho." : "Receber avisos de demandas, agenda e chat mesmo com o Zen Plus fechado.";
    });
  }
  function alternarPush(raiz) {
    var botao = raiz.querySelector("[data-push]");
    if (!botao || pushOcupado || botao.disabled) return;
    pushOcupado = true; botao.disabled = true; botao.textContent = "Um instante…";
    var aviso = raiz.querySelector("[data-push-aviso]");
    var dizer = function (texto) { if (aviso) { aviso.textContent = texto; aviso.hidden = !texto; } };
    var fim = function () { pushOcupado = false; marcarPush(raiz); };
    var falhou = function (erro) {
      // O motivo fica visivel embaixo do botao: e o que a pessoa manda para quem der suporte.
      dizer("Não deu para ligar: " + (erro && erro.message ? erro.message : String(erro)));
      fim();
    };
    dizer("");
    // Ja estava ligado: desliga.
    inscricaoAtual(botao).then(function (atual) {
      if (atual) {
        return postarForm(botao.getAttribute("data-push-sair"), { endpoint: atual.endpoint })
          .then(function () { return atual.unsubscribe(); })
          .then(fim, falhou);
      }
      // Ligar. A permissao e pedida PRIMEIRO, ainda dentro do toque: o iPhone descarta
      // o pedido se ele vier depois de qualquer espera (registrar o service worker, por
      // exemplo) — sem erro nenhum, o pedido simplesmente nao aparece.
      var permissao = window.Notification.permission === "granted" ? Promise.resolve("granted") : window.Notification.requestPermission();
      return Promise.resolve(permissao).then(function (p) {
        if (p !== "granted") throw new Error(p === "denied" ? "permissão negada neste aparelho (libere em Ajustes › Notificações)" : "permissão não concedida");
        return navigator.serviceWorker.register(botao.getAttribute("data-push-sw"), { scope: "/" });
      })
        .then(function () { return navigator.serviceWorker.ready; })
        .then(function (registro) {
          return fetch(botao.getAttribute("data-push-chave"), { credentials: "same-origin", headers: { "X-Requested-With": "fetch" } })
            .then(function (r) { return r.json(); })
            .then(function (d) {
              if (!d.chave) throw new Error("o servidor está sem as chaves de push");
              return registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveParaBytes(d.chave) });
            });
        })
        .then(function (s) {
          var j = s.toJSON();
          return postarForm(botao.getAttribute("data-push-inscrever"), { endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth })
            .then(function (r) {
              if (!r.ok) { s.unsubscribe(); throw new Error("o servidor recusou a inscrição (" + r.status + ")"); }
              return r.json();
            })
            .then(function (d) { dizer("Ligado. Esta conta recebe em " + d.aparelhos + (d.aparelhos === 1 ? " aparelho." : " aparelhos.")); });
        })
        .then(fim, falhou);
    }, falhou);
  }

  function marcarPreferencias(raiz) {
    marcarPush(raiz);
    var som = raiz.querySelector("[data-som]");
    var avisos = raiz.querySelector("[data-avisos]");
    if (som) { som.setAttribute("aria-pressed", somLigado ? "true" : "false"); som.textContent = somLigado ? "Som ligado" : "Som desligado"; }
    if (avisos) {
      var da = window.Notification ? (avisosLigados ? "ligados" : Notification.permission === "denied" ? "bloqueados" : "desligados") : "indisponíveis";
      avisos.setAttribute("aria-pressed", avisosLigados ? "true" : "false");
      avisos.textContent = "Avisos do navegador " + da;
      avisos.disabled = !window.Notification || Notification.permission === "denied";
    }
  }
  gavetas.forEach(function (g) {
    g.bloco.addEventListener("vivo:depois", function () { marcarPreferencias(g.bloco); });
    g.bloco.addEventListener("click", function (evento) {
      var alvo = evento.target instanceof Element ? evento.target : null;
      if (!alvo) return;
      if (alvo.closest("[data-push]")) {
        alternarPush(g.bloco);
      } else if (alvo.closest("[data-som]")) {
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
      if (!g.painel.hidden && alvo && !g.raiz.contains(alvo) && !evento.composedPath().includes(g.raiz)) fechar(g);
    });
  });
  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape") gavetas.forEach(fechar);
  });
})();
