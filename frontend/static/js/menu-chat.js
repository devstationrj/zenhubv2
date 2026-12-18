/* Zen Plus — o botão direito no Chat (20/11/2026).

     conversa   A linha da lista de conversas: Abrir, Abrir em nova aba e as
                mesmas opções do menu ⋯ dela (fixar, arquivar, ver perfil,
                apagar ou limpar).
     mensagem   O balão, como no WhatsApp: a fileira de reações, Responder,
                Copiar, Criar demanda, abrir o anexo (imagem, arquivo, demanda
                ou trabalho) e Apagar. Abre também pelo ⌄ do balão (chat.js) e,
                no celular, segurando o dedo na mensagem.

   O menu só aciona o que já está na tela: os formulários do ⋯ e o botão de
   apagar que o servidor mandou para quem pode. Apagar a mensagem passa pela
   pergunta de sempre (chat.js); apagar a conversa abre a página de confirmação.
   Com texto selecionado no balão, o menu do navegador aparece (para copiar o
   trecho), e dentro do campo de escrever também.
*/
(function () {
  "use strict";
  if (!window.ZenMenu) return;
  var enviar = window.ZenMenu.enviar;

  // As mesmas reações rápidas do chat.js.
  var REACOES = "👍 ❤️ 😂 🎉 👀 ✅".split(" ").map(function (e) { return { valor: e, texto: e, rotulo: e }; });

  window.ZenMenu.registrar("conversa", function (linha) {
    var abrir = linha.dataset.menuAbrir;
    var itens = [];
    if (abrir) {
      itens.push({ rotulo: "Abrir", acao: abrir });
      itens.push({ rotulo: "Abrir em nova aba", acao: function () { window.open(abrir, "_blank", "noopener"); } });
    }
    // As opções do ⋯ da linha, na mesma ordem. Apagar/limpar fica de fora deste espelho:
    // é um botão que o React assume (acoes.jsx) e troca de lugar; entra abaixo, pelo
    // endereço que o servidor pôs na linha, e abre a página de confirmação.
    var opcoes = linha.querySelectorAll(".chat-item-menu-itens > form:not([data-acao]), .chat-item-menu-itens > a:not([data-acao])");
    if (itens.length && opcoes.length) itens.push("-");
    Array.prototype.forEach.call(opcoes, function (opcao) {
      if (opcao.tagName === "A") {
        itens.push({ rotulo: opcao.textContent.trim(), acao: opcao.getAttribute("href") });
        return;
      }
      var botao = opcao.querySelector("button");
      if (!botao) return;
      itens.push({
        rotulo: botao.textContent.trim(),
        acao: function () { if (opcao.requestSubmit) opcao.requestSubmit(botao); else botao.click(); },
      });
    });
    if (linha.dataset.menuApagar) {
      itens.push("-");
      itens.push({ rotulo: (linha.dataset.menuApagarRotulo || "Apagar conversa") + "…", acao: linha.dataset.menuApagar, perigoso: true });
    }
    return itens;
  });

  /* Há texto selecionado dentro deste balão? Então a pessoa quer o "copiar" do navegador. */
  function temSelecao(msg) {
    var s = window.getSelection ? window.getSelection() : null;
    if (!s || s.isCollapsed || !String(s).trim()) return false;
    return msg.contains(s.anchorNode) || msg.contains(s.focusNode);
  }

  /* Copiar: a área de transferência moderna só existe em HTTPS (ou localhost); fora
     dela (homologação por IP, rede interna) cai no jeito antigo, que funciona em todos. */
  function avisar(texto) {
    var aviso = document.createElement("div");
    aviso.className = "toast"; aviso.setAttribute("role", "status"); aviso.textContent = texto;
    document.body.appendChild(aviso);
    window.setTimeout(function () { aviso.remove(); }, 2400);
  }
  function copiarAntigo(texto) {
    var campo = document.createElement("textarea");
    campo.value = texto;
    campo.setAttribute("readonly", "");
    campo.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
    document.body.appendChild(campo);
    campo.select();
    var ok = false;
    try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
    campo.remove();
    avisar(ok ? "Mensagem copiada." : "Não deu para copiar. Selecione o texto e use Ctrl+C.");
  }
  function copiar(texto) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(texto).then(function () { avisar("Mensagem copiada."); }, function () { copiarAntigo(texto); });
    } else copiarAntigo(texto);
  }

  window.ZenMenu.registrar("mensagem", function (msg) {
    if (temSelecao(msg)) return [];
    var d = msg.dataset;
    var itens = [];
    if (d.menuReagir) {
      itens.push({
        rotulo: "Reagir",
        cores: REACOES,
        atual: "",
        aoEscolher: function (emoji) { enviar(d.menuReagir, { emoji: emoji }, msg); },
      });
    }
    var texto = msg.querySelector(".msg-texto, .msg-figurinha");
    var anexo = msg.querySelector("a.msg-imagem, a.msg-arquivo, a.msg-cartao");
    if (itens.length) itens.push("-");
    if (window.zenChatResponder && !msg.classList.contains("enviando")) {
      itens.push({ rotulo: "Responder", acao: function () { window.zenChatResponder(msg); } });
    }
    if (texto) {
      itens.push({ rotulo: "Copiar", acao: function () { copiar(texto.innerText.trim()); } });
    }
    var demanda = msg.querySelector("a[data-criar-demanda]");
    if (demanda) itens.push({ rotulo: "Criar demanda", acao: demanda.getAttribute("href") });
    if (anexo) {
      var destino = anexo.getAttribute("href");
      var rotulo = anexo.classList.contains("msg-imagem") ? "Abrir imagem" : anexo.classList.contains("msg-arquivo") ? "Baixar arquivo" : "Abrir";
      if (anexo.classList.contains("msg-arquivo")) itens.push({ rotulo: rotulo, acao: function () { anexo.click(); } });
      else itens.push({ rotulo: rotulo, acao: function () { window.open(destino, "_blank", "noopener"); } });
    }
    var apagar = msg.querySelector("form[data-apagar-mensagem]");
    if (apagar) {
      itens.push("-");
      itens.push({
        rotulo: "Apagar mensagem…",
        perigoso: true,
        acao: function () { if (apagar.requestSubmit) apagar.requestSubmit(); else apagar.querySelector("button").click(); },
      });
    }
    return itens;
  });

  /* Celular: segurar o dedo na mensagem abre o menu (como no WhatsApp). O texto do balão
     não é selecionável no toque (CSS), então o "Copiar" do menu copia a mensagem inteira. */
  var toque = null, abertoPorToque = 0, engolirClique = false;
  function soltarToque() { if (toque) { window.clearTimeout(toque.relogio); toque = null; } }
  document.addEventListener("pointerdown", function (ev) {
    soltarToque();
    if (ev.pointerType === "mouse" || !(ev.target instanceof Element)) return;
    var msg = ev.target.closest('.msg[data-menu-contexto="mensagem"]');
    if (!msg || ev.target.closest("button, input, textarea, video, .msg-reacoes, .msg-acoes")) return;
    var x = ev.clientX, y = ev.clientY;
    toque = { id: ev.pointerId, x: x, y: y, relogio: window.setTimeout(function () {
      toque = null;
      if (!window.ZenMenu.abrirEm(msg, x, y)) return;
      abertoPorToque = Date.now();
      engolirClique = true;
      msg.classList.add("segurada");
      window.setTimeout(function () { msg.classList.remove("segurada"); }, 260);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 450) };
  }, true);
  document.addEventListener("pointermove", function (ev) {
    if (toque && toque.id === ev.pointerId && Math.hypot(ev.clientX - toque.x, ev.clientY - toque.y) > 10) soltarToque();
  }, true);
  ["pointerup", "pointercancel"].forEach(function (nome) { document.addEventListener(nome, soltarToque, true); });
  // O Android ainda dispara o menu nativo no mesmo toque longo: o nosso já está aberto.
  document.addEventListener("contextmenu", function (ev) {
    if (Date.now() - abertoPorToque < 1200 && ev.target instanceof Element && ev.target.closest(".msg")) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);
  // Levantar o dedo não pode abrir a imagem ou o link que estava embaixo dele.
  document.addEventListener("click", function (ev) {
    if (!engolirClique) return;
    engolirClique = false;
    if (Date.now() - abertoPorToque < 1500 && ev.target instanceof Element && ev.target.closest(".msg")) { ev.preventDefault(); ev.stopImmediatePropagation(); }
  }, true);
})();
