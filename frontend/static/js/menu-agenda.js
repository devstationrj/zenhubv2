/* Zen Plus — o botão direito na Agenda (18/11/2026): mês, semana e lista.

   O item da agenda oferece Abrir, Abrir em nova aba, Editar, Duplicar, a
   fileira de tipos (cada tipo tem a sua cor: é a "cor" do item) e Excluir.
   A demanda com prazo que aparece na agenda é só leitura: Abrir e mais nada.

   Como no quadro (menu-quadro.js), o menu não cria permissão: o servidor só põe
   no item os endereços do que a pessoa pode fazer (parciais/_agenda_menu.html)
   e as rotas conferem de novo. Excluir abre a confirmação de sempre.
*/
(function () {
  "use strict";
  if (!window.ZenMenu) return;
  var enviar = window.ZenMenu.enviar;

  /* Os tipos que o servidor mandou na agenda: [{ valor, rotulo }]. */
  function tiposDaAgenda(item) {
    var agenda = item.closest("[data-menu-tipos]");
    if (!agenda) return [];
    try {
      var lista = JSON.parse(agenda.getAttribute("data-menu-tipos"));
      return Array.isArray(lista) ? lista : [];
    } catch (erro) {
      return [];
    }
  }

  window.ZenMenu.registrar("agenda", function (item) {
    var d = item.dataset;
    var itens = [];
    if (d.menuAbrir) {
      itens.push({ rotulo: "Abrir", acao: d.menuAbrir });
      itens.push({ rotulo: "Abrir em nova aba", acao: function () { window.open(d.menuAbrir, "_blank", "noopener"); } });
    }
    if (d.menuEditar) itens.push({ rotulo: "Editar", acao: d.menuEditar });
    if (d.menuDuplicar) itens.push({ rotulo: "Duplicar", acao: function () { enviar(d.menuDuplicar, {}, item); } });
    var tipos = d.menuMudarTipo ? tiposDaAgenda(item) : [];
    if (tipos.length) {
      itens.push("-");
      itens.push({
        rotulo: "Tipo e cor",
        cores: tipos,
        classe: "tipo-",
        atual: d.menuTipo || "",
        aoEscolher: function (valor) { enviar(d.menuMudarTipo, { tipo: valor }, item); },
      });
    }
    if (d.menuExcluir) {
      itens.push("-");
      itens.push({ rotulo: "Excluir…", acao: d.menuExcluir, perigoso: true });
    }
    return itens;
  });
})();
