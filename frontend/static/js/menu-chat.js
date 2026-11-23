/* Zen Plus — o botão direito no Chat (20/11/2026).

     conversa   A linha da lista de conversas: Abrir, Abrir em nova aba e as
                mesmas opções do menu ⋯ dela (fixar, arquivar, ver perfil,
                apagar ou limpar).
     mensagem   O balão: a fileira de reações, Copiar texto, abrir o anexo
                (imagem, arquivo, demanda ou trabalho) e Apagar mensagem.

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
    if ((texto || anexo) && itens.length) itens.push("-");
    if (texto && navigator.clipboard && navigator.clipboard.writeText) {
      itens.push({ rotulo: "Copiar texto", acao: function () { navigator.clipboard.writeText(texto.innerText.trim()).catch(function () {}); } });
    }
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
})();
