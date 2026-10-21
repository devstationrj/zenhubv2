// O Chat (22/10/2026). Quatro coisas:
//   - Enter envia (Shift+Enter quebra a linha), sem recarregar; a mensagem aparece
//     na hora, apagada, e firma quando o servidor confirma (o tempo real traz o
//     bloco de verdade; tempo-real.js dispara vivo:depois ao trocar);
//   - a conversa fica rolada até a última mensagem;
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

  /* ---------------------------------------------------------- rolagem */
  function rolarAoFim() {
    if (caixa) caixa.scrollTop = caixa.scrollHeight;
  }
  rolarAoFim();
  if (caixa) caixa.addEventListener("vivo:depois", rolarAoFim);

  /* ------------------------------------------------- lista no celular */
  raiz.addEventListener("click", function (evento) {
    var alvo = evento.target instanceof Element ? evento.target : null;
    if (alvo && alvo.closest("[data-chat-abrir-lista]")) {
      raiz.classList.toggle("mostrar-lista");
      if (raiz.classList.contains("mostrar-lista")) lista.scrollTop = 0;
    }
  });

  /* --------------------------------------------- busca de contatos */
  // A lista é trocada pelo tempo real: a busca vale por delegação, e o texto
  // digitado é reaplicado quando o bloco volta.
  var buscaAtual = "";
  function filtrar() {
    var termo = buscaAtual.trim().toLowerCase();
    var formularios = raiz.querySelectorAll("[data-chat-contatos] form[data-nome]");
    var algum = false;
    Array.prototype.forEach.call(formularios, function (f) {
      var bate = !termo || f.getAttribute("data-nome").indexOf(termo) >= 0;
      f.hidden = !bate;
      if (bate) algum = true;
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
  if (lista) {
    lista.addEventListener("vivo:depois", function () {
      var campo = raiz.querySelector("[data-chat-busca]");
      var detalhes = raiz.querySelector("[data-chat-contatos]");
      if (campo && buscaAtual) { campo.value = buscaAtual; if (detalhes) detalhes.open = true; }
      filtrar();
    });
    // Abriu "Conversar com alguém": o cursor já vai para a busca.
    lista.addEventListener("toggle", function (evento) {
      var d = evento.target;
      if (d instanceof HTMLDetailsElement && d.open) {
        var campo = d.querySelector("[data-chat-busca]");
        if (campo) campo.focus();
      }
    }, true);
  }

  /* ------------------------------------------------------- escrever */
  if (!form) return;
  var campo = form.querySelector("textarea");
  var botao = form.querySelector("button[type=submit]");

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : (form.querySelector('[name="_csrf"]') || {}).value || "";
  }

  // O campo cresce com o texto, até umas seis linhas.
  function ajustar() {
    campo.style.height = "auto";
    campo.style.height = Math.min(campo.scrollHeight, 160) + "px";
  }
  campo.addEventListener("input", ajustar);

  // A mensagem aparece na hora, apagada; quando o bloco de verdade chegar, ela some.
  function mostrarProvisoria(texto) {
    if (!caixa) return null;
    var vazio = caixa.querySelector(".chat-vazio");
    if (vazio) vazio.remove();
    var el = document.createElement("div");
    el.className = "msg minha enviando";
    var balao = document.createElement("div");
    balao.className = "msg-balao";
    var corpo = document.createElement("div");
    corpo.className = "msg-texto";
    texto.split(/\n{2,}/).forEach(function (par) {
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
    el.appendChild(balao);
    caixa.appendChild(el);
    rolarAoFim();
    return el;
  }

  function enviar() {
    var texto = campo.value.trim();
    if (!texto || botao.disabled) return;
    botao.disabled = true;
    campo.value = "";
    ajustar();
    var provisoria = mostrarProvisoria(texto);
    var corpo = new URLSearchParams();
    corpo.set("texto", texto);
    fetch(form.getAttribute("action"), {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf(), "Content-Type": "application/x-www-form-urlencoded" },
      body: corpo.toString(),
    })
      .then(function (r) {
        if (r.status === 401) { window.location.reload(); return; }
        if (!r.ok) throw new Error(String(r.status));
        // O bloco de verdade (com a mensagem gravada) vem pelo tempo real; pedir já tira a espera.
        if (caixa) {
          caixa.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
          // Se o bloco nao trocou (a conexao caiu), a provisoria firma sozinha.
          window.setTimeout(function () {
            if (provisoria && provisoria.parentNode) {
              provisoria.classList.remove("enviando");
              var h = provisoria.querySelector(".msg-hora");
              if (h) h.textContent = "enviada";
            }
          }, 1500);
        }
      })
      .catch(function () {
        if (provisoria) provisoria.remove();
        campo.value = texto; // nada se perde: o texto volta para o campo
        ajustar();
        window.alert("Não deu para enviar. Confira a conexão e tente de novo.");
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
  // Ao abrir no computador, o cursor já está no campo; no celular, só quando a pessoa tocar
  // (senão o teclado sobe por cima da conversa).
  if (window.matchMedia("(min-width: 901px)").matches) campo.focus();
})();
