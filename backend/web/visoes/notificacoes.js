// O sino: a pagina de notificacoes, o bloco do topo (em toda tela) e os
// atalhos "abrir" (marca como lida e leva ao link) e "ler todas".

import * as notificacoes from "../../dominio/notificacoes.js";
import { mensagensNaoLidas } from "../../dominio/chat.js";
import { caminhoSeguro, ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirLogin } from "../seguranca.js";
import { idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarNotificacoes(app, ctx) {
  const { banco, hub } = ctx;

  // Cada tipo do sino so aparece para quem ve a aba dele (agenda; demanda -> Demandas).
  const tiposVisiveis = (req) => notificacoes.TIPOS_NO_SINO.filter((t) => req.veAba(t === "demanda" ? "demandas" : "agenda"));
  app.get(ROTAS.notificacoes, exigirLogin, async (req, res) => {
    const tipos = tiposVisiveis(req);
    const [lista, nao_lidas, chat_nao_lidas] = await Promise.all([
      tipos.length ? notificacoes.listar(banco, req.usuario.id, { limite: req.query.parcial === "sino" ? 8 : 100, tipos }) : [],
      tipos.length ? notificacoes.naoLidas(banco, req.usuario.id, { tipos }) : 0,
      req.veAba("chat") ? mensagensNaoLidas(banco, req.usuario) : 0,
    ]);
    return paginaOuBloco(req, res, {
      pagina: "paginas/notificacoes.html",
      blocos: { principal: "parciais/_notificacoes.html", sino: "parciais/_sino.html" },
      dados: {
        aba: "notificacoes",
        titulo: "Notificações",
        subtitulo: nao_lidas ? `${nao_lidas} ${nao_lidas === 1 ? "aviso novo" : "avisos novos"} da agenda e das demandas` : chat_nao_lidas ? `${chat_nao_lidas} ${chat_nao_lidas === 1 ? "mensagem não lida" : "mensagens não lidas"} no chat` : "nada novo por enquanto",
        notificacoes: lista,
        tem_lidas: lista.some(n => n.lida),
        nao_lidas,
        chat_nao_lidas,
        total_notificacoes: nao_lidas + (chat_nao_lidas > 0 ? 1 : 0),
        push_ativo: Boolean(ctx.push?.ativo),
      },
    });
  });

  app.post(ROTAS.ler_notificacoes, exigirLogin, async (req, res) => {
    await notificacoes.marcarLidas(banco, hub, req.usuario.id, null, { tipos: tiposVisiveis(req) });
    if (ehChamadaDeFundo(req)) return res.status(204).end();
    return res.redirect(caminhoSeguro(req.body.next, url("notificacoes")));
  });

  app.get(ROTAS.abrir_notificacao, exigirLogin, async (req, res) => {
    const tipos = tiposVisiveis(req);
    if (!tipos.length) return naoEncontrado(res);
    const id = idDe(req.params.pk);
    const link = id ? await notificacoes.abrir(banco, hub, req.usuario.id, id, { tipos }) : null;
    if (link === null) return naoEncontrado(res);
    return res.redirect(caminhoSeguro(link, url("notificacoes")));
  });
}
