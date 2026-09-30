// A agenda semanal, o cadastro dos itens, a tela de cada item (com imagens,
// como a demanda) e o arrastar de um dia para outro.

import { anexosDoItem, detalheDoItem, semanaDaAgenda } from "../../dominio/consultas.js";
import { TIPOS_AGENDA, rotuloDe } from "../../dominio/modelos.js";
import { pessoaDoUsuario } from "../../dominio/pessoas.js";
import * as repositorio from "../../dominio/repositorio.js";
import { dataValida, diferencaDias, inicioDaSemana } from "../../dominio/tempo.js";
import { ROTAS, url } from "../rotas.js";
import { exigirEdicao, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { destinoSeguro, hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";
import { AVISOS_DE_IMAGEM, registrarImagens, respostaDeMover, rotasDasImagens } from "./imagens.js";

export function registrarAgenda(app, ctx) {
  const { banco, config, servicos } = ctx;

  const IMAGENS_DO_ITEM = {
    chave: "itemagenda",
    pasta: "agenda",
    rotas: { anexar: "anexar_imagens_agenda", capa: "capa_imagem_agenda", excluir: "excluir_imagem_agenda" },
    detalhe: (id) => url("item_agenda_detalhe", id),
  };

  const ficha = {
    chave: "itemagenda",
    definicao: "itemagenda",
    aba: "agenda",
    singular: "item da agenda",
    artigo: "o",
    volta: "agenda",
    comImagem: true,
    pastaImagem: "agenda",
    presenca: "agenda",
    // Quem cria ou altera o item passa a ser o responsavel por ele.
    automaticos: async (req) => ({ responsavel: await pessoaDoUsuario(banco, servicos, req.usuario) }),
    tituloNovo: "Novo item na agenda",
    subtituloNovo: "gravação, live, publicação, reunião ou entrega",
    // O "+ adicionar" de cada dia manda ?data=AAAA-MM-DD.
    iniciais: (req) => (dataValida(req.query.data) ? { data: req.query.data } : {}),
    texto: (o) => o.titulo,
    descreve: (o, fuso) => `${formatarData(o.data, "d/m/Y", fuso)} · ${rotuloDe(TIPOS_AGENDA, o.tipo)}`,
    urlExcluir: (id) => url("excluir_item_agenda", id),
    voltarDaExclusao: (id) => url("item_agenda_detalhe", id),

    async aoCriar({ id, req, imagem }) {
      if (imagem) await servicos.anexarImagens("itemagenda", id, req.usuario.id, [imagem]);
    },

    // A capa ja esta entre os anexos; entra de novo so por garantia.
    async arquivos(id) {
      const linhas = await banco.consultar(
        "SELECT arquivo FROM core_anexoagenda WHERE item_id = ? UNION SELECT imagem FROM core_itemagenda WHERE id = ?",
        [id, id],
      );
      return linhas.map((l) => l.arquivo).filter(Boolean);
    },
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

  // "nova" tem que ser registrada ANTES de "/agenda/:pk/": senao "nova" seria
  // lido como se fosse o numero de um item.
  app.route(ROTAS.criar_item_agenda).get(exigirEdicao, fluxoDeCriacao(ctx, ficha)).post(exigirEdicao, fluxoDeCriacao(ctx, ficha));
  app.route(ROTAS.editar_item_agenda).get(exigirEdicao, fluxoDeEdicao(ctx, ficha)).post(exigirEdicao, fluxoDeEdicao(ctx, ficha));
  app.route(ROTAS.excluir_item_agenda).get(exigirEdicao, fluxoDeExclusao(ctx, ficha)).post(exigirEdicao, fluxoDeExclusao(ctx, ficha));

  // A tela do item: capa grande, imagens e descricao. Abrir e leitura — a
  // Diretoria tambem ve a arte do post.
  app.get(ROTAS.item_agenda_detalhe, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const item = id ? await detalheDoItem(banco, id) : null;
    if (!item) return naoEncontrado(res);

    return paginaOuBloco(req, res, {
      pagina: "paginas/agenda_detalhe.html",
      blocos: { corpo: "parciais/_agenda_corpo.html", ficha: "parciais/_agenda_ficha.html" },
      dados: {
        aba: "agenda",
        titulo: item.titulo,
        subtitulo: `${item.tipo_rotulo} · ${formatarData(item.data, "l, d/m", config.fuso)}`,
        item,
        anexos: await anexosDoItem(banco, item),
        aviso_imagens: AVISOS_DE_IMAGEM[req.query.imagens] ?? null,
        imagens: rotasDasImagens(IMAGENS_DO_ITEM, item.id),
        // Voltar para a semana do item, nao para a semana de hoje.
        semana_do_item: Math.floor(diferencaDias(inicioDaSemana(hojeDaEmpresa(config)), inicioDaSemana(item.data)) / 7),
      },
    });
  });

  /**
   * Arrastar o cartao para outro dia. Manda o dia de destino (data=) e o dia
   * em que a pessoa viu o cartao (de=): se alguem ja o mudou, nao anda.
   */
  app.post(ROTAS.mover_item_agenda, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    const item = id ? await repositorio.obter(banco, "itemagenda", id) : null;
    if (!item) return naoEncontrado(res);

    const para = String(req.body.data ?? "");
    const de = String(req.body.de ?? "") || item.data;
    let moveu = false;
    if (dataValida(para) && dataValida(de)) {
      moveu = para === de ? de === item.data : await servicos.moverItemAgenda(id, de, para);
    }
    return respostaDeMover(req, res, moveu, destinoSeguro(req, url("agenda")));
  });

  registrarImagens(app, ctx, IMAGENS_DO_ITEM);
}
