/*
 * Céu de estrelas — fundo animado da Central de Marketing.
 *
 * Duas intensidades, escolhidas pelo atributo data-ceu no <body>:
 *   data-ceu="forte"     → telas de acesso: campo denso, com brilho e paralaxe
 *   data-ceu="discreto"  → intensidade suave, reservada para outras telas
 *
 * Três cuidados que não são enfeite:
 *   - respeita "prefers-reduced-motion": quem pediu menos movimento vê o céu
 *     parado, não some nada;
 *   - pausa quando a aba sai de foco, para não gastar bateria à toa;
 *   - nas telas de acesso o céu é o fundo padrão, nos dois temas.
 */
(function () {
  "use strict";

  var canvas = document.getElementById("ceu");
  if (!canvas || !canvas.getContext) return;

  var corpo = document.body;
  var sempreVisivel = corpo.classList.contains("pagina-acesso");
  var CHAVE = "central-zen:ceu";

  // --- preferência de quem está olhando -------------------------------
  function ceuLigado() {
    try {
      return localStorage.getItem(CHAVE) !== "off";
    } catch (e) {
      return true; // navegador sem storage: liga e segue
    }
  }
  function guardar(ligado) {
    try {
      localStorage.setItem(CHAVE, ligado ? "on" : "off");
    } catch (e) {
      /* privado ou bloqueado: a escolha vale só nesta visita */
    }
  }
  if (!sempreVisivel && !ceuLigado()) corpo.classList.add("sem-ceu");

  var botao = document.querySelector("[data-ceu-toggle]");
  if (botao) {
    var rotular = function () {
      botao.textContent = corpo.classList.contains("sem-ceu")
        ? "Ligar o céu"
        : "Desligar o céu";
    };
    rotular();
    botao.addEventListener("click", function () {
      corpo.classList.toggle("sem-ceu");
      guardar(!corpo.classList.contains("sem-ceu"));
      rotular();
      if (!corpo.classList.contains("sem-ceu")) {
        dimensionar();
      }
      atualizar();
    });
  }

  // --- parâmetros por intensidade -------------------------------------
  var modo = corpo.getAttribute("data-ceu") || "discreto";
  var forte = modo === "forte";

  // No discreto (a área de trabalho, tema Noite) as estrelas são poucas,
  // pequenas e lentas: fundo, não assunto. A cadente é rara (uma por
  // minuto, mais ou menos) — é o que lembra que o céu está vivo.
  var CONF = forte
    ? { densidade: 0.00038, opacidade: 1.0, brilho: 1.0, deriva: 0.42, paralaxe: 22, halo: 140, cadente: 0.0016 }
    : { densidade: 0.00013, opacidade: 0.62, brilho: 0.55, deriva: 0.07, paralaxe: 0, halo: 0, cadente: 0.0003 };

  // O login mantém o céu independente do tema e da preferência antiga do painel.
  function temaEscondeCeu() {
    return !sempreVisivel && document.documentElement.getAttribute("data-tema") !== "noite";
  }

  var ctx = canvas.getContext("2d", { alpha: true });
  var estrelas = [];
  var larg = 0;
  var alt = 0;
  var dpr = 1;
  var quadro = null;
  var mouseX = 0;
  var mouseY = 0;
  var alvoX = 0;
  var alvoY = 0;
  var pxPonteiro = -9999; // posição do cursor em pixels, para o halo
  var pyPonteiro = -9999;
  var cadente = null;     // a estrela cadente da vez, ou null

  var preferenciaMovimento = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)")
    : null;
  var semMovimento = preferenciaMovimento ? preferenciaMovimento.matches : false;

  function aleatorio(min, max) {
    return min + Math.random() * (max - min);
  }

  function semear() {
    var quantas = Math.round(larg * alt * CONF.densidade);
    quantas = Math.max(40, Math.min(quantas, 900)); // teto: nem em 4K vira fogo de artifício
    estrelas = [];
    for (var i = 0; i < quantas; i++) {
      // profundidade: estrela mais "longe" é menor, mais apagada e mais lenta
      var z = aleatorio(0.25, 1);
      estrelas.push({
        x: Math.random() * larg,
        y: Math.random() * alt,
        z: z,
        r: aleatorio(0.4, 1.5) * z,
        base: aleatorio(0.25, 1) * CONF.brilho,
        fase: Math.random() * Math.PI * 2,
        ritmo: aleatorio(0.4, 1.4),
        // poucas estrelas ganham um tom azul; a maioria é branca
        azul: Math.random() < 0.22
      });
    }
  }

  function dimensionar() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Medimos a janela, não o elemento: o tamanho do canvas não pode
    // depender do CSS ter chegado, nem de qual folha está valendo. Canvas
    // é elemento substituído — sem largura e altura explícitas ele fica
    // nos 300x150 padrão, e as estrelas se amontoam num canto.
    larg = window.innerWidth;
    alt = window.innerHeight;

    canvas.style.width = larg + "px";
    canvas.style.height = alt + "px";
    canvas.width = Math.round(larg * dpr);
    canvas.height = Math.round(alt * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    semear();
  }

  var tAnterior = 0;

  function desenhar(t) {
    var dt = tAnterior ? Math.min((t - tAnterior) / 1000, 0.05) : 0.016;
    tAnterior = t;
    ctx.clearRect(0, 0, larg, alt);

    // paralaxe: o céu acompanha o mouse de leve, só no login
    if (CONF.paralaxe && !semMovimento) {
      mouseX += (alvoX - mouseX) * 0.04;
      mouseY += (alvoY - mouseY) * 0.04;
    }

    for (var i = 0; i < estrelas.length; i++) {
      var e = estrelas[i];

      // deriva lenta para cima, como quem se afasta
      if (!semMovimento) {
        e.y -= CONF.deriva * e.z * dt * 60;
        if (e.y < -2) {
          e.y = alt + 2;
          e.x = Math.random() * larg;
        }
      }

      var cintila = semMovimento
        ? e.base
        : e.base * (0.42 + 0.58 * Math.sin(t * 0.0016 * e.ritmo + e.fase));

      var px = semMovimento ? e.x : e.x + mouseX * CONF.paralaxe * e.z;
      var py = semMovimento ? e.y : e.y + mouseY * CONF.paralaxe * e.z;

      // perto do cursor as estrelas acendem — a interação que dá a sensação
      // de que o campo reage a quem está olhando
      if (CONF.halo && !semMovimento) {
        var dx = px - pxPonteiro;
        var dy = py - pyPonteiro;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < CONF.halo) {
          var forcaHalo = 1 - dist / CONF.halo;
          cintila += forcaHalo * forcaHalo * 0.9;
        }
      }

      ctx.globalAlpha = Math.min(1, Math.max(0, cintila)) * CONF.opacidade;
      ctx.fillStyle = e.azul ? "#8FC3FF" : "#FFFFFF";
      ctx.beginPath();
      ctx.arc(px, py, e.r, 0, Math.PI * 2);
      ctx.fill();

      // halo só nas maiores e só no modo forte, senão vira borrão
      if (forte && e.r > 1.0) {
        ctx.globalAlpha = Math.min(1, Math.max(0, cintila)) * 0.18;
        ctx.beginPath();
        ctx.arc(px, py, e.r * 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // --- estrela cadente -----------------------------------------------
    // Rara de propósito: aparece a cada 10 segundos, em média. Fosse
    // frequente, viraria ruído em vez de surpresa.
    if (CONF.cadente && !semMovimento) {
      if (!cadente && Math.random() < CONF.cadente) {
        cadente = {
          x: Math.random() * larg * 0.8,
          y: Math.random() * alt * 0.4,
          vx: aleatorio(320, 520),
          vy: aleatorio(90, 190),
          vida: 1
        };
      }
      if (cadente) {
        cadente.x += cadente.vx * dt;
        cadente.y += cadente.vy * dt;
        cadente.vida -= dt * 1.1;
        if (cadente.vida <= 0 || cadente.x > larg + 60 || cadente.y > alt + 60) {
          cadente = null;
        } else {
          var rastro = ctx.createLinearGradient(
            cadente.x, cadente.y,
            cadente.x - cadente.vx * 0.16, cadente.y - cadente.vy * 0.16
          );
          rastro.addColorStop(0, "rgba(255,255,255," + cadente.vida.toFixed(2) + ")");
          rastro.addColorStop(1, "rgba(143,195,255,0)");
          ctx.strokeStyle = rastro;
          ctx.lineWidth = 1.6;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(cadente.x, cadente.y);
          ctx.lineTo(cadente.x - cadente.vx * 0.16, cadente.y - cadente.vy * 0.16);
          ctx.stroke();
        }
      }
    }

    ctx.globalAlpha = 1;
  }

  function laco() {
    quadro = null;
    if (corpo.classList.contains("sem-ceu") || document.hidden || temaEscondeCeu()) {
      return;
    }
    desenhar(performance.now());
    // No modo reduzido, uma pintura basta: não há paralaxe nem cintilação.
    if (!semMovimento) quadro = requestAnimationFrame(laco);
  }

  function pausar() {
    if (quadro !== null) cancelAnimationFrame(quadro);
    quadro = null;
    tAnterior = 0;
  }

  function atualizar() {
    pausar();
    laco();
  }

  // --- eventos ---------------------------------------------------------
  var timerResize;
  window.addEventListener("resize", function () {
    clearTimeout(timerResize);
    timerResize = setTimeout(function () {
      dimensionar();
      atualizar();
    }, 160);
  });

  document.addEventListener("visibilitychange", function () {
    if (document.hidden) pausar();
    else atualizar();
  });

  // A troca de tema preserva o céu nas telas de acesso.
  document.addEventListener("tema:mudou", function () {
    if (!temaEscondeCeu()) dimensionar();
    atualizar();
  });

  if (preferenciaMovimento) {
    var mudarMovimento = function (evento) {
      semMovimento = evento.matches;
      mouseX = mouseY = alvoX = alvoY = 0;
      pxPonteiro = pyPonteiro = -9999;
      cadente = null;
      atualizar();
    };
    if (preferenciaMovimento.addEventListener) {
      preferenciaMovimento.addEventListener("change", mudarMovimento);
    } else if (preferenciaMovimento.addListener) {
      preferenciaMovimento.addListener(mudarMovimento);
    }
  }

  if (CONF.paralaxe) {
    window.addEventListener("pointermove", function (ev) {
      if (semMovimento) return;
      alvoX = (ev.clientX / window.innerWidth - 0.5) * 2;
      alvoY = (ev.clientY / window.innerHeight - 0.5) * 2;
      pxPonteiro = ev.clientX;
      pyPonteiro = ev.clientY;
    });
    window.addEventListener("pointerleave", function () {
      pxPonteiro = -9999;
      pyPonteiro = -9999;
    });
  }

  dimensionar();
  laco();
})();
