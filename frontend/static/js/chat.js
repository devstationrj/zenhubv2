// O Chat (22/10/2026). O que mora aqui:
//   - Enter envia (Shift+Enter quebra a linha), sem recarregar; a mensagem aparece
//     na hora, apagada, e firma quando o bloco de verdade chega pelo tempo real;
//   - a conversa fica rolada até a última mensagem;
//   - o seletor de emojis (entra no texto) e o de figurinhas (manda um emoji grande);
//   - anexar foto, vídeo ou arquivo: pelo clipe, arrastando para a conversa ou
//     colando (Ctrl+V); vai em fluxo para o servidor, com barra de progresso;
//   - compartilhar uma demanda dos seus quadros ou um trabalho da esteira;
//   - reagir com um toque (a barra rápida ao passar o mouse / tocar) e apagar;
//   - como no WhatsApp (18/12/2026): ⌄ no balão abre o menu da mensagem (Responder,
//     Reagir, Copiar...), "Responder" cita a mensagem acima do campo, tocar na citação
//     leva até a original. Duplo clique seleciona a palavra (não reage mais);
//   - no celular, "Conversas" mostra a lista por cima da conversa;
//   - a busca de "Conversar com alguém" filtra os nomes.
// Sem este arquivo, o formulário envia do jeito comum e a página volta aqui.
(function () {
  "use strict";

  var raiz = document.querySelector("[data-chat]");
  if (!raiz) return;
  var lista = raiz.querySelector("[data-chat-lista]");
  var caixa = raiz.querySelector("[data-chat-mensagens]");
  var form = raiz.querySelector("[data-chat-form]");
  raiz.classList.add("chat-js"); // mostra o ⌄ e o ↩, que só funcionam com este arquivo

  var EMOJIS = ("😀 😃 😄 😁 😆 😅 😂 🤣 😊 😇 🙂 🙃 😉 😍 🥰 😘 😋 😜 🤪 🤔 🤨 😐 😏 😒 🙄 😬 🤯 😳 🥺 😢 😭 😤 😡 🥳 🤩 😎 🤓 🫡 🤝 👍 👎 👏 🙌 🙏 💪 👀 🧠 ❤️ 🧡 💛 💚 💙 💜 🖤 💔 🔥 ✨ ⭐ 🎉 🎊 🎯 ✅ ❌ ⚠️ 📌 📎 📷 🎬 🎙️ 📝 📅 🕒 🚀 💡 💬 📣 🏆 🥇 ☕ 🍕 🍺 🌴 🌞 🌧️ 🫶 🤞 ✌️ 👋 🤙 💯 🆗 🔔 🔕 🎨 🖥️ 📱").split(" ");
  var FIGURINHAS = "🎉 🥳 🔥 🚀 ✅ 👏 🙌 💪 🙏 🤝 😂 😍 😎 🤯 🥺 😴 ☕ 🍕 🎯 💡 📣 🏆 💯 👀".split(" ");
  var RAPIDAS = "👍 ❤️ 😂 🎉 👀 ✅".split(" ");

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : ((form && form.querySelector('[name="_csrf"]')) || {}).value || "";
  }
  function post(url, corpo) {
    return fetch(url, {
      method: "POST", credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf(), "Content-Type": "application/x-www-form-urlencoded" },
      body: corpo.toString(),
    });
  }
  function conferir() {
    if (caixa) caixa.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
  }
  function avisar(texto) {
    var el = document.createElement("div");
    el.className = "chat-aviso";
    el.textContent = texto;
    raiz.appendChild(el);
    window.setTimeout(function () { el.remove(); }, 4000);
  }

  /* ---------------------------------------------------------- rolagem */
  function rolarAoFim() {
    if (caixa) caixa.scrollTop = caixa.scrollHeight;
  }
  rolarAoFim();

  /* ---------------------------------------------- o que chegou, anima */
  // O bloco inteiro e trocado pelo tempo real; para a tela nao "piscar" tudo,
  // guardamos o que ja estava la: so a mensagem nova entra deslizando, e so a
  // reacao que mudou "pula". A primeira carga nao anima nada.
  var vistas = {};   // id da mensagem -> assinatura das reacoes
  function assinatura(msg) {
    return Array.prototype.map.call(msg.querySelectorAll(".reacao"), function (r) { return r.getAttribute("value") + ":" + r.querySelector("b").textContent; }).join("|");
  }
  function registrarVistas(animar) {
    if (!caixa) return;
    Array.prototype.forEach.call(caixa.querySelectorAll(".msg[data-mensagem]"), function (msg) {
      var id = msg.getAttribute("data-mensagem");
      var agora = assinatura(msg);
      if (animar) {
        if (!(id in vistas)) msg.classList.add("chegando");
        else if (vistas[id] !== agora) {
          var reacoes = msg.querySelector(".msg-reacoes");
          if (reacoes) reacoes.classList.add("pulando");
        }
      }
      vistas[id] = agora;
    });
  }
  registrarVistas(false);
  // Lendo o passado (rolou para cima) e chegou coisa nova: em vez de puxar a
  // tela, a pilula "Novas mensagens" aparece; clicar nela desce.
  var pilula = raiz.querySelector("[data-chat-novas-abaixo]");
  function pertoDoFim() {
    return !caixa || caixa.scrollHeight - caixa.scrollTop - caixa.clientHeight < 80;
  }
  if (caixa) caixa.addEventListener("vivo:depois", function () {
    var estavaPerto = pertoDoFim();
    var antes = Object.keys(vistas).length;
    registrarVistas(true);
    var chegou = Object.keys(vistas).length > antes;
    if (estavaPerto || !chegou) rolarAoFim();
    else if (pilula) pilula.hidden = false;
  });
  if (caixa) caixa.addEventListener("scroll", function () {
    if (pilula && !pilula.hidden && pertoDoFim()) pilula.hidden = true;
  });
  if (pilula) pilula.addEventListener("click", function () {
    pilula.hidden = true;
    if (caixa) caixa.scrollTo({ top: caixa.scrollHeight, behavior: "smooth" });
  });

  /** O emoji "voa" do lugar onde foi tocado ate sumir (reagir, figurinha). */
  function voar(emoji, deOnde, grande) {
    if (!deOnde) return;
    var r = deOnde.getBoundingClientRect();
    var el = document.createElement("span");
    el.className = "emoji-voando" + (grande ? " grande" : "");
    el.textContent = emoji;
    el.style.left = r.left + r.width / 2 + "px";
    el.style.top = r.top + r.height / 2 + "px";
    document.body.appendChild(el);
    window.setTimeout(function () { el.remove(); }, 900);
  }

  /* --------------------------------- as abas da lista (Tudo / Pessoas / Grupos) */
  // Trocar de aba nao recarrega a pagina: o bloco da lista passa a pedir o
  // endereco com o filtro, e a lista entra deslizando.
  var blocoLista = raiz.querySelector(".chat-lista-vivo");
  raiz.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    var aba = alvo && alvo.closest("[data-chat-abas] a");
    if (!aba || !blocoLista) return;
    evento.preventDefault();
    var filtro = aba.getAttribute("data-lista") || "";
    var endereco = new URL(blocoLista.getAttribute("data-vivo-url"), window.location.href);
    if (filtro) endereco.searchParams.set("lista", filtro); else endereco.searchParams.delete("lista");
    blocoLista.setAttribute("data-vivo-url", endereco.pathname + endereco.search);
    var pagina = new URL(window.location.href);
    if (filtro) pagina.searchParams.set("lista", filtro); else pagina.searchParams.delete("lista");
    window.history.replaceState(null, "", pagina.pathname + pagina.search);
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-chat-abas] a"), function (a) {
      if (a === aba) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
    });
    blocoLista.classList.add("trocando");
    blocoLista.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
  });
  if (blocoLista) blocoLista.addEventListener("vivo:depois", function () {
    if (!blocoLista.classList.contains("trocando")) return;
    blocoLista.classList.remove("trocando");
    var itens = blocoLista.querySelectorAll("[data-conversa-item]");
    Array.prototype.forEach.call(itens, function (el, i) {
      el.style.setProperty("--i", String(Math.min(i, 8)));
      el.classList.add("entrando");
    });
  });
  // Um menu "⋯" aberto fecha os outros, e fecha ao clicar fora.
  document.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-chat-menu][open]"), function (d) {
      if (!alvo || !d.contains(alvo)) d.open = false;
    });
  });
  document.addEventListener("keydown", function (evento) {
    if (evento.key !== "Escape" || evento.defaultPrevented || evento.target?.closest?.("dialog[open]")) return;
    var d = evento.target?.closest?.("[data-chat-menu][open]") || raiz.querySelector("[data-chat-menu][open]");
    if (d) { d.open = false; d.querySelector("summary")?.focus(); evento.preventDefault(); }
  });
  raiz.addEventListener("toggle", function (evento) {
    var d = evento.target;
    if (!(d instanceof HTMLDetailsElement) || !d.hasAttribute("data-chat-menu") || !d.open) return;
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-chat-menu][open]"), function (o) { if (o !== d) o.open = false; });
  }, true);

  /* ------------------------------------------------- lista no celular */
  raiz.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    if (alvo && alvo.closest("[data-chat-abrir-lista]")) {
      raiz.classList.toggle("mostrar-lista");
      if (raiz.classList.contains("mostrar-lista")) lista.scrollTop = 0;
    }
  });

  /* ------------------------- a busca (conversa, equipe ou pessoa) */
  // Sem termo, a lista mostra so as conversas que ja comecaram (Fixadas e
  // Conversas). Com termo, abre o DIRETORIO (Equipes, Grupos e Pessoas por equipe)
  // e filtra pelo nome ou pela equipe: "marketing" acha a conversa da equipe e
  // cada pessoa dela. Secao ou subgrupo que ficar vazio some junto.
  var buscaAtual = "";
  function normalizar(t) {
    return String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  }
  function filtrar() {
    var termo = normalizar(buscaAtual).trim();
    var diretorio = raiz.querySelector("[data-chat-diretorio]");
    if (lista) lista.classList.toggle("buscando", Boolean(termo));
    if (diretorio) {
      diretorio.hidden = !termo;
      if(termo){var setores=diretorio.querySelector("[data-setores-busca]");if(setores)setores.dispatchEvent(new CustomEvent("zen:setores:busca",{bubbles:true}));}
    }
    if (!termo) {
      var vazioSem = raiz.querySelector(".chat-sem-contato");
      if (vazioSem) vazioSem.hidden = true;
      return;
    }
    var algum = false;
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-chat-diretorio] [data-nome]"), function (f) {
      var bate = normalizar(f.getAttribute("data-nome")).indexOf(termo) >= 0 || normalizar(f.getAttribute("data-busca")).indexOf(termo) >= 0;
      f.hidden = !bate;
      if (bate) algum = true;
    });
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-chat-diretorio] [data-subgrupo]"), function (g) {
      g.hidden = !g.querySelector("[data-nome]:not([hidden])");
    });
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-chat-diretorio] .chat-secao"), function (s) {
      s.hidden = !s.querySelector("[data-nome]:not([hidden])");
    });
    var vazio = raiz.querySelector(".chat-sem-contato");
    if (vazio) vazio.hidden = algum;
  }
  raiz.addEventListener("input", function (evento) {
    if (evento.target instanceof HTMLInputElement && evento.target.hasAttribute("data-chat-busca")) {
      buscaAtual = evento.target.value;
      filtrar();
    }
  });
  // Esc limpa a busca e volta as conversas.
  raiz.addEventListener("keydown", function (evento) {
    var campo = evento.target;
    if (evento.key === "Escape" && campo instanceof HTMLInputElement && campo.hasAttribute("data-chat-busca") && campo.value) {
      evento.preventDefault();
      campo.value = ""; buscaAtual = ""; filtrar();
    }
  });

  /* -------------------- o que chegou na lista: sobe e avisa */
  // O bloco da lista e trocado inteiro pelo tempo real. Guardamos quantas nao lidas
  // cada conversa tinha: a que ganhou mensagem nova ja vem no topo (o servidor
  // ordena) e pisca; a lista volta ao comeco para ela aparecer.
  var novasVistas = null; // id da conversa -> nao lidas
  function lerNovas() {
    var mapa = {};
    Array.prototype.forEach.call(raiz.querySelectorAll("[data-chat-conversas] > .chat-secao [data-conversa-item]"), function (el) {
      mapa[el.getAttribute("data-conversa-item")] = Number(el.getAttribute("data-novas") || 0);
    });
    return mapa;
  }
  // (vivo:depois nao borbulha: o ouvinte vai no proprio bloco vivo da lista.)
  if (blocoLista) {
    novasVistas = lerNovas();
    blocoLista.addEventListener("vivo:depois", function () {
      var campo = raiz.querySelector("[data-chat-busca]");
      if (campo && buscaAtual) campo.value = buscaAtual;
      filtrar();
      var agora = lerNovas();
      var subiu = false;
      Object.keys(agora).forEach(function (id) {
        if (agora[id] > (novasVistas[id] || 0)) {
          var linha = raiz.querySelector("[data-chat-conversas] > .chat-secao [data-conversa-item=\"" + id + "\"]");
          if (linha) linha.classList.add("chegou");
          subiu = true;
        }
      });
      novasVistas = agora;
      if (subiu && !buscaAtual && lista) lista.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* ------------------------------ fixar no topo e arquivar (menu ⋯) */
  raiz.addEventListener("submit", function (evento) {
    var f = evento.target;
    if (!(f instanceof HTMLFormElement) || !f.hasAttribute("data-chat-fixar")) return;
    evento.preventDefault();
    var arquivar = f.hasAttribute("data-chat-arquivar");
    var menu = f.closest("[data-chat-menu]");
    if (menu) menu.open = false;
    post(f.getAttribute("action"), new URLSearchParams()).then(function (r) {
      if (r.status === 401) { window.location.reload(); return; }
      if (!r.ok) { avisar(arquivar ? "Não deu para arquivar a conversa." : "Não deu para fixar a conversa."); return; }
      // Arquivou (ou desarquivou) a conversa que esta aberta: a pagina muda de lugar, recarrega.
      if (arquivar && menu && menu.classList.contains("chat-topo-menu")) {
        r.json().then(function (d) { if (d && d.arquivada) window.location.assign("/chat/"); else window.location.reload(); });
        return;
      }
      if (blocoLista) blocoLista.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
    }).catch(function () { avisar("Sem conexão. Tente de novo."); });
  });

  /* ------------------------------------------- reagir e apagar (delegacao) */
  var barraRapida = null;
  function fecharBarraRapida() {
    if (barraRapida) { barraRapida.remove(); barraRapida = null; }
  }
  function abrirBarraRapida(botao, mensagemId) {
    fecharBarraRapida();
    var barra = document.createElement("div");
    barra.className = "reacoes-rapidas";
    RAPIDAS.forEach(function (e, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = e;
      b.setAttribute("aria-label", "Reagir com " + e);
      b.style.setProperty("--i", String(i)); // a entrada em cascata (CSS)
      b.addEventListener("click", function () {
        voar(e, b);
        fecharBarraRapida();
        reagir(mensagemId, e);
      });
      barra.appendChild(b);
    });
    botao.parentNode.appendChild(barra);
    barraRapida = barra;
  }
  function reagir(mensagemId, emoji) {
    var corpo = new URLSearchParams();
    corpo.set("emoji", emoji);
    post("/chat/mensagens/" + mensagemId + "/reagir/", corpo).then(function (r) {
      if (r.status === 401) { window.location.reload(); return; }
      conferir();
    });
  }
  if (caixa) {
    caixa.addEventListener("click", function (evento) {
      var alvo = evento.target instanceof Element ? evento.target : null;
      if (!alvo) return;
      var rapido = alvo.closest("[data-reagir-rapido]");
      if (rapido) {
        evento.preventDefault();
        if (barraRapida && rapido.parentNode.contains(barraRapida)) fecharBarraRapida();
        else abrirBarraRapida(rapido, rapido.getAttribute("data-reagir-rapido"));
        return;
      }
      if (!alvo.closest(".reacoes-rapidas")) fecharBarraRapida();
    });
    // Duplo clique no balão NÃO reage (18/12/2026): no computador é o gesto de selecionar
    // a palavra para copiar, e a reação acidental impedia copiar a mensagem.
    // ⌄ do balão: o mesmo menu do botão direito (menu-chat.js), aberto embaixo da seta.
    // Tocar na citação: rola até a mensagem original e a destaca.
    caixa.addEventListener("click", function (evento) {
      var alvo = evento.target instanceof Element ? evento.target : null;
      if (!alvo) return;
      var mais = alvo.closest("[data-msg-menu]");
      if (mais && window.ZenMenu && window.ZenMenu.abrirEm) {
        evento.preventDefault();
        var r = mais.getBoundingClientRect();
        window.ZenMenu.abrirEm(mais.closest(".msg[data-mensagem]"), r.left, r.bottom + 4, mais);
        return;
      }
      var ir = alvo.closest("[data-ir-para]");
      if (ir) {
        var original = document.getElementById("msg-" + ir.getAttribute("data-ir-para"));
        if (!original) return; // fora das últimas mensagens carregadas: segue o link
        evento.preventDefault();
        original.scrollIntoView({ behavior: "smooth", block: "center" });
        original.classList.remove("destacada");
        void original.offsetWidth;
        original.classList.add("destacada");
        window.setTimeout(function () { original.classList.remove("destacada"); }, 1800);
      }
    });
    caixa.addEventListener("submit", function (evento) {
      var f = evento.target;
      if (!(f instanceof HTMLFormElement)) return;
      if (f.hasAttribute("data-reagir")) {
        evento.preventDefault();
        var botaoReacao = evento.submitter || f.querySelector("button");
        botaoReacao.classList.add("tocada");
        if (!botaoReacao.classList.contains("minha")) voar(botaoReacao.value, botaoReacao);
        reagir(f.getAttribute("action").split("/")[3], botaoReacao.value);
      } else if (f.hasAttribute("data-apagar-mensagem")) {
        evento.preventDefault();
        if (!window.confirm("Apagar esta mensagem para todo mundo?")) return;
        var msg = f.closest(".msg");
        if (msg) msg.classList.add("saindo");
        post(f.getAttribute("action"), new URLSearchParams()).then(function (r) {
          if (r.status === 403) { avisar("Só quem escreveu a mensagem a apaga."); if (msg) msg.classList.remove("saindo"); }
          conferir();
        });
      }
    });
  }

  /* ------------------------------------------------------- escrever */
  if (!form) return;
  var campo = form.querySelector("textarea");
  var botao = form.querySelector(".chat-enviar");
  var seletores = {};
  Array.prototype.forEach.call(form.querySelectorAll("[data-seletor]"), function (s) { seletores[s.getAttribute("data-seletor")] = s; });

  function ajustar() {
    campo.style.height = "auto";
    campo.style.height = Math.min(campo.scrollHeight, 160) + "px";
  }
  campo.addEventListener("input", ajustar);

  /* ------------------------------------------------ responder (WhatsApp) */
  var respondeA = form.querySelector("[data-responde-a]");
  var barraResposta = form.querySelector("[data-respondendo]");
  var ROTULOS = { imagem: "📷 Foto", video: "🎬 Vídeo", arquivo: "📎 Arquivo", cartao: "📌 Cartão", trabalho: "📌 Trabalho", quadro: "▦ Quadro", lista: "▤ Lista", figurinha: "Figurinha" };
  function resumoDe(msg) {
    var tipo = msg.getAttribute("data-zen-msg-type") || "texto";
    var el = msg.querySelector(".msg-texto, .msg-figurinha");
    var texto = el ? el.innerText.replace(/\s+/g, " ").trim() : "";
    if (texto.length > 90) texto = texto.slice(0, 89) + "…";
    var rotulo = tipo === "arquivo" && msg.getAttribute("data-zen-msg-name") ? "📎 " + msg.getAttribute("data-zen-msg-name") : ROTULOS[tipo];
    if (tipo === "figurinha") return texto;
    return rotulo ? (texto ? rotulo + " · " + texto : rotulo) : texto || "Mensagem";
  }
  function cancelarResposta() {
    if (!respondeA || !respondeA.value) return false;
    respondeA.value = "";
    barraResposta.hidden = true;
    return true;
  }
  function responderA(msg) {
    if (!respondeA || !barraResposta || !msg) return;
    respondeA.value = msg.getAttribute("data-mensagem");
    barraResposta.querySelector("[data-respondendo-autor]").textContent = msg.classList.contains("minha") ? "Você" : (msg.getAttribute("data-zen-msg-author") || "");
    barraResposta.querySelector("[data-respondendo-resumo]").textContent = resumoDe(msg);
    barraResposta.hidden = false;
    campo.focus();
  }
  window.zenChatResponder = responderA; // o menu da mensagem (menu-chat.js) usa
  if (caixa) caixa.addEventListener("click", function (evento) {
    var b = evento.target instanceof Element && evento.target.closest("[data-responder]");
    if (!b) return;
    evento.preventDefault();
    responderA(b.closest(".msg[data-mensagem]"));
  });
  form.addEventListener("click", function (evento) {
    if (evento.target instanceof Element && evento.target.closest("[data-cancelar-resposta]")) { evento.preventDefault(); cancelarResposta(); campo.focus(); }
  });

  function fecharSeletores() {
    Object.keys(seletores).forEach(function (k) { seletores[k].hidden = true; });
    Array.prototype.forEach.call(form.querySelectorAll("[data-abrir]"), function (b) { b.setAttribute("aria-expanded", "false"); });
  }
  function abrirSeletor(nome, botaoDe) {
    var ja = !seletores[nome].hidden;
    fecharSeletores();
    if (ja) return;
    seletores[nome].hidden = false;
    botaoDe.setAttribute("aria-expanded", "true");
    if (nome === "compartilhar") {
      var busca = seletores[nome].querySelector("[data-busca-compartilhar]");
      carregarCompartilhaveis(busca ? busca.value : "");
      if (busca) busca.focus();
    }
  }
  form.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    if (alvo && alvo.closest("[data-fechar-seletor]")) {
      evento.preventDefault(); fecharSeletores(); form.querySelector('[data-abrir="compartilhar"]').focus(); return;
    }
    var b = alvo && alvo.closest("[data-abrir]");
    if (b) { evento.preventDefault(); abrirSeletor(b.getAttribute("data-abrir"), b); }
  });
  document.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    if (alvo && !form.contains(alvo)) fecharSeletores();
  });
  document.addEventListener("keydown", function (evento) {
    if (evento.key === "Escape") { fecharSeletores(); fecharBarraRapida(); if (evento.target === campo) cancelarResposta(); }
  });

  // Emojis: entram no texto, onde o cursor estiver.
  function montarGrade(onde, itens, aoEscolher) {
    var grade = document.createElement("div");
    grade.className = "chat-grade";
    itens.forEach(function (e) {
      var b = document.createElement("button");
      b.type = "button";
      b.textContent = e;
      b.addEventListener("click", function () { aoEscolher(e); });
      grade.appendChild(b);
    });
    onde.appendChild(grade);
  }
  montarGrade(seletores.emojis, EMOJIS, function (e) {
    var i = campo.selectionStart || campo.value.length;
    var j = campo.selectionEnd || i;
    campo.value = campo.value.slice(0, i) + e + campo.value.slice(j);
    campo.selectionStart = campo.selectionEnd = i + e.length;
    campo.focus();
    ajustar();
  });
  // Figurinhas: mandam na hora, como uma mensagem so.
  montarGrade(seletores.figurinhas, FIGURINHAS, function (e) {
    fecharSeletores();
    enviar(e, "figurinha");
  });

  /* ------------------------------------------- "fulano esta digitando" */
  // Enquanto a pessoa digita, um sinal vai ao servidor a cada 2,5 s (hub.sinalizar,
  // sem gravar nada); quem esta na mesma conversa ve a frase por 3 s depois do
  // ultimo sinal. Varias pessoas: "Ana e Caio estão digitando".
  var caixaDigitando = raiz.querySelector("[data-chat-digitando]");
  var conversaAtual = raiz.getAttribute("data-conversa");
  var ultimoSinal = 0;
  var digitando = {}; // id -> { nome, ate }
  function sinalizarDigitando() {
    var agora = Date.now();
    if (agora - ultimoSinal < 2500 || !campo.value.trim()) return;
    ultimoSinal = agora;
    post(form.getAttribute("data-digitando"), new URLSearchParams()).catch(function () { /* passageiro */ });
  }
  campo.addEventListener("input", sinalizarDigitando);
  function desenharDigitando() {
    if (!caixaDigitando) return;
    var agora = Date.now();
    var nomes = Object.keys(digitando).filter(function (id) { return digitando[id].ate > agora; }).map(function (id) { return digitando[id].nome; });
    Object.keys(digitando).forEach(function (id) { if (digitando[id].ate <= agora) delete digitando[id]; });
    if (!nomes.length) { caixaDigitando.hidden = true; return; }
    var texto = nomes.length === 1 ? nomes[0] + " está digitando" : nomes.slice(0, -1).join(", ") + " e " + nomes[nomes.length - 1] + " estão digitando";
    caixaDigitando.querySelector("span").textContent = texto;
    caixaDigitando.hidden = false;
  }
  document.addEventListener("vivo:digitando", function (evento) {
    var d = evento.detail || {};
    if (d.assunto !== "conversa:" + conversaAtual || !d.nome) return;
    digitando[d.por] = { nome: d.nome.split(" ")[0], ate: Date.now() + 3000 };
    desenharDigitando();
  });
  window.setInterval(desenharDigitando, 1000);
  // Chegou a mensagem: a frase some na hora.
  if (caixa) caixa.addEventListener("vivo:depois", function () { digitando = {}; desenharDigitando(); });

  /* ------------------------------------------------------ mencoes (@) */
  // Digitou "@" e um pedaco do nome: a lista de pessoas aparece em cima do campo;
  // setas e Enter escolhem, Esc fecha. Entra "@Nome Sobrenome " no texto.
  var caixaMencoes = form.querySelector("[data-mencoes]");
  var contatosMencao = null;
  var mencaoAtiva = null; // { inicio, termo }
  var mencaoIndice = 0;

  function carregarContatos() {
    if (contatosMencao) return Promise.resolve(contatosMencao);
    return fetch(form.getAttribute("data-contatos"), { credentials: "same-origin", headers: { "X-Requested-With": "fetch" } })
      .then(function (r) { return r.json(); })
      .then(function (d) { contatosMencao = d.contatos || []; return contatosMencao; });
  }
  function fecharMencoes() {
    mencaoAtiva = null;
    if (caixaMencoes) { caixaMencoes.hidden = true; caixaMencoes.innerHTML = ""; }
  }
  function escolherMencao(contato) {
    if (!mencaoAtiva) return;
    var antes = campo.value.slice(0, mencaoAtiva.inicio);
    var depois = campo.value.slice(campo.selectionStart);
    campo.value = antes + "@" + contato.nome + " " + depois;
    var pos = antes.length + contato.nome.length + 2;
    campo.selectionStart = campo.selectionEnd = pos;
    fecharMencoes();
    campo.focus();
    ajustar();
  }
  function desenharMencoes(lista) {
    if (!caixaMencoes) return;
    caixaMencoes.innerHTML = "";
    if (!lista.length) { caixaMencoes.hidden = true; return; }
    lista.slice(0, 6).forEach(function (c, i) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "chat-mencao" + (i === mencaoIndice ? " ativa" : "");
      var bolinha = document.createElement("i");
      bolinha.className = "chat-online" + (c.online ? " on" : "");
      var nome = document.createElement("span");
      nome.textContent = c.nome;
      b.appendChild(bolinha);
      b.appendChild(nome);
      b.addEventListener("mousedown", function (evento) { evento.preventDefault(); escolherMencao(c); });
      caixaMencoes.appendChild(b);
    });
    caixaMencoes.hidden = false;
  }
  function conferirMencao() {
    var ate = campo.value.slice(0, campo.selectionStart);
    var m = /(^|\s)@([^\s@]{0,40}(?: [^\s@]{0,40})?)$/.exec(ate);
    if (!m) { fecharMencoes(); return; }
    var termo = m[2].toLowerCase();
    var inicio = ate.length - m[2].length - 1;
    var mudou = !mencaoAtiva || mencaoAtiva.termo !== termo;
    mencaoAtiva = { inicio: inicio, termo: termo };
    if (mudou) mencaoIndice = 0;
    carregarContatos().then(function (lista) {
      if (!mencaoAtiva) return;
      var achados = lista.filter(function (c) { return c.nome.toLowerCase().indexOf(termo) >= 0; });
      mencaoAtiva.lista = achados;
      desenharMencoes(achados);
    });
  }
  campo.addEventListener("input", conferirMencao);
  campo.addEventListener("click", conferirMencao);
  campo.addEventListener("blur", function () { window.setTimeout(fecharMencoes, 150); });
  campo.addEventListener("keydown", function (evento) {
    if (!mencaoAtiva || !mencaoAtiva.lista || !mencaoAtiva.lista.length || caixaMencoes.hidden) return;
    if (evento.key === "ArrowDown" || evento.key === "ArrowUp") {
      evento.preventDefault();
      var n = Math.min(mencaoAtiva.lista.length, 6);
      mencaoIndice = (mencaoIndice + (evento.key === "ArrowDown" ? 1 : n - 1)) % n;
      desenharMencoes(mencaoAtiva.lista);
    } else if (evento.key === "Enter" || evento.key === "Tab") {
      evento.preventDefault();
      evento.stopImmediatePropagation();
      escolherMencao(mencaoAtiva.lista[mencaoIndice]);
    } else if (evento.key === "Escape") {
      fecharMencoes();
    }
  }, true);

  /* ------------------------------------------------- compartilhar */
  var buscaTimer = null, compartilhando = false, buscaCompartilharNumero = 0;
  var listaCompartilhar = seletores.compartilhar.querySelector("[data-lista-compartilhar]");
  function carregarCompartilhaveis(q) {
    var pedido = ++buscaCompartilharNumero;
    fetch(form.getAttribute("data-compartilhaveis") + "?q=" + encodeURIComponent(q || ""), { credentials: "same-origin", headers: { "X-Requested-With": "fetch" } })
      .then(function (r) { return r.json(); })
      .then(function (dados) {
        if (pedido !== buscaCompartilharNumero) return;
        while (listaCompartilhar.firstChild) listaCompartilhar.removeChild(listaCompartilhar.firstChild);
        var grupos = [["Seus quadros completos", dados.quadros || [], "quadro"], ["Listas dos seus quadros", dados.listas || [], "lista"], ["Cartões e anotações", dados.cartoes || [], "cartao"], ["Trabalhos dos projetos", dados.trabalhos || [], "trabalho"]];
        var algum = false;
        grupos.forEach(function (g) {
          if (!g[1].length) return;
          algum = true;
          var titulo = document.createElement("div");
          titulo.className = "chat-grupo-nome";
          titulo.textContent = g[0];
          listaCompartilhar.appendChild(titulo);
          g[1].forEach(function (item) {
            var b = document.createElement("button");
            b.type = "button";
            b.className = "chat-compartilhavel";
            b.dataset.compartilharTipo = g[2]; b.dataset.compartilharId = item.id;
            var nome = document.createElement("b");
            nome.textContent = (g[2] === "trabalho" ? "#" + item.id + " " : "") + item.titulo;
            var onde = document.createElement("small");
            onde.textContent = g[2] === "trabalho" ? item.etapa + (item.prazo ? " · prazo " + item.prazo.slice(8, 10) + "/" + item.prazo.slice(5, 7) : "") : g[2] === "quadro" ? "Todas as listas e cartões" : g[2] === "lista" ? item.quadro : item.quadro + " · " + item.lista;
            b.appendChild(nome);
            b.appendChild(onde);
            b.addEventListener("click", function () {
              if (compartilhando) return;
              compartilhando = true; b.disabled = true;
              var corpo = new URLSearchParams();
              corpo.set("tipo", g[2]);
              corpo.set("ref", item.id);
              var papel = form.querySelector("[data-compartilhar-papel]");
              if (papel && papel.value === "editor") corpo.set("ref_edicao", "1");
              var textoEnviado = campo.value;
              corpo.set("texto", textoEnviado.trim());
              post(form.getAttribute("data-compartilhar"), corpo).then(function (r) {
                if (r.status === 401) { window.location.reload(); return; }
                if (!r.ok) { avisar("Não deu para compartilhar. Confira o acesso e tente de novo."); return; }
                fecharSeletores();
                if (campo.value === textoEnviado) campo.value = "";
                ajustar(); conferir();
              }).catch(function () { avisar("Sem conexão. Sua mensagem foi preservada para tentar novamente."); })
                .then(function () { compartilhando = false; b.disabled = false; });
            });
            listaCompartilhar.appendChild(b);
          });
        });
        if (!algum) {
          var vazio = document.createElement("div");
          vazio.className = "empty";
          vazio.textContent = "Nada encontrado.";
          listaCompartilhar.appendChild(vazio);
        }
      })
      .catch(function () { avisar("Não deu para carregar a lista."); });
  }
  var buscaCompartilhar = seletores.compartilhar.querySelector("[data-busca-compartilhar]");
  if (buscaCompartilhar) {
    buscaCompartilhar.addEventListener("input", function () {
      window.clearTimeout(buscaTimer);
      buscaTimer = window.setTimeout(function () { carregarCompartilhaveis(buscaCompartilhar.value); }, 250);
    });
    buscaCompartilhar.addEventListener("keydown", function (evento) { if (evento.key === "Enter") evento.preventDefault(); });
  }

  /* ------------------------------------------------------ anexos */
  var entradaArquivos = form.querySelector("[data-chat-arquivos]");
  var zona = raiz.querySelector("[data-chat-solta]");
  var enviandoAnexo = false;

  function barraDeProgresso() {
    if (!caixa) return null;
    var el = document.createElement("div");
    el.className = "msg minha enviando";
    el.innerHTML = '<div class="msg-balao"><div class="msg-texto">Enviando anexo…</div><div class="chat-progresso"><i></i></div></div>';
    caixa.appendChild(el);
    rolarAoFim();
    return el;
  }
  function enviarArquivos(arquivos) {
    if (!arquivos || !arquivos.length || enviandoAnexo) return;
    var lista = Array.prototype.slice.call(arquivos, 0, 5);
    enviandoAnexo = true;
    var dados = new FormData();
    dados.append("_csrf", csrf()); // antes dos arquivos: o servidor so grava depois de ver o token
    dados.append("texto", campo.value.trim());
    lista.forEach(function (a) { dados.append("arquivo", a, a.name); });
    var barra = barraDeProgresso();
    var xhr = new XMLHttpRequest();
    xhr.open("POST", form.getAttribute("data-anexar"));
    xhr.setRequestHeader("X-Requested-With", "fetch");
    xhr.setRequestHeader("X-CSRF-Token", csrf());
    xhr.upload.addEventListener("progress", function (e) {
      if (barra && e.lengthComputable) barra.querySelector(".chat-progresso i").style.width = Math.round((e.loaded / e.total) * 100) + "%";
    });
    xhr.addEventListener("load", function () {
      enviandoAnexo = false;
      if (barra) barra.remove();
      if (xhr.status === 401) { window.location.reload(); return; }
      if (xhr.status >= 400) {
        var erro = "Não deu para anexar.";
        try { erro = JSON.parse(xhr.responseText).erro || erro; } catch (e) { /* sem corpo */ }
        avisar(erro);
      } else {
        campo.value = "";
        ajustar();
      }
      conferir();
    });
    xhr.addEventListener("error", function () {
      enviandoAnexo = false;
      if (barra) barra.remove();
      avisar("Sem conexão: o anexo não foi enviado.");
    });
    xhr.send(dados);
  }
  if (entradaArquivos) {
    entradaArquivos.addEventListener("change", function () {
      enviarArquivos(entradaArquivos.files);
      entradaArquivos.value = "";
    });
  }
  // Arrastar para a conversa.
  var contagem = 0;
  ["dragenter", "dragover"].forEach(function (nome) {
    raiz.addEventListener(nome, function (evento) {
      if (!evento.dataTransfer || Array.prototype.indexOf.call(evento.dataTransfer.types, "Files") < 0) return;
      evento.preventDefault();
      if (nome === "dragenter") contagem++;
      if (zona) zona.hidden = false;
    });
  });
  raiz.addEventListener("dragleave", function () {
    contagem = Math.max(0, contagem - 1);
    if (!contagem && zona) zona.hidden = true;
  });
  raiz.addEventListener("drop", function (evento) {
    if (!evento.dataTransfer || !evento.dataTransfer.files.length) return;
    evento.preventDefault();
    contagem = 0;
    if (zona) zona.hidden = true;
    enviarArquivos(evento.dataTransfer.files);
  });
  // Colar um print.
  campo.addEventListener("paste", function (evento) {
    var itens = evento.clipboardData ? evento.clipboardData.files : null;
    if (itens && itens.length) {
      evento.preventDefault();
      enviarArquivos(itens);
    }
  });

  /* ------------------------------------------------------ enviar texto */
  // Quantos emojis, se o texto e so emoji (ate 3); senao 0. O mesmo que soEmojis no servidor.
  var segmentador = window.Intl && Intl.Segmenter ? new Intl.Segmenter("pt", { granularity: "grapheme" }) : null;
  var grafemaEmoji = /^[\p{Extended_Pictographic}\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Regional_Indicator}‍️⃣\u{E0020}-\u{E007F}#*0-9]+$/u;
  var temDesenho = /[\p{Extended_Pictographic}\p{Regional_Indicator}⃣]/u;
  function soEmojis(texto) {
    var t = String(texto || "").trim();
    if (!t || t.length > 60 || !segmentador) return 0;
    var n = 0;
    var partes = Array.from(segmentador.segment(t));
    for (var i = 0; i < partes.length; i++) {
      var s = partes[i].segment;
      if (/^\s+$/.test(s)) continue;
      if (!grafemaEmoji.test(s) || !temDesenho.test(s)) return 0;
      if (++n > 3) return 0;
    }
    return n;
  }

  function mostrarProvisoria(texto, tipo, citada) {
    if (!caixa) return null;
    var vazio = caixa.querySelector(".chat-vazio");
    if (vazio) vazio.remove();
    var el = document.createElement("div");
    var emojis = tipo === "texto" ? soEmojis(texto) : 0;
    el.className = "msg minha enviando tipo-" + tipo + (emojis ? " so-emoji emojis-" + emojis : "");
    var balao = document.createElement("div");
    balao.className = "msg-balao";
    if (citada) {
      var cit = document.createElement("div");
      cit.className = "msg-citacao";
      var quem = document.createElement("b"); quem.textContent = citada.autor;
      var trecho = document.createElement("span"); trecho.textContent = citada.resumo;
      cit.appendChild(quem); cit.appendChild(trecho);
      balao.appendChild(cit);
    }
    var corpo = document.createElement("div");
    corpo.className = tipo === "figurinha" ? "msg-figurinha" : "msg-texto";
    if (tipo === "figurinha") corpo.textContent = texto;
    else texto.split(/\n{2,}/).forEach(function (par) {
      var p = document.createElement("p");
      par.split("\n").forEach(function (linha, i) {
        if (i) p.appendChild(document.createElement("br"));
        p.appendChild(document.createTextNode(linha));
      });
      corpo.appendChild(p);
    });
    var hora = document.createElement("time");
    hora.className = "msg-hora";
    hora.textContent = "enviando…";
    balao.appendChild(corpo);
    balao.appendChild(hora);
    var wrap = document.createElement("div");
    wrap.className = "msg-corpo";
    wrap.appendChild(balao);
    el.appendChild(wrap);
    el.classList.add("chegando");
    caixa.appendChild(el);
    rolarAoFim();
    return el;
  }

  function enviar(textoDado, tipo) {
    var texto = textoDado !== undefined ? textoDado : campo.value.trim();
    tipo = tipo || "texto";
    if (!texto || botao.disabled) return;
    botao.disabled = true;
    // O aviao decola; a figurinha voa do seletor ate o balao.
    botao.classList.remove("voando");
    void botao.offsetWidth;
    botao.classList.add("voando");
    if (tipo === "figurinha") voar(texto, form.querySelector('[data-abrir="figurinhas"]'), true);
    if (tipo === "texto") { campo.value = ""; ajustar(); }
    var citada = respondeA && respondeA.value ? { id: respondeA.value, autor: barraResposta.querySelector("[data-respondendo-autor]").textContent, resumo: barraResposta.querySelector("[data-respondendo-resumo]").textContent } : null;
    var provisoria = mostrarProvisoria(texto, tipo, citada);
    var corpo = new URLSearchParams();
    corpo.set("texto", texto);
    corpo.set("tipo", tipo);
    if (citada) { corpo.set("responde_a", citada.id); cancelarResposta(); }
    post(form.getAttribute("action"), corpo)
      .then(function (r) {
        if (r.status === 401) { window.location.reload(); return; }
        if (!r.ok) throw new Error(String(r.status));
        if (window.centralZenSom) window.centralZenSom("enviada");
        conferir();
        window.setTimeout(function () {
          if (provisoria && provisoria.parentNode) {
            provisoria.classList.remove("enviando");
            var h = provisoria.querySelector(".msg-hora");
            if (h) h.textContent = "enviada";
          }
        }, 1500);
      })
      .catch(function () {
        if (provisoria) provisoria.remove();
        if (tipo === "texto") { campo.value = texto; ajustar(); }
        if (citada) { var original = document.getElementById("msg-" + citada.id); if (original) responderA(original); }
        avisar("Não deu para enviar. Confira a conexão e tente de novo.");
      })
      .then(function () {
        botao.disabled = false;
        campo.focus();
      });
  }

  form.addEventListener("submit", function (evento) {
    evento.preventDefault();
    enviar();
  });
  campo.addEventListener("keydown", function (evento) {
    if (evento.key === "Enter" && !evento.shiftKey && !evento.isComposing) {
      evento.preventDefault();
      enviar();
    }
  });
  if (window.matchMedia("(min-width: 901px)").matches) campo.focus();
})();
