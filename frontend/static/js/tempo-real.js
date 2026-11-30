/* Zen Plus — tempo real.

   Como funciona:
     1. A pagina abre UMA conexao com o servidor (/eventos/) dizendo quais
        assuntos acompanha (agenda, quadro:12, canais...).
     2. Quando alguem muda algo, o servidor empurra um recado curto pela
        conexao — na hora, sem ninguem perguntar.
     3. A pagina pede de novo a propria URL com ?parcial=<bloco> e troca so
        aquele pedaco de HTML. O pedaco sempre reflete os mesmos filtros da URL.

   Tres coisas moram aqui:
     - blocos:   qualquer elemento com data-vivo, data-vivo-url e
                 data-vivo-assunto se atualiza sozinho; um elemento com
                 data-vivo-ouvir so ESCUTA esses assuntos (o aviso e o evento
                 vivo:mudou chegam, mas nada e recarregado);
     - presenca: a tela de edicao mostra "fulano tambem esta com esta tela
                 aberta" — e o aviso some no instante em que ele fecha a aba;
     - canais:   o botao "Atualizar agora" e os avisos da busca nas plataformas.

   Regras que valem para tudo:
     - nada e trocado embaixo de quem esta com o foco dentro do bloco;
     - aba em segundo plano nao gasta requisicao (atualiza ao voltar);
     - queda de rede nao quebra a tela: a conexao reconecta sozinha e, ao
       voltar, os blocos sao conferidos de novo;
     - uma revisao a cada minuto cobre o caso de algum proxy segurar os avisos.
*/
(function () {
  "use strict";

  var REVISAO_MS = 60 * 1000;   // rede de seguranca, nao o mecanismo principal
  var AGRUPAR_MS = 120;         // varios avisos juntos viram uma busca so

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  function visivel() {
    return document.visibilityState !== "hidden";
  }

  function lerJson(texto) {
    try {
      return JSON.parse(texto);
    } catch (e) {
      return {};
    }
  }

  // Uma falha de rede ou reinício não é prova de logout. Só recarrega após
  // confirmar que a sessão deixou de valer ou que a conta mudou.
  var verificandoSessao = null;
  function conferirSessao() {
    if (verificandoSessao) return verificandoSessao;
    verificandoSessao = fetch("/sessao/status/", {
      credentials: "same-origin", cache: "no-store",
      headers: { "X-Requested-With": "fetch", "Accept": "application/json" }
    }).then(async function (r) {
      if (r.status === 401 || r.status === 403) { window.location.reload(); return false; }
      if (!r.ok) return null;
      var dados = await r.json();
      var conta = (document.querySelector('meta[name="usuario-id"]') || {}).content;
      if (dados.ok === true && conta && String(dados.conta) !== String(conta)) {
        window.location.reload(); return false;
      }
      return dados.ok === true ? true : null;
    }).catch(function () { return null; }).finally(function () { verificandoSessao = null; });
    return verificandoSessao;
  }

  /* ---------------------------------------------------------------- blocos */

  var blocos = Array.prototype.map.call(document.querySelectorAll("[data-vivo]"), function (el) {
    return {
      el: el,
      url: el.getAttribute("data-vivo-url"),
      assuntos: (el.getAttribute("data-vivo-assunto") || "").split(/\s+/).filter(Boolean),
      ultimo: null,      // o ultimo HTML recebido (nao o innerHTML: o navegador o reescreve)
      buscando: false,
      pendente: false,
      timer: null,
    };
  }).filter(function (b) {
    return b.url;
  });

  function focoDentro(bloco) {
    var ativo = document.activeElement;
    return ativo && ativo !== document.body && bloco.el.contains(ativo);
  }
  // Alguem esta arrastando um cartao deste bloco (quadro.js): trocar o HTML
  // agora arrancaria o cartao da mao da pessoa.
  function ocupado(bloco) {
    return focoDentro(bloco) || bloco.el.hasAttribute("data-segurar");
  }

  function buscar(bloco) {
    bloco.timer = null;

    // Nao troca o HTML embaixo de quem esta usando o bloco, nem gasta busca com
    // a aba escondida: fica pendente e roda quando der.
    if (!visivel() || ocupado(bloco)) {
      bloco.pendente = true;
      return;
    }
    if (bloco.buscando) {
      bloco.pendente = true;
      return;
    }

    bloco.buscando = true;
    fetch(bloco.url, {
      headers: { "X-Requested-With": "fetch" },
      credentials: "same-origin",
      cache: "no-store",
    })
      .then(function (resposta) {
        if (resposta.status === 401) {
          conferirSessao();
          return null;
        }
        if (!resposta.ok) throw new Error(String(resposta.status));
        return resposta.text();
      })
      .then(function (html) {
        // So mexe no DOM se o servidor mandou algo diferente do que ja mostrou.
        // Arrastar pode ter comecado durante a busca: guarda para depois.
        if (html !== null && bloco.el.hasAttribute("data-segurar")) {
          bloco.pendente = true;
          return;
        }
        if (html !== null && html !== bloco.ultimo) {
          bloco.ultimo = html;
          // vivo:antes / vivo:depois deixam o quadro.js animar os cartoes que mudaram de lugar.
          bloco.el.dispatchEvent(new CustomEvent("vivo:antes"));
          bloco.el.innerHTML = html;
          bloco.el.dispatchEvent(new CustomEvent("vivo:depois"));
        }
      })
      .catch(function () {
        /* rede caiu: a conexao de eventos reconecta e confere de novo */
      })
      .then(function () {
        bloco.buscando = false;
        if (bloco.pendente) {
          bloco.pendente = false;
          agendar(bloco);
        }
      });
  }

  function agendar(bloco) {
    if (bloco.timer) return;
    bloco.timer = window.setTimeout(function () {
      buscar(bloco);
    }, AGRUPAR_MS);
  }

  function conferirTodos() {
    blocos.forEach(agendar);
  }

  // Saiu do bloco (fechou o campo, largou o link, soltou o cartao): se algo
  // mudou enquanto isso, atualiza.
  function liberarPendentes() {
    window.setTimeout(function () {
      blocos.forEach(function (b) {
        if (b.pendente && !ocupado(b)) {
          b.pendente = false;
          agendar(b);
        }
      });
    }, 0);
  }
  document.addEventListener("focusout", liberarPendentes);
  document.addEventListener("vivo:liberar", liberarPendentes);
  // "Confere este bloco agora" (ex.: o servidor recusou o cartao arrastado).
  document.addEventListener("vivo:conferir", function (evento) {
    blocos.forEach(function (b) {
      if (b.el === evento.target || b.el.contains(evento.target)) {
        b.ultimo = null;
        agendar(b);
      }
    });
  });

  /* -------------------------------------------------------------- avisos */

  function mostrarAvisos(avisos) {
    var caixa = document.querySelector("[data-coleta-aviso]");
    if (!caixa) return;
    while (caixa.firstChild) caixa.removeChild(caixa.firstChild);
    if (!avisos || !avisos.length) {
      caixa.hidden = true;
      return;
    }
    var algumRuim = false;
    avisos.forEach(function (aviso) {
      var p = document.createElement("p");
      p.textContent = aviso.texto;
      caixa.appendChild(p);
      if (aviso.ruim) algumRuim = true;
    });
    caixa.classList.toggle("ruim", algumRuim);
    caixa.hidden = false;
  }

  function mostrarPresenca(outros) {
    var aviso = document.querySelector("[data-presenca]");
    if (!aviso) return;
    if (!outros || !outros.length) {
      aviso.hidden = true;
      return;
    }
    var texto =
      outros.length === 1
        ? outros[0]
        : outros.slice(0, -1).join(", ") + " e " + outros[outros.length - 1];
    var nomes = aviso.querySelector("b");
    if (nomes) nomes.textContent = texto;
    aviso.hidden = false;
  }

  /* ---------------------------------------------------------------- canal */

  var assuntos = [];
  blocos.forEach(function (b) {
    b.assuntos.forEach(function (a) {
      if (assuntos.indexOf(a) < 0) assuntos.push(a);
    });
  });
  // Os assuntos so de escuta (data-vivo-ouvir): o aviso "Fulano: texto" de
  // mensagem nova em qualquer conversa minha (chat:<conta>), sem recarregar bloco.
  Array.prototype.forEach.call(document.querySelectorAll("[data-vivo-ouvir]"), function (el) {
    (el.getAttribute("data-vivo-ouvir") || "").split(/\s+/).filter(Boolean).forEach(function (a) {
      if (assuntos.indexOf(a) < 0) assuntos.push(a);
    });
  });
  var avisoDePresenca = document.querySelector("[data-presenca]");
  var chaveEditando = avisoDePresenca ? avisoDePresenca.getAttribute("data-presenca-chave") : null;

  var fonteAtual = null, reconectarTimer = null, atraso = 2000, saindo = false;
  function conectar() {
    if (!window.EventSource || saindo) return; // so a revisao de seguranca cobre este navegador

    var endereco = "/eventos/?assuntos=" + encodeURIComponent(assuntos.join(","));
    if (chaveEditando) endereco += "&editando=" + encodeURIComponent(chaveEditando);

    var fonte = new EventSource(endereco);
    fonteAtual = fonte;
    fonte.addEventListener("permissoes", function () {
      fonte.close();
      window.location.reload();
    });
    var jaAbriu = false;

    fonte.addEventListener("open", function () {
      // Reabriu depois de uma queda: pode ter perdido avisos, entao confere tudo.
      if (jaAbriu || atraso > 2000) conferirTodos();
      atraso = 2000;
      jaAbriu = true;
    });

    fonte.addEventListener("mudou", function (evento) {
      var dados = lerJson(evento.data);
      blocos.forEach(function (b) {
        if (b.assuntos.indexOf(dados.assunto) >= 0) agendar(b);
      });
      if (dados.assunto === "canais" && dados.avisos) mostrarAvisos(dados.avisos);
      if (dados.novidade) mostrarNovidade(dados.novidade, dados.assunto);
      // Quem mais quiser saber (o sino toca um som, static/js/topo.js) escuta este evento.
      document.dispatchEvent(new CustomEvent("vivo:mudou", { detail: { assunto: dados.assunto, novidade: dados.novidade || null, minha: Boolean(dados.novidade && String(dados.novidade.por) === meuId) } }));
    });

    // "Fulano esta digitando": passageiro, nao recarrega nada; o chat.js escuta.
    fonte.addEventListener("digitando", function (evento) {
      document.dispatchEvent(new CustomEvent("vivo:digitando", { detail: lerJson(evento.data) }));
    });

    fonte.addEventListener("presenca", function (evento) {
      mostrarPresenca(lerJson(evento.data).outros);
    });

    fonte.addEventListener("error", function () {
      // CONNECTING já reconecta sozinho; CLOSED também pode ser uma queda
      // temporária de proxy. Consulte a sessão antes de decidir o que fazer.
      if (fonte.readyState !== 2 || reconectarTimer || saindo) return;
      fonte.close();
      reconectarTimer = window.setTimeout(async function () {
        reconectarTimer = null;
        if (saindo || fonteAtual !== fonte) return;
        var estado = await conferirSessao();
        if (estado !== false && !saindo) {
          atraso = Math.min(atraso * 2, 60000);
          conectar();
        }
      }, atraso);
    });

  }
  window.addEventListener("pagehide", function () {
    saindo = true;
    fonteAtual?.close();
    window.clearTimeout(reconectarTimer);
    reconectarTimer = null;
  });
  window.addEventListener("pageshow", function (evento) {
    if (evento.persisted) {
      saindo = false;
      conferirSessao().then(function (estado) { if (estado !== false) conectar(); });
    }
  });

  // Conecta mesmo sem bloco para acompanhar: e a conexao aberta que faz a
  // pessoa constar como online na tela Equipe.
  conectar();

  window.setInterval(function () {
    if (visivel()) conferirTodos();
  }, REVISAO_MS);

  document.addEventListener("visibilitychange", function () {
    if (visivel()) conferirTodos();
  });

  /* ------------------------------------------- "fulano mexeu em tal coisa" */

  // O servidor manda a frase junto com o aviso de que algo mudou. Quem fez a
  // mudanca nao e avisado do que acabou de fazer; e a mesma novidade chega uma
  // vez por assunto acompanhado, entao so a primeira vira aviso na tela.
  var meuId = (document.querySelector('meta[name="usuario-id"]') || {}).content || "";
  var novidadesVistas = [];

  // Um bloco com data-vivo-silencio nao quer o aviso dos assuntos dele (a conversa
  // aberta do chat ja mostra a mensagem chegando).
  var silenciados = Array.prototype.map.call(document.querySelectorAll("[data-vivo-silencio]"), function (el) {
    return (el.getAttribute("data-vivo-assunto") || "").split(/\s+/);
  }).reduce(function (a, b) { return a.concat(b); }, []);

  function mostrarNovidade(novidade, assunto) {
    if (!novidade.texto || String(novidade.por) === meuId) return;
    if (assunto && silenciados.indexOf(assunto) >= 0) return;
    // A novidade pode pedir silencio por outro assunto (a mensagem que chega pelo
    // canal da conta, mas cuja conversa ja esta aberta nesta tela).
    if (novidade.silencio && silenciados.indexOf(novidade.silencio) >= 0) return;
    if (novidadesVistas.indexOf(novidade.id) >= 0) return;
    novidadesVistas.push(novidade.id);
    if (novidadesVistas.length > 50) novidadesVistas.shift();
    if (!visivel()) return; // aba escondida: ao voltar, a tela ja esta atualizada

    var lugar = document.querySelector(".avisos-vivos");
    if (!lugar) {
      lugar = document.createElement("div");
      lugar.className = "avisos-vivos";
      lugar.setAttribute("aria-live", "polite");
      document.body.appendChild(lugar);
    }
    while (lugar.children.length >= 3) lugar.removeChild(lugar.firstChild);

    var aviso = document.createElement("div");
    aviso.className = "aviso-vivo";
    aviso.setAttribute("role", "status");
    var texto = document.createElement("div");
    // Texto que veio de outra pessoa: sempre textContent, nunca innerHTML.
    texto.textContent = novidade.texto;
    var quando = document.createElement("small");
    quando.textContent = "agora mesmo";
    texto.appendChild(quando);
    var fechar = document.createElement("button");
    fechar.type = "button";
    fechar.setAttribute("aria-label", "Fechar aviso");
    fechar.textContent = "×";
    aviso.appendChild(texto);
    aviso.appendChild(fechar);
    lugar.appendChild(aviso);

    function sair() {
      aviso.classList.add("saindo");
      window.setTimeout(function () { if (aviso.parentNode) aviso.parentNode.removeChild(aviso); }, 320);
    }
    fechar.addEventListener("click", sair);
    window.setTimeout(sair, 6000);
  }

  /* --------------------------------------------------- "Atualizar agora" */

  var botao = document.querySelector("[data-atualizar-canais]");
  if (botao) {
    botao.addEventListener("click", function () {
      var rotulo = botao.textContent;
      botao.disabled = true;
      botao.textContent = "Buscando...";

      var corpo = new URLSearchParams();
      corpo.set("forcar", "1");

      fetch(botao.getAttribute("data-atualizar-canais"), {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "X-CSRF-Token": csrf(),
          "X-Requested-With": "fetch",
        },
        credentials: "same-origin",
        body: corpo,
      })
        .then(function (r) {
          return r.ok ? r.json() : null;
        })
        .then(function (dados) {
          if (!dados || !dados.ok) {
            mostrarAvisos([{ ruim: true, texto: "Não consegui falar com as plataformas agora. Os números na tela são os últimos que tinha." }]);
          } else {
            mostrarAvisos(dados.avisos);
          }
        })
        .catch(function () {
          mostrarAvisos([{ ruim: true, texto: "Não consegui falar com as plataformas agora. Os números na tela são os últimos que tinha." }]);
        })
        .then(function () {
          botao.disabled = false;
          botao.textContent = rotulo;
          conferirTodos();
        });
    });
  }
})();
