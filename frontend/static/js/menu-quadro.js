/* Zen Plus — o botão direito no quadro das Demandas (18/11/2026).

   Registra no menu-contexto.js os provedores das Demandas:

     cartao   Abrir, Abrir em nova aba, Editar, Duplicar, Concluir/Reabrir,
              a fileira de cores, Mover para cada outra lista,
              Arquivar/Restaurar e Excluir.
     lista    Adicionar cartão e as mesmas opções do menu ⋯ da coluna.
     quadro   Na lista de quadros: Abrir, Personalizar, Compartilhar, Enviar no
              chat, a fileira de cores, mudar a posição, Sair e Excluir.
     atalho   Lista compartilhada e demanda recebida pelo chat: só abrem.

   Nada aqui cria permissão: o servidor só põe no cartão os endereços do que a
   pessoa pode fazer (data-menu-*), e o menu da lista apenas aciona os botões
   que já estão no ⋯ dela. Quem só vê o quadro recebe "Abrir" e mais nada, e as
   rotas conferem de novo de qualquer jeito.

   As ações são rotas do quadro chamadas de fundo (ZenMenu.enviar); depois o bloco
   do quadro é conferido (vivo:conferir), como no arraste. Excluir abre a página
   (ou a janela) de confirmação de sempre: nada some com um clique só.
*/
(function () {
  "use strict";
  if (!window.ZenMenu) return;

  var enviar = window.ZenMenu.enviar;

  /* As outras listas do quadro que aceitam cartão, com o nome que está no cabeçalho. */
  function outrasListas(cartao) {
    var atual = cartao.getAttribute("data-de");
    var listas = [];
    document.querySelectorAll("[data-soltar-em]").forEach(function (pilha) {
      var id = pilha.getAttribute("data-soltar-em");
      var coluna = pilha.closest("[data-lista]");
      var titulo = coluna && coluna.querySelector("header h3");
      if (id && id !== atual && titulo) listas.push({ id: id, nome: titulo.textContent.trim() });
    });
    return listas;
  }

  /* As cores que o servidor mandou no quadro (fixas e as da paleta): [{ valor, rotulo }]. */
  function coresDoQuadro(cartao) {
    var quadro = cartao.closest("[data-menu-cores]");
    if (!quadro) return [];
    try {
      var lista = JSON.parse(quadro.getAttribute("data-menu-cores"));
      return Array.isArray(lista) ? lista : [];
    } catch (erro) {
      return [];
    }
  }

  window.ZenMenu.registrar("cartao", function (cartao) {
    var d = cartao.dataset;
    var itens = [];
    if (d.menuAbrir) {
      itens.push({ rotulo: "Abrir", acao: d.menuAbrir });
      itens.push({ rotulo: "Abrir em nova aba", acao: function () { window.open(d.menuAbrir, "_blank", "noopener"); } });
    }
    if (d.menuEditar) itens.push({ rotulo: "Editar", acao: d.menuEditar });
    if (d.menuDuplicar) itens.push({ rotulo: "Duplicar", acao: function () { enviar(d.menuDuplicar, {}, cartao); } });
    if (d.menuConcluir) {
      itens.push("-");
      itens.push({
        rotulo: d.menuConcluida === "1" ? "Reabrir" : "Concluir",
        acao: function () { enviar(d.menuConcluir, {}, cartao); },
      });
    }
    var cores = d.menuMudarCor ? coresDoQuadro(cartao) : [];
    if (cores.length) {
      itens.push("-");
      itens.push({
        rotulo: "Cor",
        cores: cores,
        atual: d.menuCor || "",
        aoEscolher: function (valor) { enviar(d.menuMudarCor, { cor: valor }, cartao); },
      });
    }
    if (d.mover) {
      var listas = outrasListas(cartao);
      if (listas.length) itens.push("-");
      listas.forEach(function (lista) {
        itens.push({
          rotulo: "Mover para " + lista.nome,
          acao: function () { enviar(d.mover, { de: d.de || "", lista: lista.id }, cartao); },
        });
      });
    }
    if (d.menuArquivar || d.menuExcluir) itens.push("-");
    if (d.menuArquivar) {
      itens.push({
        rotulo: d.menuArquivado === "1" ? "Restaurar" : "Arquivar",
        acao: function () { enviar(d.menuArquivar, { arquivado: d.menuArquivado === "1" ? "0" : "1" }, cartao); },
      });
    }
    if (d.menuExcluir) itens.push({ rotulo: "Excluir…", acao: d.menuExcluir, perigoso: true });
    return itens;
  });

  /* A lista de quadros (a aba Demandas, 20/11/2026). O dono personaliza, compartilha,
     troca a cor e exclui; quem recebeu o quadro pode sair dele. Mudar a posição
     aciona os botões do ⋯ do próprio quadro. */
  window.ZenMenu.registrar("quadro", function (quadro) {
    var d = quadro.dataset;
    var itens = [];
    if (d.menuAbrir) {
      itens.push({ rotulo: "Abrir", acao: d.menuAbrir });
      itens.push({ rotulo: "Abrir em nova aba", acao: function () { window.open(d.menuAbrir, "_blank", "noopener"); } });
    }
    if (d.menuEditar) itens.push({ rotulo: "Personalizar", acao: d.menuEditar });
    if (d.menuCompartilhar) itens.push({ rotulo: "Compartilhar", acao: d.menuCompartilhar });
    if (d.menuEnviarChat) itens.push({ rotulo: "Enviar no chat", acao: d.menuEnviarChat });
    var cores = d.menuMudarCor ? coresDoQuadro(quadro) : [];
    if (cores.length) {
      itens.push("-");
      itens.push({
        rotulo: "Cor",
        cores: cores,
        atual: d.menuCor || "",
        aoEscolher: function (valor) { enviar(d.menuMudarCor, { cor: valor }, quadro); },
      });
    }
    var posicao = quadro.querySelectorAll("[data-ordem-quadro-form] button:not([disabled])");
    if (posicao.length) itens.push("-");
    Array.prototype.forEach.call(posicao, function (botao) {
      itens.push({ rotulo: botao.textContent.trim(), acao: function () { botao.click(); } });
    });
    if (d.menuSair) {
      itens.push("-");
      itens.push({
        rotulo: "Sair do quadro…",
        perigoso: true,
        acao: function () {
          if (window.confirm("Sair do quadro " + (d.menuNome || "") + "? Quem compartilhou pode chamar você de novo.")) enviar(d.menuSair, {}, quadro);
        },
      });
    }
    if (d.menuExcluir) {
      itens.push("-");
      itens.push({ rotulo: "Excluir…", acao: d.menuExcluir, perigoso: true });
    }
    return itens;
  });

  /* Os atalhos da mesma tela (lista compartilhada, demanda recebida pelo chat): só abrem. */
  window.ZenMenu.registrar("atalho", function (link) {
    var destino = link.getAttribute("href");
    if (!destino) return [];
    return [
      { rotulo: "Abrir", acao: destino },
      { rotulo: "Abrir em nova aba", acao: function () { window.open(destino, "_blank", "noopener"); } },
    ];
  });

  window.ZenMenu.registrar("lista", function (coluna) {
    var itens = [];
    var criar = coluna.querySelector("details.lista-criar");
    if (criar) {
      itens.push({
        rotulo: "Adicionar cartão",
        acao: function () {
          criar.open = true;
          var campo = criar.querySelector("textarea, input[type=text]");
          if (campo) campo.focus();
        },
      });
    }
    // As opções do ⋯ da coluna, na mesma ordem: o menu só aciona o que já está lá.
    // Renomear e Excluir ficam de fora deste espelho: são botões que o React monta
    // (acoes.jsx) e, logo depois de o quadro se atualizar, ainda não estão na tela.
    // Entram abaixo, pelos endereços que o servidor pôs na coluna.
    var opcoes = coluna.querySelectorAll(".lista-menu-itens a, .lista-menu-itens button");
    if (itens.length && (opcoes.length || coluna.dataset.menuRenomear)) itens.push("-");
    Array.prototype.forEach.call(opcoes, function (opcao) {
      if (opcao.closest("[data-acao], .acao-raiz")) return;
      var rotulo = (opcao.textContent || opcao.getAttribute("aria-label") || "").replace(/[←→]/g, "").trim();
      if (!rotulo) return;
      itens.push({
        rotulo: rotulo,
        acao: function () { opcao.click(); },
      });
    });
    if (coluna.dataset.menuRenomear) itens.push({ rotulo: "Renomear", acao: coluna.dataset.menuRenomear });
    if (coluna.dataset.menuExcluir) {
      itens.push("-");
      itens.push({ rotulo: "Excluir lista…", acao: coluna.dataset.menuExcluir, perigoso: true });
    }
    return itens;
  });
})();
