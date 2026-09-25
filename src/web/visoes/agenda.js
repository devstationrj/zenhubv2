// A agenda semanal e o cadastro dos itens.

import { semanaDaAgenda } from "../../dominio/consultas.js";
import { TIPOS_AGENDA, rotuloDe } from "../../dominio/modelos.js";
import { dataValida } from "../../dominio/tempo.js";
import { ROTAS, url } from "../rotas.js";
import { exigirEdicao, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { hojeDaEmpresa, paginaOuBloco } from "./comum.js";

export function registrarAgenda(app, ctx) {
  const { banco, config } = ctx;

  const ficha = {
    chave: "itemagenda",
    definicao: "itemagenda",
    aba: "agenda",
    singular: "item da agenda",
    artigo: "o",
    volta: "agenda",
    presenca: "agenda",
    tituloNovo: "Novo item na agenda",
    subtituloNovo: "gravacao, live, publicacao, reuniao ou entrega",
    // O "+ adicionar" de cada dia manda ?data=AAAA-MM-DD.
    iniciais: (req) => (dataValida(req.query.data) ? { data: req.query.data } : {}),
    texto: (o) => o.titulo,
    descreve: (o, fuso) => `${formatarData(o.data, "d/m/Y", fuso)} · ${rotuloDe(TIPOS_AGENDA, o.tipo)}`,
    urlExcluir: (id) => url("excluir_item_agenda", id),
    voltarDaExclusao: () => url("agenda"),
  };

  app.get(ROTAS.agenda, exigirLogin, async (req, res) => {
    const semana = await semanaDaAgenda(banco, hojeDaEmpresa(config), req.query.semana);
    return paginaOuBloco(req, res, {
      pagina: "paginas/agenda.html",
      blocos: { principal: "parciais/_agenda_semana.html" },
      dados: {
        aba: "agenda",
        titulo: "Agenda semanal",
        subtitulo: `semana de ${formatarData(semana.inicio, "d/m", config.fuso)} a ${formatarData(semana.fim, "d/m", config.fuso)}`,
        ...semana,
      },
    });
  });

  app.route(ROTAS.criar_item_agenda).get(exigirEdicao, fluxoDeCriacao(ctx, ficha)).post(exigirEdicao, fluxoDeCriacao(ctx, ficha));
  app.route(ROTAS.editar_item_agenda).get(exigirEdicao, fluxoDeEdicao(ctx, ficha)).post(exigirEdicao, fluxoDeEdicao(ctx, ficha));
  app.route(ROTAS.excluir_item_agenda).get(exigirEdicao, fluxoDeExclusao(ctx, ficha)).post(exigirEdicao, fluxoDeExclusao(ctx, ficha));
}
