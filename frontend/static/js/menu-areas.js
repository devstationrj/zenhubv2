/* Zen Plus — o botão direito na esteira dos projetos e na aba Arquivos (20/11/2026).

     trabalho   O cartão da esteira: Abrir, Abrir em nova aba, Editar, a
                aprovação (aprovar, reprovar, pendente, tirar), Mover para cada
                outra etapa e Excluir.
     arquivo    O cartão da aba Arquivos: Baixar, Abrir link, Copiar link,
                Editar e Excluir.

   Como nos outros menus (menu-quadro.js, menu-agenda.js), nada aqui cria
   permissão: o servidor só põe no cartão os endereços do que a pessoa pode
   fazer (data-menu-*), e as rotas conferem de novo. Excluir abre a página de
   confirmação de sempre: nada some com um clique só.
*/
(function () {
  "use strict";
  if (!window.ZenMenu) return;
  var enviar = window.ZenMenu.enviar;

  var APROVACOES = [
    { valor: "aprovado", rotulo: "Aprovar" },
    { valor: "reprovado", rotulo: "Reprovar" },
    { valor: "pendente", rotulo: "Deixar pendente" },
    { valor: "", rotulo: "Tirar a aprovação" },
  ];

  /* As outras etapas da esteira, com o nome que está no cabeçalho da coluna. */
  function outrasEtapas(cartao) {
    var atual = cartao.getAttribute("data-de");
    var etapas = [];
    document.querySelectorAll(".etapa [data-soltar-em]").forEach(function (pilha) {
      var id = pilha.getAttribute("data-soltar-em");
      var titulo = pilha.closest(".etapa").querySelector("header h3");
      if (id && id !== atual && titulo) etapas.push({ id: id, nome: titulo.textContent.trim() });
    });
    return etapas;
  }

  window.ZenMenu.registrar("trabalho", function (cartao) {
    var d = cartao.dataset;
    var itens = [];
    if (d.menuAbrir) {
      itens.push({ rotulo: "Abrir", acao: d.menuAbrir });
      itens.push({ rotulo: "Abrir em nova aba", acao: function () { window.open(d.menuAbrir, "_blank", "noopener"); } });
    }
    if (d.menuEditar) itens.push({ rotulo: "Editar", acao: d.menuEditar });
    if (d.menuAprovar) {
      itens.push("-");
      APROVACOES.forEach(function (a) {
        if (a.valor === (d.menuAprovacao || "")) return; // o estado em que já está não entra
        itens.push({ rotulo: a.rotulo, acao: function () { enviar(d.menuAprovar, { valor: a.valor }, cartao); } });
      });
    }
    if (d.mover) {
      var etapas = outrasEtapas(cartao);
      if (etapas.length) itens.push("-");
      etapas.forEach(function (etapa) {
        itens.push({
          rotulo: "Mover para " + etapa.nome,
          acao: function () { enviar(d.mover, { de: d.de || "", etapa: etapa.id }, cartao); },
        });
      });
    }
    if (d.menuExcluir) {
      itens.push("-");
      itens.push({ rotulo: "Excluir…", acao: d.menuExcluir, perigoso: true });
    }
    return itens;
  });

  /* Só endereço da web: o link do arquivo é texto de quem cadastrou. */
  function linkSeguro(valor) {
    return /^https?:\/\//i.test(valor || "") ? valor : "";
  }

  window.ZenMenu.registrar("arquivo", function (cartao) {
    var d = cartao.dataset;
    var link = linkSeguro(d.menuLink);
    var itens = [];
    if (d.menuBaixar) itens.push({ rotulo: "Baixar", acao: d.menuBaixar });
    if (link) {
      itens.push({ rotulo: "Abrir link", acao: function () { window.open(link, "_blank", "noopener"); } });
      if (navigator.clipboard && navigator.clipboard.writeText) {
        itens.push({ rotulo: "Copiar link", acao: function () { navigator.clipboard.writeText(link).catch(function () {}); } });
      }
    }
    if (d.menuEditar) {
      if (itens.length) itens.push("-");
      itens.push({ rotulo: "Editar", acao: d.menuEditar });
    }
    if (d.menuExcluir) {
      itens.push("-");
      itens.push({ rotulo: "Excluir…", acao: d.menuExcluir, perigoso: true });
    }
    return itens;
  });
})();
