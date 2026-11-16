/* Zen Plus — as ações escritas direto na tela (sem sair dela).

   Vale para qualquer formulário com data-envio-vivo="<chave>": o
   "+ Adicionar cartão" de cada lista, a nova lista do quadro, o comentário e
   o item do checklist do cartão. Três coisas moram aqui:

     1. Abriu um <details> que tem campo de texto dentro? O cursor já vai para
        ele: clicou em "+ Adicionar cartão", já está escrevendo.
     2. Enter envia. Numa <textarea>, Enter salva e Shift+Enter quebra a linha.
        Em <input>, o navegador já envia; aqui só se cuida do que vem depois.
        Esc fecha a caixa e devolve o foco ao botão que a abriu.
     3. O envio é de fundo (fetch). Salvou? O campo limpa e fica aberto, com o
        cursor dentro, pronto para o próximo. O quadro se atualiza pelo tempo
        real (tempo-real.js), que não troca HTML embaixo de quem tem o foco:
        por isso o foco sai por um instante e, assim que o bloco volta
        (vivo:depois), a caixa com a mesma chave é reaberta e focada.

   O servidor responde de dois jeitos, e os dois são aceitos: 204 (ou 422 com
   {erro} para recusar) nas rotas do cartão; redirecionamento ao salvar e a
   página do formulário (200, sem redirecionar) quando algo está inválido nas
   rotas de página. Nesse último caso, e sem rede, o formulário é enviado do
   jeito comum, e a tela do servidor mostra o que faltou.

   Sem este arquivo tudo continua funcionando: o <details> abre no clique, o
   botão envia e a página recarrega.

   Botão direito do mouse: o gancho fica em menu-contexto.js. Este arquivo não
   mexe nele.
*/
(function () {
  "use strict";

  var CAMPO = "textarea, input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=checkbox]):not([type=radio])";
  var reabrir = null; // a chave do formulário a reabrir quando o bloco voltar do servidor

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  function aviso(texto) {
    var t = document.createElement("div");
    t.className = "toast";
    t.setAttribute("role", "status");
    t.textContent = texto;
    document.body.appendChild(t);
    window.setTimeout(function () { t.remove(); }, 4200);
  }

  // O campo em que se escreve: pula o que vem preenchido (data-manter, ex.: o nome do checklist).
  function primeiroCampo(raiz) {
    if (!raiz) return null;
    var campos = raiz.querySelectorAll(CAMPO);
    for (var i = 0; i < campos.length; i++) {
      if (!campos[i].hasAttribute("data-manter")) return campos[i];
    }
    return campos[0] || null;
  }

  function focar(campo) {
    if (!campo) return;
    campo.focus({ preventScroll: false });
    if (typeof campo.setSelectionRange === "function" && /^(text|search|url|tel|email|textarea)$/i.test(campo.type)) {
      var fim = campo.value.length;
      try { campo.setSelectionRange(fim, fim); } catch (e) { /* tipo sem seleção */ }
    }
  }

  /* ---------------------------------------------- 1. abriu, já escreve */

  // "toggle" não sobe pela árvore: na captura ele passa pelo document.
  document.addEventListener("toggle", function (evento) {
    var details = evento.target;
    if (!(details instanceof HTMLDetailsElement) || !details.open) return;
    if (details.querySelector("[data-envio-vivo]") === null && !details.matches("[data-abrir-escrevendo]")) return;
    focar(primeiroCampo(details));
  }, true);

  /* ---------------------------------------------- 2. Enter envia, Esc fecha */

  document.addEventListener("keydown", function (evento) {
    var alvo = evento.target;
    if (!(alvo instanceof Element)) return;
    var form = alvo.closest("form[data-envio-vivo]");
    if (!form) return;

    if (evento.key === "Escape") {
      var details = form.closest("details");
      if (details) {
        evento.preventDefault();
        details.open = false;
        var summary = details.querySelector("summary");
        if (summary) summary.focus();
      } else {
        alvo.blur();
      }
      return;
    }

    if (evento.key !== "Enter" || evento.shiftKey || evento.isComposing || evento.altKey) return;
    if (alvo.matches("textarea")) {
      // Ctrl/Cmd+Enter também envia, para quem já tem esse costume.
      evento.preventDefault();
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    }
    // Em <input>, o navegador envia sozinho e cai no "submit" abaixo.
  });

  /* ---------------------------------------------- 3. envio de fundo */

  document.addEventListener("submit", function (evento) {
    var form = evento.target;
    if (!(form instanceof HTMLFormElement) || !form.hasAttribute("data-envio-vivo")) return;
    if (form.hasAttribute("data-enviando-comum")) return; // é o envio comum, de reserva
    if (!window.fetch || !window.FormData || !window.URLSearchParams) return;
    evento.preventDefault();
    enviar(form);
  });

  function enviar(form) {
    if (form.hasAttribute("data-enviando")) return;
    form.setAttribute("data-enviando", "");
    var chave = form.getAttribute("data-envio-vivo");
    var botao = form.querySelector('button[type="submit"], button:not([type])');
    if (botao) botao.disabled = true;

    var corpo = new URLSearchParams();
    new FormData(form).forEach(function (valor, nome) {
      if (typeof valor === "string") corpo.append(nome, valor);
    });

    fetch(form.getAttribute("action") || window.location.href, {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf(), "Content-Type": "application/x-www-form-urlencoded" },
      body: corpo.toString(),
      signal: window.AbortSignal && AbortSignal.timeout ? AbortSignal.timeout(15000) : undefined,
    })
      .then(function (resposta) {
        if (resposta.status === 401) { window.location.reload(); return; }
        if (resposta.status === 422) {
          return resposta.json().catch(function () { return {}; }).then(function (dados) {
            aviso(dados && dados.erro ? dados.erro : "Não deu para salvar. Confira o que foi escrito.");
            liberar(form, botao);
          });
        }
        // Página de formulário sem redirecionar = algo inválido: o servidor explica melhor.
        if (!resposta.ok || (resposta.status === 200 && !resposta.redirected && /text\/html/.test(resposta.headers.get("content-type") || ""))) {
          return envioComum(form);
        }
        salvo(form, chave, botao);
      })
      .catch(function () {
        envioComum(form);
      });
  }

  function envioComum(form) {
    form.removeAttribute("data-enviando");
    form.setAttribute("data-enviando-comum", "");
    var botao = form.querySelector('button[type="submit"], button:not([type])');
    if (botao) botao.disabled = false;
    if (typeof form.requestSubmit === "function") form.requestSubmit();
    else form.submit();
  }

  function liberar(form, botao) {
    form.removeAttribute("data-enviando");
    if (botao) botao.disabled = false;
    focar(primeiroCampo(form));
  }

  function salvo(form, chave, botao) {
    // Limpa só o que a pessoa digita; o que vem preenchido (lista, prioridade, nome do checklist) fica.
    Array.prototype.forEach.call(form.querySelectorAll(CAMPO), function (campo) {
      if (campo.hasAttribute("data-manter")) return;
      campo.value = "";
    });
    liberar(form, botao);
    reabrir = chave;
    // O foco sai por um instante: é isso que deixa o tempo real trocar o bloco.
    var bloco = form.closest("[data-vivo]");
    if (bloco && document.activeElement && bloco.contains(document.activeElement)) document.activeElement.blur();
    if (bloco) {
      bloco.dispatchEvent(new CustomEvent("vivo:conferir", { bubbles: true }));
      // Sem tempo real nesta tela (ou o bloco não voltou), ninguém reabre: devolve o foco já.
      window.setTimeout(function () {
        if (reabrir === chave && form.isConnected) {
          reabrir = null;
          focar(primeiroCampo(form));
        }
      }, 1500);
    } else {
      reabrir = null;
      focar(primeiroCampo(form));
    }
  }

  // O bloco voltou do servidor com o cartão novo: reabre a caixa de mesma chave e foca.
  Array.prototype.forEach.call(document.querySelectorAll("[data-vivo]"), function (bloco) {
    bloco.addEventListener("vivo:depois", function () {
      if (!reabrir) return;
      var chave = reabrir;
      reabrir = null;
      var form = null;
      Array.prototype.some.call(bloco.querySelectorAll("form[data-envio-vivo]"), function (f) {
        if (f.getAttribute("data-envio-vivo") === chave) { form = f; return true; }
        return false;
      });
      if (!form) return;
      var details = form.closest("details");
      if (details && !details.open) details.open = true; // o "toggle" acima foca
      else focar(primeiroCampo(form));
    });
  });
})();
