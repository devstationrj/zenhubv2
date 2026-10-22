// A esteira mora em cada projeto: kanban, pauta e personalizacao das etapas.
// Os enderecos antigos das listas redirecionam para Projetos. Os ids e links
// de trabalhos continuam validos. A permissao por equipe e mantida; so quem
// administra cria, reordena ou exclui etapas.

import * as esteira from "../../dominio/esteira.js";
import { contaDaPessoa, contasDaEquipe, notificar } from "../../dominio/notificacoes.js";
import { TIPOS_TRABALHO, rotuloDe } from "../../dominio/modelos.js";
import * as repositorio from "../../dominio/repositorio.js";
import { DEFINICOES } from "../definicoes.js";
import { ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirAdministracao, exigirEdicao, exigirLogin } from "../seguranca.js";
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

  async function paginaDoProjeto(req, res, ver) {
    const id = idDe(req.params.pk);
    const projeto = id ? await repositorio.obter(banco, "projeto", id) : null;
    if (!projeto) return naoEncontrado(res);
    const a = await alcance(req);
    const extra = await filtros(req, a);
    extra.filtros.projeto = id;
    const colunas = await esteira.quadroDaEsteira(banco, hoje(), extra.filtros, a);
    const todas = await esteira.etapas(banco, hoje(), id);
    return paginaOuBloco(req, res, {
      pagina: "paginas/projeto.html",
      blocos: { principal: ver === "pauta" ? "parciais/_pauta.html" : ver === "fluxo" ? "parciais/_fluxo.html" : "parciais/_esteira.html", resumo: "parciais/_projeto_resumo.html" },
      dados: { aba: "projetos", titulo: projeto.nome, subtitulo: projeto.descricao || "Etapas, entregas e próximos passos deste projeto.", projeto, ver,
        etapas: ver === "esteira" ? colunas : todas,
        trabalhos: ver === "pauta" ? await esteira.pauta(banco, hoje(), extra.filtros, a) : [],
        total: todas.reduce((n,e) => n+e.total,0), abertas: todas.filter(e=>!e.entregue).reduce((n,e)=>n+e.total,0),
        entregues: todas.filter(e=>e.entregue).reduce((n,e)=>n+e.total,0), atrasadas: todas.reduce((n,e)=>n+e.atrasados,0),
        pode_mexer: a.editar, ...extra },
    });
  }
  app.get(ROTAS.projeto, exigirLogin, (req,res) => paginaDoProjeto(req,res,"esteira"));
  app.get(ROTAS.projeto_pauta, exigirLogin, (req,res) => paginaDoProjeto(req,res,"pauta"));
  app.get(ROTAS.projeto_fluxo, exigirLogin, (req,res) => paginaDoProjeto(req,res,"fluxo"));
  for (const [rota, destino] of [[ROTAS.esteira,"projeto"],[ROTAS.pauta,"projeto_pauta"],[ROTAS.fluxo,"projeto_fluxo"]]) {
    app.get(rota, exigirLogin, async (req,res) => {
      const id = idDe(req.query.projeto);
      return res.redirect(303, id && await repositorio.existe(banco,"projeto",id) ? url(destino,id) : url("projetos"));
    });
  }

  async function formularioDoProjeto(req, res, fluxo, tipo) {
    const instancia = idDe(req.params.pk) ? await repositorio.obter(banco,tipo,idDe(req.params.pk)) : null;
    if (req.params.pk && !instancia) return naoEncontrado(res);
    const e = tipo === "trabalho" ? await banco.um("SELECT projeto_id FROM core_etapa WHERE id = ?", [idDe(req.body?.etapa ?? req.query.etapa) ?? instancia?.etapa_id ?? 0]) : instancia;
    const projetoId = instancia?.projeto_id ?? idDe(req.query.projeto) ?? idDe(req.body?.projeto) ?? e?.projeto_id;
    const projeto = projetoId ? await repositorio.obter(banco,"projeto",projetoId) : null;
    if (projetoId && !projeto) return naoEncontrado(res);
    if (!projeto) return req.method === "GET" ? res.redirect(303,url("projetos")) : res.status(400).send("Escolha o projeto e uma etapa dele.");
    const original = DEFINICOES[tipo];
    const definicao = {
      ...original,
      campos: original.campos.filter(c => c.nome !== "projeto").map(c => c.nome === "etapa" ? {
        ...c,
        opcoesPara: async () => (await esteira.etapas(banco, hoje(), projetoId)).map(e => ({ valor: e.id, rotulo: e.nome })),
      } : c),
      async validar(form) {
        if (original.validar) await original.validar(form);
        if (tipo === "etapa" && form.valores.nome) {
          const existente = await banco.um(
            "SELECT id FROM core_etapa WHERE nome = ? AND projeto_id = ? AND id <> ?",
            [form.valores.nome, projetoId, instancia?.id ?? 0],
          );
          if (existente) form.erros.nome = ["Já existe uma etapa com este nome neste projeto."];
        }
      },
    };
    const base = tipo === "trabalho" ? ficha : fichaDaEtapa;
    const destino = url(tipo === "etapa" ? "projeto_fluxo" : "projeto", projetoId);
    return fluxo(ctx, {
      ...base, aba: "projetos", volta: "projetos", definicao,
      automaticos: () => ({ projeto: projetoId }),
      subtituloNovo: projeto.nome,
      destinoDepoisDeCriar: () => destino,
      ...(tipo === "etapa" ? { destinoDepoisDeEditar: () => destino, voltarDaExclusao: () => destino } : {}),
      destinoDepoisDeExcluir: () => destino,
    })(req, res);
  }

  app.route(ROTAS.criar_trabalho).all(exigirLogin, exigirEdicao, (req,res)=>formularioDoProjeto(req,res,fluxoDeCriacao,"trabalho"));
  app.route(ROTAS.editar_trabalho).all(exigirLogin, exigirEdicao, (req,res)=>formularioDoProjeto(req,res,fluxoDeEdicao,"trabalho"));
  app.route(ROTAS.excluir_trabalho).all(exigirLogin, exigirEdicao, (req,res)=>formularioDoProjeto(req,res,fluxoDeExclusao,"trabalho"));

  app.get(ROTAS.trabalho_detalhe, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const a = await alcance(req);
    const t = id ? await esteira.detalheDoTrabalho(banco, id, hoje(), a) : null;
    if (!t) return naoEncontrado(res);
    return paginaOuBloco(req, res, {
      pagina: "paginas/trabalho_detalhe.html",
      blocos: { principal: "parciais/_trabalho.html" },
      dados: {
        aba: "projetos",
        projeto: t.projeto_id ? await repositorio.obter(banco,"projeto",t.projeto_id) : null,
        titulo: t.titulo,
        subtitulo: `${t.tipo_rotulo} · ${t.etapa}${t.prazo ? ` · prazo ${formatarData(t.prazo, "d/m", config.fuso)}` : ""}`,
        t,
        etapas: await esteira.etapas(banco, hoje(), t.etapa_projeto_id),
      },
    });
  });

  /** Arrastar: outra etapa e/ou outra posicao. */
  app.post(ROTAS.mover_trabalho, exigirLogin, exigirEdicao, async (req, res) => {
    const id = idDe(req.params.pk);
    const t = id ? await repositorio.obter(banco, "trabalho", id) : null;
    if (!t) return naoEncontrado(res);
    if (!confere(req, res, await alcance(req), t)) return;
    const para = idDe(req.body.etapa);
    if (!para || !(await repositorio.existe(banco, "etapa", para))) return naoEncontrado(res);
    const de = idDe(req.body.de) ?? t.etapa_id;
    const moveu = await gravar.moverTrabalho(id, de, para, idDe(req.body.antes));
    if (moveu && para !== de) await avisarEquipeDaEtapa(req, id, t.titulo, para);
    return respostaDeMover(req, res, moveu, destinoSeguro(req, t.projeto_id ? url("projeto",t.projeto_id) : url("projetos")));
  });

  /** Aprovar, reprovar, pendente ou tirar (valor=""). */
  app.post(ROTAS.aprovar_trabalho, exigirLogin, exigirEdicao, async (req, res) => {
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

  const fichaDaEtapa = {
    chave: "etapa",
    definicao: "etapa",
    aba: "fluxo",
    singular: "etapa",
    artigo: "a",
    volta: "fluxo",
    tituloNovo: "Nova etapa",
    subtituloNovo: "Entra no fim da esteira deste projeto; ajuste a ordem na aba Etapas.",
    texto: (o) => o.nome,
    descreve: (o) => o.descricao || "",
    urlExcluir: (id) => url("excluir_etapa", id),
    voltarDaExclusao: () => url("fluxo"),
    async aoCriar({ id }) {
      await gravar.acomodarEtapa(id);
    },
  };
  app.route(ROTAS.criar_etapa).all(exigirLogin, exigirAdministracao, (req,res)=>formularioDoProjeto(req,res,fluxoDeCriacao,"etapa"));
  app.route(ROTAS.editar_etapa).all(exigirLogin, exigirAdministracao, (req,res)=>formularioDoProjeto(req,res,fluxoDeEdicao,"etapa"));

  // Apagar uma etapa leva os trabalhos dela para a vizinha: tela propria, nao a generica.
  app.route(ROTAS.excluir_etapa).all(exigirLogin, exigirAdministracao, async (req, res) => {
    const id = idDe(req.params.pk);
    const etapa = id ? await esteira.etapaPorId(banco, id, hoje()) : null;
    if (!etapa) return naoEncontrado(res);
    const vizinha = await esteira.vizinhaDe(banco, id);
    if (req.method === "POST") {
      if (!vizinha) return naoEncontrado(res, "A última etapa da esteira não pode ser apagada.");
      await gravar.excluirEtapa(id);
      return res.redirect(etapa.projeto_id ? url("projeto_fluxo",etapa.projeto_id) : url("projetos"));
    }
    return res.renderizar("paginas/confirmar_exclusao.html", {
      aba: "projetos",
      titulo: "Excluir etapa",
      subtitulo: "confirme antes — não dá para desfazer",
      objeto_texto: etapa.nome,
      descricao: vizinha
        ? (etapa.total ? `${etapa.total} ${etapa.total === 1 ? "trabalho vai" : "trabalhos vão"} para a etapa ${vizinha.nome}` : "a etapa está vazia")
        : "é a última etapa: não pode ser apagada",
      voltar_para: etapa.projeto_id ? url("projeto_fluxo",etapa.projeto_id) : url("projetos"),
    });
  });

  app.post(ROTAS.mover_etapa, exigirLogin, exigirAdministracao, async (req, res) => {
    const id = idDe(req.params.pk);
    if (!id || !(await repositorio.existe(banco, "etapa", id))) return naoEncontrado(res);
    await gravar.moverEtapa(id, String(req.body.direcao ?? ""));
    const etapa = await banco.um("SELECT projeto_id FROM core_etapa WHERE id = ?",[id]);
    return res.redirect(etapa?.projeto_id ? url("projeto_fluxo",etapa.projeto_id) : url("projetos"));
  });

}
