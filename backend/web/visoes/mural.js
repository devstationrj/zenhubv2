// O Mural: avisos para toda a empresa ou para uma equipe. Ler mora em
// dominio/mural.js; gravar passa por servicos (o aviso e um cadastro comum).
// E uma aba em desenvolvimento (exigirAba). Escrever e de quem edita; mexer num
// aviso e de quem o escreveu ou de quem administra (404 para os outros).

import * as mural from "../../dominio/mural.js";
import { contasDaEquipe, notificar, todasAsContas } from "../../dominio/notificacoes.js";
import { ROTAS, url } from "../rotas.js";
import { exigirAba, exigirAdministracao, exigirEdicao } from "../seguranca.js";
import { formatarData } from "../templates.js";
import { fluxoDeCriacao, fluxoDeEdicao, fluxoDeExclusao } from "./crud.js";
import { idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarMural(app, ctx) {
  const { banco, hub } = ctx;

  const ficha = {
    chave: "aviso",
    definicao: "aviso",
    aba: "mural",
    singular: "aviso",
    artigo: "o",
    volta: "mural",
    tituloNovo: "Novo aviso no mural",
    subtituloNovo: "para toda a empresa ou para uma equipe sua",
    // Quem edita um aviso precisa ve-lo E ser o autor (ou administrar).
    podeMexer: async (req, instancia) => mural.podeMexerNoAviso(req.usuario, instancia) && Boolean(await mural.avisoPorId(banco, req.usuario, instancia.id)),
    texto: (o) => o.titulo,
    descreve: (o, fuso) => `publicado em ${formatarData(o.criado_em, "d/m/Y", fuso)}`,
    urlExcluir: (id) => url("excluir_aviso", id),
    voltarDaExclusao: () => url("mural"),
    async aoCriar({ id, req }) {
      await banco.executar("UPDATE core_aviso SET criado_por_id = ? WHERE id = ?", [req.usuario.id, id]);
      const a = await banco.um("SELECT titulo, equipe_id FROM core_aviso WHERE id = ?", [id]);
      const contas = a.equipe_id ? await contasDaEquipe(banco, a.equipe_id) : await todasAsContas(banco);
      await notificar(banco, hub, contas, { tipo: "mural", texto: `${req.usuario.nome} publicou no mural: ${a.titulo}`, link: url("mural") }, { exceto: req.usuario.id });
    },
  };

  app.get(ROTAS.mural, exigirAba("mural"), async (req, res) => {
    const pedido = String(req.query.equipe ?? "");
    const equipe = pedido === "empresa" ? "empresa" : idDe(pedido);
    const minhas = await mural.equipesDoMural(banco, req.usuario);
    const equipes = await banco.consultar(
      minhas === null ? "SELECT id, nome, cor FROM core_equipe ORDER BY nome"
        : `SELECT id, nome, cor FROM core_equipe WHERE id IN (${minhas.length ? minhas.map(() => "?").join(",") : "0"}) ORDER BY nome`,
      minhas ?? [],
    );
    const lista = await mural.avisos(banco, req.usuario, { equipe });
    return paginaOuBloco(req, res, {
      pagina: "paginas/mural.html",
      blocos: { principal: "parciais/_mural.html" },
      dados: {
        aba: "mural",
        titulo: "Mural",
        subtitulo: "avisos para toda a empresa e para as suas equipes",
        avisos: lista,
        equipes_filtro: equipes,
        filtro: pedido,
      },
    });
  });

  app.route(ROTAS.criar_aviso).all(exigirAba("mural"), exigirEdicao, fluxoDeCriacao(ctx, ficha));
  app.route(ROTAS.editar_aviso).all(exigirAba("mural"), exigirEdicao, fluxoDeEdicao(ctx, ficha));
  app.route(ROTAS.excluir_aviso).all(exigirAba("mural"), exigirEdicao, fluxoDeExclusao(ctx, ficha));

  app.post(ROTAS.fixar_aviso, exigirAba("mural"), exigirAdministracao, async (req, res) => {
    const id = idDe(req.params.pk);
    const r = id ? await mural.alternarFixado(banco, id) : null;
    if (r === null) return naoEncontrado(res);
    hub.publicarVarios(["mural", "visao"]);
    return res.redirect(url("mural"));
  });

}
