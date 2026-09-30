// O quadro de demandas, o detalhe de cada uma e o que se faz nela.

import {
  anexosDaDemanda, detalheDaDemanda, historicoDaDemanda, minhaPessoa, quadroDeDemandas,
} from "../../dominio/consultas.js";
import { CANAIS, ETAPAS, MODELOS, rotuloDe } from "../../dominio/modelos.js";
import { pessoaDoUsuario } from "../../dominio/pessoas.js";
import * as repositorio from "../../dominio/repositorio.js";
import { caminhoSeguro, ROTAS, url } from "../rotas.js";
import { DEFINICOES } from "../definicoes.js";
import { Formulario } from "../formulario.js";
import { exigirEdicao, exigirLogin } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";
import { AVISOS_DE_IMAGEM, registrarImagens, respostaDeMover, rotasDasImagens } from "./imagens.js";

// Campos cuja mudanca vale anotar na linha do tempo. Os de fora (observacoes,
// arte) mudam demais e encheriam a linha de ruido sem dizer nada util.
const VIGIADOS = ["titulo", "canal", "etapa", "prioridade", "prazo", "responsavel", "projeto"];

export function registrarDemandas(app, ctx) {
  const { banco, config, servicos } = ctx;

  const IMAGENS_DA_DEMANDA = {
    chave: "demanda",
    pasta: "demandas",
    rotas: { anexar: "anexar_imagens", capa: "capa_imagem", excluir: "excluir_imagem" },
    detalhe: (id) => url("demanda_detalhe", id),
    async aoAnexar({ id, req, guardadas }) {
      const texto = guardadas.length === 1 ? `Anexou a imagem ${guardadas[0].nome}.` : `Anexou ${guardadas.length} imagens.`;
      await servicos.registrarMovimento(id, req.usuario.id, "alteracao", texto);
    },
    async aoRemover({ id, req, anexo }) {
      await servicos.registrarMovimento(id, req.usuario.id, "alteracao", `Removeu a imagem ${anexo.nome}.`);
    },
  };

  /** Como a demanda esta agora, em texto — para comparar antes e depois de salvar. */
  async function retrato(id) {
    const d = await detalheDaDemanda(banco, id, hojeDaEmpresa(config));
    if (!d) return null;
    return {
      titulo: d.titulo,
      canal: d.canal_rotulo || "—",
      etapa: d.etapa_rotulo,
      prioridade: d.prioridade_rotulo,
      prazo: d.prazo ? formatarData(d.prazo, "d/m/Y", config.fuso) : "—",
      responsavel: d.responsavel || "—",
      projeto: d.projeto || "—",
    };
  }

  const ficha = {
    chave: "demanda",
    definicao: "demanda",
    aba: "demandas",
    singular: "demanda",
    artigo: "a",
    volta: "demandas",
    comImagem: true,
    presenca: "demanda",
    // Quem cria ou altera a demanda passa a ser o responsavel por ela.
    automaticos: async (req) => ({ responsavel: await pessoaDoUsuario(banco, servicos, req.usuario) }),
    tituloNovo: "Nova demanda",
    subtituloNovo: "um cartão novo no quadro",
    texto: (o) => o.titulo,
    descreve: (o) => rotuloDe(ETAPAS, o.etapa),
    destinoDepoisDeEditar: (id) => url("demanda_detalhe", id),
    urlExcluir: (id) => url("excluir_demanda", id),
    voltarDaExclusao: (id) => url("demanda_detalhe", id),
    retrato,

    async aoCriar({ id, req, imagem }) {
      await servicos.registrarMovimento(id, req.usuario.id, "criacao", "Demanda criada.");
      if (imagem) await servicos.anexarImagens("demanda", id, req.usuario.id, [imagem]);
    },

    // A capa ja esta entre os anexos; entra de novo so por garantia (ex.: banco antigo).
    async arquivos(id) {
      const linhas = await banco.consultar(
        "SELECT arquivo FROM core_anexo WHERE demanda_id = ? UNION SELECT imagem FROM core_demanda WHERE id = ?",
        [id, id],
      );
      return linhas.map((l) => l.arquivo).filter(Boolean);
    },

    async aoEditar({ id, antes, req }) {
      const depois = await retrato(id);
      if (!antes || !depois) return;
      const rotulos = MODELOS.demanda.campos;
      const mudancas = VIGIADOS.filter((c) => antes[c] !== depois[c]).map(
        (c) => `${rotulos[c].rotulo}: ${antes[c]} para ${depois[c]}`,
      );
      if (mudancas.length) await servicos.registrarMovimento(id, req.usuario.id, "alteracao", mudancas.join("; "));
    },
  };

  app.get(ROTAS.demandas, exigirLogin, async (req, res) => {
    const quadro = await quadroDeDemandas(banco, req.query, minhaPessoa(req.usuario), hojeDaEmpresa(config));
    return paginaOuBloco(req, res, {
      pagina: "paginas/demandas.html",
      blocos: { principal: "parciais/_quadro.html" },
      dados: {
        aba: "demandas",
        titulo: "Demandas",
        subtitulo: "quadro de etapas do time de marketing",
        ...quadro,
        canais: CANAIS,
        eu: minhaPessoa(req.usuario),
      },
    });
  });

  // -------------------------------------------------------------------- CRUD
  //
  // "nova" tem que ser registrada ANTES de "/demandas/:pk/": senao "nova" seria
  // lido como se fosse o numero de uma demanda.

  app.route(ROTAS.criar_demanda).get(exigirEdicao, fluxoDeCriacao(ctx, ficha)).post(exigirEdicao, fluxoDeCriacao(ctx, ficha));
  app.route(ROTAS.editar_demanda).get(exigirEdicao, fluxoDeEdicao(ctx, ficha)).post(exigirEdicao, fluxoDeEdicao(ctx, ficha));
  app.route(ROTAS.excluir_demanda).get(exigirEdicao, fluxoDeExclusao(ctx, ficha)).post(exigirEdicao, fluxoDeExclusao(ctx, ficha));

  // ------------------------------------------------------------------ detalhe

  app.get(ROTAS.demanda_detalhe, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const demanda = id ? await detalheDaDemanda(banco, id, hojeDaEmpresa(config)) : null;
    if (!demanda) return naoEncontrado(res);

    const form = new Formulario(banco, DEFINICOES.comentario, { usuario: req.usuario });
    return paginaOuBloco(req, res, {
      pagina: "paginas/demanda_detalhe.html",
      // Tres pedacos que se atualizam sozinhos. O formulario de comentario fica
      // de fora: trocar o HTML embaixo de quem esta digitando apagaria o texto.
      blocos: {
        corpo: "parciais/_demanda_corpo.html",
        historico: "parciais/_demanda_historico.html",
        ficha: "parciais/_demanda_ficha.html",
      },
      dados: {
        aba: "demandas",
        titulo: demanda.titulo,
        subtitulo: `demanda · ${demanda.projeto || "sem projeto"}`,
        demanda,
        anexos: await anexosDaDemanda(banco, demanda),
        aviso_imagens: AVISOS_DE_IMAGEM[req.query.imagens] ?? null,
        imagens: rotasDasImagens(IMAGENS_DA_DEMANDA, demanda.id),
        etapas: ETAPAS,
        movimentos: await historicoDaDemanda(banco, id),
        campo_comentario: form.campos()[0],
      },
    });
  });

  // ---------------------------------------------------- mover e comentar

  /** Avanca ou volta uma demanda de etapa. Chamado pelos botoes do cartao. */
  app.post(ROTAS.mover_demanda, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    const demanda = id ? await repositorio.obter(banco, "demanda", id) : null;
    if (!demanda) return naoEncontrado(res);

    const etapas = ETAPAS.map(([valor]) => valor);
    const atual = etapas.indexOf(demanda.etapa);
    const destino = String(req.body.para ?? "");
    let nova = demanda.etapa;
    if (etapas.includes(destino)) nova = destino;
    else if (req.body.direcao === "frente" && atual < etapas.length - 1) nova = etapas[atual + 1];
    else if (req.body.direcao === "tras" && atual > 0) nova = etapas[atual - 1];

    // Quem arrasta o cartao diz tambem de onde tirou (de=): se outra pessoa ja o
    // levou para outra etapa, nao anda — a tela recebe 409 e mostra onde ele esta.
    const vista = String(req.body.de ?? "") || demanda.etapa;
    let moveu = nova === demanda.etapa && vista === demanda.etapa;
    if (nova !== demanda.etapa && (await servicos.moverEtapa(id, vista, nova))) {
      moveu = true;
      await servicos.registrarMovimento(
        id, req.usuario.id, "etapa", `${rotuloDe(ETAPAS, demanda.etapa)} para ${rotuloDe(ETAPAS, nova)}`,
      );
    }

    // So volta para a pagina anterior se ela for deste mesmo site.
    let voltar = url("demandas");
    try {
      const origem = new URL(req.headers.referer ?? "");
      if (origem.host === req.headers.host) voltar = caminhoSeguro(origem.pathname + origem.search, voltar);
    } catch {
      /* sem referer valido: fica no quadro */
    }
    return respostaDeMover(req, res, moveu, voltar);
  });

  /** Guarda um recado na linha do tempo. Comentario vazio nao vira movimento. */
  app.post(ROTAS.comentar_demanda, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    if (!id || !(await repositorio.existe(banco, "demanda", id))) return naoEncontrado(res);

    const form = new Formulario(banco, DEFINICOES.comentario, { dados: req.body, usuario: req.usuario });
    if (await form.validar()) {
      await servicos.registrarMovimento(id, req.usuario.id, "comentario", form.valores.texto);
    }
    return res.redirect(url("demanda_detalhe", id));
  });
  // ---------------------------------------------------- imagens (anexos)
  //
  // As tres rotas moram em imagens.js (sao as mesmas da agenda); aqui so o que
  // e da demanda: cada imagem que entra ou sai fica anotada na linha do tempo.

  registrarImagens(app, ctx, IMAGENS_DA_DEMANDA);
}
