// A esteira de producao: Esteira (kanban por etapa), Pauta (a lista) e Zen Fluxo
// (as etapas em sequencia, com a equipe que recebe em cada passo). Ler e gravar
// moram em dominio/esteira.js; aqui ficam as telas e as rotas.
//
// Sao abas em desenvolvimento (exigirAba): quem nao as ve recebe 404. Quem pode
// mexer num trabalho e a regra por equipe (podeMexerNoTrabalho): 403 para quem
// nao pode. Etapas sao de quem administra.

import * as esteira from "../../dominio/esteira.js";
import { contaDaPessoa, contasDaEquipe, notificar } from "../../dominio/notificacoes.js";
import { TIPOS_TRABALHO, rotuloDe } from "../../dominio/modelos.js";
import * as repositorio from "../../dominio/repositorio.js";
import { ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAba, exigirAdministracao, exigirEdicao } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { destinoSeguro, hojeDaEmpresa, idDe, naoEncontrado, paginaOuBloco } from "./comum.js";
import { respostaDeMover } from "./imagens.js";

const SEM_PERMISSAO = "Este trabalho é de outra equipe: só ela (e quem administra) mexe nele.";

export function registrarEsteira(app, ctx) {
  const { banco, config } = ctx;
  const gravar = esteira.criarGravacoesDaEsteira({ banco, hub: ctx.hub });
  const hoje = () => hojeDaEmpresa(config);
  const alcance = (req) => esteira.alcanceNaEsteira(banco, req.usuario);

  // O sino. Quem fez nunca e avisado do que acabou de fazer (`exceto`).
  const aspas = (t) => `“${String(t).length > 60 ? `${String(t).slice(0, 59)}…` : t}”`;
  async function avisarResponsavel(req, id, titulo, responsavelId, anterior = null) {
    if (!responsavelId || responsavelId === anterior) return;
    const conta = await contaDaPessoa(banco, responsavelId);
    if (conta) await notificar(banco, ctx.hub, [conta], { tipo: "trabalho", texto: `${req.usuario.nome} pôs ${aspas(titulo)} no seu nome`, link: url("trabalho_detalhe", id) }, { exceto: req.usuario.id });
  }
  async function avisarEquipeDaEtapa(req, id, titulo, etapaId) {
    const etapa = await banco.um("SELECT nome, equipe_id FROM core_etapa WHERE id = ?", [etapaId]);
    if (!etapa?.equipe_id) return;
    await notificar(banco, ctx.hub, await contasDaEquipe(banco, etapa.equipe_id), { tipo: "trabalho", texto: `${aspas(titulo)} chegou em ${etapa.nome}: é a vez da sua equipe`, link: url("trabalho_detalhe", id) }, { exceto: req.usuario.id });
  }

  /** Pode mexer neste trabalho? Senao ja respondeu 403. */
  function confere(req, res, a, trabalho) {
    if (esteira.podeMexerNoTrabalho(a, trabalho)) return true;
    if (ehChamadaDeFundo(req)) res.status(403).json({ ok: false, erro: SEM_PERMISSAO });
    else res.status(403).renderizar("erros/403.html", { titulo: "Sem permissão", mensagem: SEM_PERMISSAO });
    return false;
  }

  /** Os filtros da tela e as listas para os seletores. */
  async function filtros(req, a) {
    const f = esteira.filtrosDe(req.query, a);
    const equipes = await banco.consultar("SELECT id, nome, cor FROM core_equipe ORDER BY nome");
    const pessoas = await banco.consultar("SELECT id, nome FROM core_responsavel WHERE ativo = 1 ORDER BY nome");
    return { filtros: f, so: String(req.query.so ?? ""), equipes_filtro: equipes, pessoas_filtro: pessoas };
  }

  // A regra por equipe entra nas tres telas de cadastro pelo gancho podeMexer.
  const ficha = {
    chave: "trabalho",
    definicao: "trabalho",
    aba: "esteira",
    singular: "trabalho",
    artigo: "o",
    volta: "esteira",
    presenca: "trabalho",
    tituloNovo: "Novo trabalho na esteira",
    subtituloNovo: "um post, um vídeo, uma campanha: o que vai andar pelas etapas",
    iniciais: (req) => (idDe(req.query.etapa) ? { etapa: idDe(req.query.etapa) } : {}),
    podeMexer: async (req, instancia) => esteira.podeMexerNoTrabalho(await alcance(req), instancia),
    texto: (o) => o.titulo,
    descreve: (o, fuso) => `${rotuloDe(TIPOS_TRABALHO, o.tipo)}${o.prazo ? ` · prazo ${formatarData(o.prazo, "d/m/Y", fuso)}` : ""}`,
    urlExcluir: (id) => url("excluir_trabalho", id),
    voltarDaExclusao: (id) => url("trabalho_detalhe", id),
    destinoDepoisDeEditar: (id) => url("trabalho_detalhe", id),
    retrato: (id) => repositorio.obter(banco, "trabalho", id),
    async aoCriar({ id, req }) {
      await gravar.acomodar(id, req.usuario.id);
      const t = await repositorio.obter(banco, "trabalho", id);
      await avisarResponsavel(req, id, t.titulo, t.responsavel_id);
      await avisarEquipeDaEtapa(req, id, t.titulo, t.etapa_id);
    },
    async aoEditar({ id, antes, req }) {
      const t = await repositorio.obter(banco, "trabalho", id);
      await avisarResponsavel(req, id, t.titulo, t.responsavel_id, antes?.responsavel_id ?? null);
      if (antes && antes.etapa_id !== t.etapa_id) await avisarEquipeDaEtapa(req, id, t.titulo, t.etapa_id);
    },
  };

  // Quem cria escolhe a equipe: um editor so pode por o trabalho numa equipe dele
  // (o formulario so oferece essas), e a validacao do campo garante.

  // --------------------------------------------------------------- esteira

  app.get(ROTAS.esteira, exigirAba("esteira"), async (req, res) => {
    const a = await alcance(req);
    const extra = await filtros(req, a);
    return paginaOuBloco(req, res, {
      pagina: "paginas/esteira.html",
      blocos: { principal: "parciais/_esteira.html" },
      dados: {
        aba: "esteira",
        titulo: "Esteira",
        subtitulo: "o trabalho andando de etapa em etapa, do pedido à publicação",
        etapas: await esteira.quadroDaEsteira(banco, hoje(), extra.filtros, a),
        pode_mexer: a.editar,
        ...extra,
      },
    });
  });

  app.route(ROTAS.criar_trabalho).all(exigirAba("esteira"), exigirEdicao, fluxoDeCriacao(ctx, ficha));
  app.route(ROTAS.editar_trabalho).all(exigirAba("esteira"), exigirEdicao, fluxoDeEdicao(ctx, ficha));
  app.route(ROTAS.excluir_trabalho).all(exigirAba("esteira"), exigirEdicao, fluxoDeExclusao(ctx, ficha));

  app.get(ROTAS.trabalho_detalhe, exigirAba("esteira"), async (req, res) => {
    const id = idDe(req.params.pk);
    const a = await alcance(req);
    const t = id ? await esteira.detalheDoTrabalho(banco, id, hoje(), a) : null;
    if (!t) return naoEncontrado(res);
    return paginaOuBloco(req, res, {
      pagina: "paginas/trabalho_detalhe.html",
      blocos: { principal: "parciais/_trabalho.html" },
      dados: {
        aba: "esteira",
        titulo: t.titulo,
        subtitulo: `${t.tipo_rotulo} · ${t.etapa}${t.prazo ? ` · prazo ${formatarData(t.prazo, "d/m", config.fuso)}` : ""}`,
        t,
        etapas: await esteira.etapas(banco, hoje()),
      },
    });
  });

  /** Arrastar: outra etapa e/ou outra posicao. */
  app.post(ROTAS.mover_trabalho, exigirAba("esteira"), exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    const t = id ? await repositorio.obter(banco, "trabalho", id) : null;
    if (!t) return naoEncontrado(res);
    if (!confere(req, res, await alcance(req), t)) return;
    const para = idDe(req.body.etapa);
    if (!para || !(await repositorio.existe(banco, "etapa", para))) return naoEncontrado(res);
    const de = idDe(req.body.de) ?? t.etapa_id;
    const moveu = await gravar.moverTrabalho(id, de, para, idDe(req.body.antes));
    if (moveu && para !== de) await avisarEquipeDaEtapa(req, id, t.titulo, para);
    return respostaDeMover(req, res, moveu, destinoSeguro(req, url("esteira")));
  });

  /** Aprovar, reprovar, pendente ou tirar (valor=""). */
  app.post(ROTAS.aprovar_trabalho, exigirAba("esteira"), exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    const t = id ? await repositorio.obter(banco, "trabalho", id) : null;
    if (!t) return naoEncontrado(res);
    if (!confere(req, res, await alcance(req), t)) return;
    const valor = String(req.body.valor ?? "");
    const ok = await gravar.definirAprovacao(id, valor);
    if (ok && valor && t.responsavel_id) {
      const conta = await contaDaPessoa(banco, t.responsavel_id);
      const frase = { aprovado: "aprovou", reprovado: "reprovou", pendente: "deixou pendente" }[valor];
      if (conta) await notificar(banco, ctx.hub, [conta], { tipo: "aprovacao", texto: `${req.usuario.nome} ${frase} ${aspas(t.titulo)}`, link: url("trabalho_detalhe", id) }, { exceto: req.usuario.id });
    }
    if (ehChamadaDeFundo(req)) return res.status(ok ? 204 : 409).end();
    return res.redirect(destinoSeguro(req, url("trabalho_detalhe", id)));
  });

  // ----------------------------------------------------------------- pauta

  app.get(ROTAS.pauta, exigirAba("pauta"), async (req, res) => {
    const a = await alcance(req);
    const extra = await filtros(req, a);
    const lista = await esteira.pauta(banco, hoje(), extra.filtros, a);
    return paginaOuBloco(req, res, {
      pagina: "paginas/pauta.html",
      blocos: { principal: "parciais/_pauta.html" },
      dados: {
        aba: "pauta",
        titulo: "Pauta",
        subtitulo: `${lista.length} ${lista.length === 1 ? "trabalho" : "trabalhos"} · do prazo mais perto ao mais longe`,
        trabalhos: lista,
        etapas: await esteira.etapas(banco, hoje()),
        pode_mexer: a.editar,
        ...extra,
      },
    });
  });

  // ------------------------------------------------------------- zen fluxo

  app.get(ROTAS.fluxo, exigirAba("fluxo"), async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/fluxo.html",
      blocos: { principal: "parciais/_fluxo.html" },
      dados: {
        aba: "fluxo",
        titulo: "Zen Fluxo",
        subtitulo: "as etapas em sequência e quem recebe o trabalho em cada passo",
        etapas: await esteira.etapas(banco, hoje()),
        total: Number((await banco.um("SELECT COUNT(*) AS n FROM core_trabalho")).n),
      },
    }));

  const fichaDaEtapa = {
    chave: "etapa",
    definicao: "etapa",
    aba: "fluxo",
    singular: "etapa",
    artigo: "a",
    volta: "fluxo",
    tituloNovo: "Nova etapa",
    subtituloNovo: "entra no fim da esteira; mova depois pelo Zen Fluxo",
    texto: (o) => o.nome,
    descreve: (o) => o.descricao || "",
    urlExcluir: (id) => url("excluir_etapa", id),
    voltarDaExclusao: () => url("fluxo"),
    async aoCriar({ id }) {
      await gravar.acomodarEtapa(id);
    },
  };
  app.route(ROTAS.criar_etapa).all(exigirAba("fluxo"), exigirAdministracao, fluxoDeCriacao(ctx, fichaDaEtapa));
  app.route(ROTAS.editar_etapa).all(exigirAba("fluxo"), exigirAdministracao, fluxoDeEdicao(ctx, fichaDaEtapa));

  // Apagar uma etapa leva os trabalhos dela para a vizinha: tela propria, nao a generica.
  app.route(ROTAS.excluir_etapa).all(exigirAba("fluxo"), exigirAdministracao, async (req, res) => {
    const id = idDe(req.params.pk);
    const etapa = id ? await esteira.etapaPorId(banco, id, hoje()) : null;
    if (!etapa) return naoEncontrado(res);
    const vizinha = await esteira.vizinhaDe(banco, id);
    if (req.method === "POST") {
      if (!vizinha) return naoEncontrado(res, "A última etapa da esteira não pode ser apagada.");
      await gravar.excluirEtapa(id);
      return res.redirect(url("fluxo"));
    }
    return res.renderizar("paginas/confirmar_exclusao.html", {
      aba: "fluxo",
      titulo: "Excluir etapa",
      subtitulo: "confirme antes — não dá para desfazer",
      objeto_texto: etapa.nome,
      descricao: vizinha
        ? (etapa.total ? `${etapa.total} ${etapa.total === 1 ? "trabalho vai" : "trabalhos vão"} para a etapa ${vizinha.nome}` : "a etapa está vazia")
        : "é a última etapa: não pode ser apagada",
      voltar_para: url("fluxo"),
    });
  });

  app.post(ROTAS.mover_etapa, exigirAba("fluxo"), exigirAdministracao, async (req, res) => {
    const id = idDe(req.params.pk);
    if (!id || !(await repositorio.existe(banco, "etapa", id))) return naoEncontrado(res);
    await gravar.moverEtapa(id, String(req.body.direcao ?? ""));
    return res.redirect(url("fluxo"));
  });

}
