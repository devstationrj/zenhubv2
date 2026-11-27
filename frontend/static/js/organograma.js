// Arrastar pessoas no organograma (04/11/2026): na tela Equipe > Toda a empresa e na
// Administração. Pega-se uma pessoa (chip de membro ou o bloco do líder) e solta-se
// numa equipe ou em "Sem equipe". Ao soltar numa equipe vinda de outra, um menu
// pergunta: mover, ou manter nas duas (clonar). Grava em POST /equipe/mover/ (o
// endereço vem em data-org-arrastar; só quem administra recebe o atributo — a rota
// confere de novo). No celular, segure a pessoa um instante antes de arrastar.
(function () {
  "use strict";

  var LIMIAR = 6; // px até virar arraste
  var ESPERA_TOQUE = 280; // ms segurando, no toque

  function csrf() {
    var meta = document.querySelector('meta[name="csrf-token"]');
    return meta ? meta.getAttribute("content") : "";
  }

  var raiz = null; // [data-org-arrastar] ativo
  var pegando = null; // { el, pessoa, nome, de, deNome, x0, y0, dx, dy, ativo, fantasma, temporizador, pointerId }
  var menu = null;
  var aviso = null;
  var ultimoArraste = 0;

  function equipeDe(el) {
    var caixa = el.closest("[data-org-equipe]");
    return caixa ? { id: caixa.getAttribute("data-org-equipe"), nome: caixa.getAttribute("data-org-nome"), el: caixa } : null;
  }

  function alvoEm(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !raiz.contains(el)) return null;
    return equipeDe(el);
  }

  function marcarAlvo(alvo) {
    raiz.querySelectorAll(".org-alvo").forEach(function (e) { e.classList.remove("org-alvo"); });
    if (alvo && (pegando.equipe || alvo.id !== pegando.de)) alvo.el.classList.add("org-alvo");
  }

  function fecharMenu() { if (menu) { menu.remove(); menu = null; } }

  function avisar(texto) {
    if (!aviso) {
      aviso = document.createElement("div");
      aviso.className = "org-aviso";
      aviso.setAttribute("role", "status");
      document.body.appendChild(aviso);
    }
    aviso.textContent = texto;
    aviso.classList.add("visivel");
    clearTimeout(aviso._t);
    aviso._t = setTimeout(function () { aviso.classList.remove("visivel"); }, 4000);
  }

  function enviar(dados) {
    var area = raiz;
    area.classList.add("org-gravando");
    return fetch(area.getAttribute("data-org-arrastar"), {
      method: "POST", credentials: "same-origin", body: new URLSearchParams(dados),
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf(), "Content-Type": "application/x-www-form-urlencoded" },
    }).then(function (r) {
      if (r.status === 204) {
        // Confirmação do servidor: atualizar mesmo se o SSE estiver desconectado.
        location.reload();
        return;
      }
      return r.json().catch(function () { return {}; }).then(function (j) { avisar(j.erro || "Não deu para mover. Recarregue a tela."); });
    }).catch(function () { avisar("Sem conexão. Tente de novo."); })
      .finally(function () { area.classList.remove("org-gravando"); });
  }

  function abrirMenu(p, alvo, dados) {
    fecharMenu();
    menu = document.createElement("div");
    menu.className = "org-menu";
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", "O que fazer com " + p.nome);
    var titulo = document.createElement("p");
    titulo.textContent = p.nome + " → " + alvo.nome;
    menu.appendChild(titulo);
    [["mover", "Mover para " + alvo.nome, "btn primary tiny"],
      ["clonar", "Manter em " + p.deNome + " e em " + alvo.nome, "btn tiny"],
      ["cancelar", "Cancelar", "btn tiny ghost"]].forEach(function (b) {
      var botao = document.createElement("button");
      botao.type = "button";
      botao.className = b[2];
      botao.setAttribute("data-modo", b[0]);
      botao.textContent = b[1];
      menu.appendChild(botao);
    });
    document.body.appendChild(menu);
    var r = alvo.el.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.left + 12)) + "px";
    menu.style.top = Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, r.top + 12)) + "px";
    menu.addEventListener("click", function (e) {
      var b = e.target.closest("[data-modo]");
      if (!b) return;
      var modo = b.getAttribute("data-modo");
      fecharMenu();
      if (modo === "cancelar") return;
      dados.modo = modo;
      enviar(dados);
    });
    menu.querySelector('[data-modo="mover"]').focus();
  }

  function concluir(p, alvo) {
    var dados = { pessoa: p.pessoa, de: p.de === "0" ? "" : p.de, para: alvo.id === "0" ? "" : alvo.id, modo: "mover" };
    if (!dados.de && !dados.para) return; // de "sem equipe" para "sem equipe"
    if (dados.de && dados.para) return abrirMenu(p, alvo, dados); // mover ou manter nas duas?
    enviar(dados);
  }

  // ---------------------------------------------------------------- equipes
  // Arrastar uma equipe pelo titulo: solta-se na raiz (sobe para o primeiro nivel) ou
  // em outra equipe, e o menu pergunta: dentro dela, antes ou depois dela.
  function alvoDeEquipeEm(x, y) {
    var el = document.elementFromPoint(x, y);
    if (!el || !raiz.contains(el)) return null;
    var r = el.closest("[data-org-raiz]");
    if (r) return { id: "", nome: "o primeiro nível", el: r, raiz: true };
    var caixa = el.closest("[data-org-equipe]");
    if (!caixa || caixa.getAttribute("data-org-equipe") === "0" || pegando.el.contains(caixa)) return null;
    return { id: caixa.getAttribute("data-org-equipe"), nome: caixa.getAttribute("data-org-nome"), el: caixa };
  }

  function enviarEquipe(dados) {
    var area = raiz;
    area.classList.add("org-gravando");
    return fetch(area.getAttribute("data-org-arrastar-equipe"), {
      method: "POST", credentials: "same-origin", body: new URLSearchParams(dados),
      headers: { "X-Requested-With": "fetch", "X-CSRF-Token": csrf(), "Content-Type": "application/x-www-form-urlencoded" },
    }).then(function (r) {
      if (r.status === 204) { location.reload(); return; }
      return r.json().catch(function () { return {}; }).then(function (j) { avisar(j.erro || "Não deu para mover a equipe. Recarregue a tela."); });
    }).catch(function () { avisar("Sem conexão. Tente de novo."); })
      .finally(function () { area.classList.remove("org-gravando"); });
  }

  function menuDeEquipe(p, alvo) {
    fecharMenu();
    menu = document.createElement("div");
    menu.className = "org-menu";
    menu.setAttribute("role", "dialog");
    menu.setAttribute("aria-label", "Onde fica " + p.nome);
    var titulo = document.createElement("p");
    titulo.textContent = p.nome + " → " + alvo.nome;
    menu.appendChild(titulo);
    [["dentro", "Abaixo de " + alvo.nome, "btn primary tiny"],
      ["antes", "Antes de " + alvo.nome, "btn tiny"],
      ["depois", "Depois de " + alvo.nome, "btn tiny"],
      ["cancelar", "Cancelar", "btn tiny ghost"]].forEach(function (b) {
      var botao = document.createElement("button");
      botao.type = "button";
      botao.className = b[2];
      botao.setAttribute("data-modo", b[0]);
      botao.textContent = b[1];
      menu.appendChild(botao);
    });
    document.body.appendChild(menu);
    var r = alvo.el.getBoundingClientRect();
    menu.style.left = Math.max(8, Math.min(window.innerWidth - menu.offsetWidth - 8, r.left + 12)) + "px";
    menu.style.top = Math.max(8, Math.min(window.innerHeight - menu.offsetHeight - 8, r.top + 12)) + "px";
    menu.addEventListener("click", function (e) {
      var b = e.target.closest("[data-modo]");
      if (!b) return;
      var modo = b.getAttribute("data-modo");
      fecharMenu();
      if (modo === "cancelar") return;
      enviarEquipe({ equipe: p.equipe, alvo: alvo.id, modo: modo });
    });
    menu.querySelector('[data-modo="dentro"]').focus();
  }

  function concluirEquipe(p, alvo) {
    if (alvo.raiz) return enviarEquipe({ equipe: p.equipe, alvo: "", modo: "dentro" });
    menuDeEquipe(p, alvo);
  }

  function limpar() {
    if (!pegando) return;
    clearTimeout(pegando.temporizador);
    if (pegando.fantasma) pegando.fantasma.remove();
    pegando.el.classList.remove("org-pegando");
    if (raiz) {
      raiz.classList.remove("org-arrastando");
      raiz.querySelectorAll(".org-alvo").forEach(function (e) { e.classList.remove("org-alvo"); });
    }
    try { pegando.el.releasePointerCapture(pegando.pointerId); } catch (_) { /* sem captura */ }
    pegando = null;
  }

  function mover(p, e) {
    p.fantasma.style.transform = "translate(" + (e.clientX - p.dx) + "px, " + (e.clientY - p.dy) + "px) rotate(2deg)";
    marcarAlvo(p.equipe ? alvoDeEquipeEm(e.clientX, e.clientY) : alvoEm(e.clientX, e.clientY));
  }

  function comecar(p, e) {
    p.ativo = true;
    var sel = window.getSelection && window.getSelection();
    if (sel && sel.removeAllRanges) sel.removeAllRanges();
    var f = p.el.cloneNode(true);
    f.classList.add("org-fantasma");
    f.removeAttribute("data-org-pessoa");
    f.removeAttribute("data-org-equipe");
    if (p.equipe) { // da equipe, so o titulo viaja
      f.querySelectorAll(".org-lider, .org-membros, .org-acoes, .org-descricao").forEach(function (n) { n.remove(); });
      f.style.width = "";
    } else f.style.width = p.el.getBoundingClientRect().width + "px";
    document.body.appendChild(f);
    p.fantasma = f;
    p.el.classList.add("org-pegando");
    raiz.classList.add("org-arrastando");
    mover(p, e);
  }

  document.addEventListener("pointerdown", function (e) {
    var r = e.target.closest("[data-org-arrastar]");
    if (!r) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    var cabecalho = e.target.closest("[data-org-mover-equipe]");
    var el = cabecalho ? cabecalho.closest("[data-org-equipe]") : e.target.closest("[data-org-pessoa]");
    if (!el || pegando || r.classList.contains("org-gravando")) return;
    var controle = e.target.closest("a, button, input, select, textarea");
    // O próprio cartão do líder é um link; o clique simples continua abrindo a edição.
    // Links de ação dentro dos chips não iniciam o arraste.
    if (controle && !(controle === el && el.matches("a.org-lider-editar[data-org-pessoa]"))) return;
    if(e.pointerType === "mouse") e.preventDefault();
    fecharMenu();
    raiz = r;
    var de = cabecalho ? null : equipeDe(el);
    var caixa = el.getBoundingClientRect();
    pegando = {
      el: el,
      equipe: cabecalho ? el.getAttribute("data-org-equipe") : null,
      pessoa: cabecalho ? null : el.getAttribute("data-org-pessoa"),
      nome: cabecalho ? el.getAttribute("data-org-nome") : el.getAttribute("data-org-pessoa-nome"),
      de: de ? de.id : "0", deNome: de ? de.nome : "Sem equipe",
      x0: e.clientX, y0: e.clientY, dx: e.clientX - caixa.left, dy: e.clientY - caixa.top,
      ativo: false, pointerId: e.pointerId, fantasma: null, temporizador: 0,
    };
    try { el.setPointerCapture(e.pointerId); } catch (_) { /* sem captura */ }
    if (e.pointerType !== "mouse") {
      pegando.temporizador = setTimeout(function () { if (pegando && !pegando.ativo) comecar(pegando, e); }, ESPERA_TOQUE);
    }
  });

  document.addEventListener("pointermove", function (e) {
    if (!pegando || pegando.pointerId !== e.pointerId) return;
    if (!pegando.ativo) {
      var longe = Math.abs(e.clientX - pegando.x0) > LIMIAR || Math.abs(e.clientY - pegando.y0) > LIMIAR;
      if (!longe) return;
      if (e.pointerType !== "mouse") { limpar(); return; } // no toque, mover antes de segurar é rolar a tela
      comecar(pegando, e);
    }
    e.preventDefault();
    mover(pegando, e);
  });

  document.addEventListener("pointerup", function (e) {
    if (!pegando || pegando.pointerId !== e.pointerId) return;
    var p = pegando;
    var ativo = p.ativo;
    var alvo = ativo ? (p.equipe ? alvoDeEquipeEm(e.clientX, e.clientY) : alvoEm(e.clientX, e.clientY)) : null;
    limpar();
    if (!ativo) return;
    // O clique sintético após pointerup não pode navegar nem fechar o menu recém-aberto.
    ultimoArraste = Date.now();
    if (!alvo) return;
    if (p.equipe) return concluirEquipe(p, alvo);
    if (alvo.id === p.de) return;
    concluir(p, alvo);
  });
  document.addEventListener("pointercancel", function(e){if(pegando && e.pointerId===pegando.pointerId)limpar();});
  document.addEventListener("click", function (e) {
    if(ultimoArraste && Date.now()-ultimoArraste < 500 && e.detail !== 0 && !(menu && menu.contains(e.target))){
      ultimoArraste=0; e.preventDefault();e.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener("keydown", function (e) {
    if (e.key !== "Escape") return;
    if (menu) { fecharMenu(); return; }
    if (pegando) limpar();
  });
  document.addEventListener("click", function (e) {
    if (menu && !menu.contains(e.target)) fecharMenu();
  });
  // O tempo real troca o bloco: o menu aberto deixaria de fazer sentido.
  document.addEventListener("vivo:antes", function () { fecharMenu(); limpar(); });

  // ---------------------------------------------------------------- os fios
  // As ligacoes do organograma (04/11/2026): cada nivel e uma fileira centrada, e de cada
  // equipe sai um cotovelo ate a de cima (data-org-pai; "raiz" = o bloco de quem
  // administra), desenhado num SVG por cima da arvore. Redesenha quando a tela muda de
  // tamanho e quando o tempo real troca o bloco. Vale para quem so le tambem.
  function desenharFios() {
    document.querySelectorAll("[data-org-fios]").forEach(function (svg) {
      var arvore = svg.closest(".org-arvore");
      if (!arvore) return;
      var caixa = arvore.getBoundingClientRect();
      // Medir a caixa real, não o SVG anterior: um SVG largo não deve alargar o layout.
      var largura = arvore.offsetWidth, altura = arvore.offsetHeight;
      svg.setAttribute("width", largura);
      svg.setAttribute("height", altura);
      svg.setAttribute("viewBox", "0 0 " + largura + " " + altura);
      var raizNo = arvore.querySelector("[data-org-raiz] .org-no");
      var nos = new Map();
      arvore.querySelectorAll("[data-org-pai]").forEach(function (el) {
        nos.set(el.getAttribute("data-org-equipe"),el);
      });
      var caminho = [];
      // Cada pai possui um único tronco e uma barra horizontal para todos os filhos.
      // As barras passam na faixa entre fileiras, nunca através dos cartões.
      arvore.querySelectorAll(".org-nivel").forEach(function (nivel) {
        var grupos = new Map();
        Array.from(nivel.children).filter(function (e) {return e.hasAttribute("data-org-pai");}).forEach(function (filho) {
          var pai = filho.getAttribute("data-org-pai");
          var alvo = pai === "raiz" ? raizNo : nos.get(pai);
          if (!alvo) return;
          if (!grupos.has(alvo)) grupos.set(alvo,[]);
          grupos.get(alvo).push(filho);
        });
        if (!grupos.size) return;
        var topo = nivel.getBoundingClientRect().top - caixa.top;
        var anterior = nivel.previousElementSibling;
        var base = anterior ? anterior.getBoundingClientRect().bottom - caixa.top : topo - 38;
        var entradas = Array.from(grupos.entries()).sort(function (a,b) {
          return a[0].getBoundingClientRect().left - b[0].getBoundingClientRect().left;
        });
        var faixas = [];
        var fmt = function (n) {return n.toFixed(1);};
        entradas.forEach(function (par) {
          var r = par[0].getBoundingClientRect();
          var x = r.left + r.width/2 - caixa.left;
          var filhos = par[1].map(function (f) {
            var fr=f.getBoundingClientRect();
            return {x:fr.left+fr.width/2-caixa.left,y:fr.top-caixa.top};
          });
          var xs=[x].concat(filhos.map(function(f){return f.x;}));
          var min=Math.min.apply(null,xs),max=Math.max.apply(null,xs);
          var faixa=faixas.findIndex(function (fim) {return fim+6<min;});
          if(faixa<0)faixa=faixas.length;
          faixas[faixa]=max;
          par._linha={x:x,y:r.bottom-caixa.top,filhos:filhos,min:min,max:max,faixa:faixa};
        });
        entradas.forEach(function (par) {
          var l=par._linha;
          var meio=base+(topo-base)*(l.faixa+1)/(faixas.length+1);
          caminho.push("M"+fmt(l.x)+" "+fmt(l.y)+"V"+fmt(meio));
          if(l.min!==l.max)caminho.push("M"+fmt(l.min)+" "+fmt(meio)+"H"+fmt(l.max));
          l.filhos.forEach(function(f){caminho.push("M"+fmt(f.x)+" "+fmt(meio)+"V"+fmt(f.y));});
        });
      });
      svg.innerHTML = caminho.length ? '<path d="' + caminho.join(" ") + '"/>' : "";
    });
  }
  desenharFios();
  window.addEventListener("resize", desenharFios);
  document.addEventListener("vivo:depois", desenharFios);
  if (window.ResizeObserver) {
    var observador = new ResizeObserver(desenharFios);
    document.querySelectorAll(".org-arvore").forEach(function (a) { observador.observe(a); });
    document.addEventListener("vivo:depois", function () { document.querySelectorAll(".org-arvore").forEach(function (a) { observador.observe(a); }); });
  }
  window.addEventListener("load", desenharFios);
})();
