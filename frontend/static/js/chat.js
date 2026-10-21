// O Chat (22/10/2026): manda a mensagem sem recarregar, limpa o campo e mantém
// a conversa rolada até a última mensagem — também quando o tempo real traz
// mensagens novas (tempo-real.js troca o bloco e dispara vivo:depois).
// Sem este arquivo, o formulário envia do jeito comum e a página volta aqui.
(function () {
  "use strict";

  var raiz = document.querySelector("[data-chat]");
  if (!raiz) return;
  var caixa = raiz.querySelector("[data-chat-mensagens]");
  var form = raiz.querySelector("[data-chat-form]");

  function rolarAoFim() {
    if (caixa) caixa.scrollTop = caixa.scrollHeight;
  }
  rolarAoFim();
  if (caixa) caixa.addEventListener("vivo:depois", rolarAoFim);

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

  function enviar() {
    var texto = campo.value.trim();
    if (!texto || botao.disabled) return;
    botao.disabled = true;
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
        campo.value = "";
        ajustar();
        // A mensagem chega pelo tempo real; conferir agora deixa a tela sem espera.
        if (caixa) caixa.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
      })
      .catch(function () {
        form.submit(); // o caminho sem JavaScript: a pagina volta com a conversa inteira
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
    if (evento.key === "Enter" && !evento.shiftKey) {
      evento.preventDefault();
      enviar();
    }
  });
  campo.focus();
})();
