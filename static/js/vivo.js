/* Central de Marketing — atualizacao sem recarregar a pagina.

   Duas coisas moram aqui, e nenhuma delas precisa de WebSocket:

     1. Blocos que se recarregam sozinhos.
        Qualquer elemento com data-vivo e data-vivo-url busca esse endereco
        de tempos em tempos e troca o proprio conteudo pelo que voltar.

     2. Aviso de quem mais esta editando.
        A tela de formulario bate ponto no servidor e mostra quem mais esta
        com o mesmo registro aberto.

   Regras que valem para as duas:
     - com a aba em segundo plano, nada roda: ninguem esta olhando;
     - erro de rede nao quebra a tela nem enche o console — o intervalo so
       aumenta ate a coisa voltar;
     - nada se desenha por cima de campo que a pessoa esta preenchendo.
*/
(function () {
  "use strict";

  var SEGUNDOS = 12;        // entre uma olhada e outra nos blocos
  var PONTO = 30;           // entre uma batida de ponto e outra
  var TETO_ESPERA = 5 * 60; // quando a rede cai, nao passa disso

  /* O cookie de CSRF, que o Django exige em todo POST. */
  function csrf() {
    var achado = document.cookie.split("; ").find(function (c) {
      return c.indexOf("csrftoken=") === 0;
    });
    return achado ? achado.slice("csrftoken=".length) : "";
  }

  function visivel() {
    return document.visibilityState !== "hidden";
  }

  /* -------------------------------------------------- blocos que se atualizam */

  function ligarBloco(elemento) {
    var url = elemento.getAttribute("data-vivo-url");
    if (!url) return;

    var espera = SEGUNDOS;
    var parado = false;

    function proxima() {
      window.setTimeout(rodar, espera * 1000);
    }

    function rodar() {
      if (parado) return;

      // Aba em segundo plano: nao gasta requisicao com quem nao esta olhando.
      if (!visivel()) return proxima();

      // Se a pessoa esta com o foco dentro do bloco (um link, um botao),
      // trocar o HTML embaixo dela tiraria o foco no meio da acao.
      if (elemento.contains(document.activeElement)) return proxima();

      fetch(url, {
        headers: { "X-Requested-With": "fetch" },
        credentials: "same-origin",
      })
        .then(function (resposta) {
          if (!resposta.ok) throw new Error(resposta.status);
          return resposta.text();
        })
        .then(function (html) {
          // So mexe no DOM se algo realmente mudou. Sem isto, a cada doze
          // segundos o navegador refaria o bloco inteiro a toa — e qualquer
          // texto que a pessoa tivesse selecionado ali sumiria.
          if (html.trim() !== elemento.innerHTML.trim()) {
            elemento.innerHTML = html;
          }
          espera = SEGUNDOS;
          proxima();
        })
        .catch(function () {
          // Rede caiu, servidor reiniciando, sessao expirada: espera o dobro
          // ate um teto. Quando voltar, o primeiro acerto zera de novo.
          espera = Math.min(espera * 2, TETO_ESPERA);
          proxima();
        });
    }

    proxima();

    // Voltou para a aba depois de um tempo fora? Atualiza na hora, em vez de
    // mostrar dado velho ate o proximo ciclo.
    document.addEventListener("visibilitychange", function () {
      if (visivel() && !parado) {
        espera = SEGUNDOS;
        rodar();
      }
    });
  }

  /* ------------------------------------------------- quem mais esta editando */

  function ligarPresenca(aviso) {
    var tipo = aviso.getAttribute("data-presenca-tipo");
    var id = aviso.getAttribute("data-presenca-id");
    var url = aviso.getAttribute("data-presenca-url");
    var saida = aviso.getAttribute("data-presenca-saida");
    if (!tipo || !id || !url) return;

    var nomes = aviso.querySelector("b");

    function corpo() {
      var dados = new URLSearchParams();
      dados.set("tipo", tipo);
      dados.set("id", id);
      return dados;
    }

    function mostrar(outros) {
      if (!outros || !outros.length) {
        aviso.hidden = true;
        return;
      }
      var texto =
        outros.length === 1
          ? outros[0]
          : outros.slice(0, -1).join(", ") + " e " + outros[outros.length - 1];
      if (nomes) nomes.textContent = texto;
      aviso.hidden = false;
    }

    function bater() {
      if (!visivel()) return;
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-CSRFToken": csrf(),
        },
        credentials: "same-origin",
        body: corpo(),
      })
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (dados) {
          if (dados) mostrar(dados.outros);
        })
        .catch(function () {
          /* silencio: o aviso e um extra, nao pode atrapalhar quem preenche */
        });
    }

    bater();
    window.setInterval(bater, PONTO * 1000);

    // Ao fechar a aba, avisa que saiu — assim o colega para de ver o aviso
    // na hora, em vez de esperar o registro expirar sozinho. sendBeacon e o
    // unico jeito de mandar algo durante o fechamento sem ser cancelado.
    if (saida && navigator.sendBeacon) {
      window.addEventListener("pagehide", function () {
        var dados = corpo();
        dados.set("csrfmiddlewaretoken", csrf());
        navigator.sendBeacon(saida, dados);
      });
    }
  }

  /* ------------------------------------------------------------------ inicio */

  document.querySelectorAll("[data-vivo]").forEach(ligarBloco);
  document.querySelectorAll("[data-presenca]").forEach(ligarPresenca);
})();
