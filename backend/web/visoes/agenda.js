// A agenda — em calendario do mes (o padrao), em semana ou em lista —, o
// cadastro dos itens, a tela de cada item (com imagens, como a demanda) e o
// arrastar de um dia para outro.
//
// Cada item diz quem o ve (todo mundo, uma equipe ou so quem criou); a regra
// esta em consultas.js (alcanceDaAgenda) e vale para TODAS as rotas daqui: quem
// nao ve o item recebe 404, como se ele nao existisse.

import {
  alcanceDaAgenda, anexosDoItem, detalheDoItem, listaDaAgenda, mesDaAgenda, semanaDaAgenda,
} from "../../dominio/consultas.js";
import { TIPOS_AGENDA, rotuloDe } from "../../dominio/modelos.js";
import { contasDaEquipe, notificar } from "../../dominio/notificacoes.js";
import { pessoaDoUsuario } from "../../dominio/pessoas.js";
import { dataValida } from "../../dominio/tempo.js";
import { ROTAS, url } from "../rotas.js";
import { exigirEdicao, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { destinoSeguro, hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";
import { AVISOS_DE_IMAGEM, registrarImagens, respostaDeMover, rotasDasImagens } from "./imagens.js";

const VISOES = ["mes", "semana", "lista"];

export function registrarAgenda(app, ctx) {
  const { banco, config, servicos } = ctx;

  /** Esta conta ve este item? (null quando nao.) */
  const itemVisivel = (req, id) => detalheDoItem(banco, id, alcanceDaAgenda(req.usuario));

  const IMAGENS_DO_ITEM = {
    chave: "itemagenda",
    pasta: "agenda",
    rotas: { anexar: "anexar_imagens_agenda", capa: "capa_imagem_agenda", excluir: "excluir_imagem_agenda" },
    detalhe: (id) => url("item_agenda_detalhe", id),
    podeMexer: async (req, id) => Boolean(await itemVisivel(req, id)),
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
    podeMexer: (req, instancia) => itemVisivel(req, instancia.id),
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
      // Item para uma equipe: os membros ficam sabendo pelo sino.
      const item = await banco.um("SELECT titulo, data, visibilidade, equipe_id FROM core_itemagenda WHERE id = ?", [id]);
      if (item?.visibilidade === "equipe" && item.equipe_id) {
        await notificar(banco, ctx.hub, await contasDaEquipe(banco, item.equipe_id), { tipo: "agenda", texto: `${req.usuario.nome} pôs na agenda da equipe: ${item.titulo} (${formatarData(item.data, "d/m", config.fuso)})`, link: url("item_agenda_detalhe", id) }, { exceto: req.usuario.id });
      }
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

  /**
   * A agenda. ?ver=mes (padrao) | semana | lista. Um ?semana= sozinho (os
   * enderecos antigos) continua abrindo a semana.
   */
  app.get(ROTAS.agenda, exigirLogin, async (req, res) => {
    const hoje = hojeDaEmpresa(config);
    const alcance = alcanceDaAgenda(req.usuario);
    const pedida = String(req.query.ver ?? "");
    const ver = VISOES.includes(pedida) ? pedida : (req.query.semana !== undefined ? "semana" : "mes");

    let dados;
    let bloco;
    if (ver === "semana") {
      const semana = await semanaDaAgenda(banco, hoje, req.query.semana, alcance);
      bloco = "parciais/_agenda_semana.html";
      dados = {
        ...semana,
        subtitulo: `semana de ${formatarData(semana.inicio, "d/m", config.fuso)} a ${formatarData(semana.fim, "d/m", config.fuso)}`,
        rotulo_periodo: `${formatarData(semana.inicio, "d/m", config.fuso)} – ${formatarData(semana.fim, "d/m", config.fuso)}`,
        anterior: `?ver=semana&semana=${semana.semana_anterior}`,
        proximo: `?ver=semana&semana=${semana.semana_proxima}`,
        voltar: `?ver=semana&semana=${semana.deslocamento}`,
      };
    } else if (ver === "lista") {
      const lista = await listaDaAgenda(banco, hoje, alcance);
      bloco = "parciais/_agenda_lista.html";
      dados = {
        ...lista,
        subtitulo: `os próximos 90 dias · ${lista.total} ${lista.total === 1 ? "item" : "itens"}`,
        rotulo_periodo: `de ${formatarData(lista.inicio, "d/m", config.fuso)} a ${formatarData(lista.fim, "d/m", config.fuso)}`,
        voltar: "?ver=lista",
      };
    } else {
      const mes = await mesDaAgenda(banco, hoje, req.query.mes, alcance);
      bloco = "parciais/_agenda_mes.html";
      const nome = `${formatarData(mes.primeiro, "F", config.fuso)} de ${formatarData(mes.primeiro, "Y", config.fuso)}`;
      dados = {
        ...mes,
        subtitulo: `${nome} · ${mes.total} ${mes.total === 1 ? "item" : "itens"} que você vê`,
        rotulo_periodo: nome,
        anterior: `?ver=mes&mes=${mes.mes_anterior}`,
        proximo: `?ver=mes&mes=${mes.mes_proximo}`,
        voltar: `?ver=mes&mes=${mes.mes}`,
      };
    }

    return paginaOuBloco(req, res, {
      pagina: "paginas/agenda.html",
      blocos: { principal: bloco },
      dados: { aba: "agenda", titulo: "Agenda", ver, hoje, ...dados },
    });
  });

  // "nova" tem que ser registrada ANTES de "/agenda/:pk/": senao "nova" seria
  // lido como se fosse o numero de um item.
  app.route(ROTAS.criar_item_agenda).get(exigirEdicao, fluxoDeCriacao(ctx, ficha)).post(exigirEdicao, fluxoDeCriacao(ctx, ficha));
  app.route(ROTAS.editar_item_agenda).get(exigirEdicao, fluxoDeEdicao(ctx, ficha)).post(exigirEdicao, fluxoDeEdicao(ctx, ficha));
  app.route(ROTAS.excluir_item_agenda).get(exigirEdicao, fluxoDeExclusao(ctx, ficha)).post(exigirEdicao, fluxoDeExclusao(ctx, ficha));

  // A tela do item: capa grande, imagens e descricao. Abrir e leitura — a
  // Diretoria tambem ve a arte do post (se o item e dela de ver).
  app.get(ROTAS.item_agenda_detalhe, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const item = id ? await itemVisivel(req, id) : null;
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
        // Voltar para o mes do item, nao para o de hoje.
        mes_do_item: item.data.slice(0, 7),
      },
    });
  });

  /**
   * Arrastar o cartao para outro dia. Manda o dia de destino (data=) e o dia
   * em que a pessoa viu o cartao (de=): se alguem ja o mudou, nao anda.
   */
  app.post(ROTAS.mover_item_agenda, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    const item = id ? await itemVisivel(req, id) : null;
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
