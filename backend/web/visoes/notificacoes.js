// O sino: a pagina de notificacoes, o bloco do topo (em toda tela) e os
// atalhos "abrir" (marca como lida e leva ao link) e "ler todas".

import * as notificacoes from "../../dominio/notificacoes.js";
import { caminhoSeguro, ROTAS, url } from "../rotas.js";
import { ehChamadaDeFundo, exigirLogin } from "../seguranca.js";
import { idDe, naoEncontrado, paginaOuBloco } from "./comum.js";

export function registrarNotificacoes(app, ctx) {
  const { banco, hub } = ctx;

  app.get(ROTAS.notificacoes, exigirLogin, async (req, res) => {
    const lista = await notificacoes.listar(banco, req.usuario.id, { limite: req.query.parcial === "sino" ? 8 : 100 });
    const nao_lidas = lista.filter((n) => !n.lida).length;
    return paginaOuBloco(req, res, {
      pagina: "paginas/notificacoes.html",
      blocos: { principal: "parciais/_notificacoes.html", sino: "parciais/_sino.html" },
      dados: {
        aba: "notificacoes",
        titulo: "Notificações",
        subtitulo: nao_lidas ? `${nao_lidas} ${nao_lidas === 1 ? "nova" : "novas"}` : "nada novo por enquanto",
        notificacoes: lista,
        nao_lidas,
      },
    });
  });

  app.post(ROTAS.ler_notificacoes, exigirLogin, async (req, res) => {
    await notificacoes.marcarLidas(banco, hub, req.usuario.id);
    if (ehChamadaDeFundo(req)) return res.status(204).end();
    return res.redirect(caminhoSeguro(req.body.next, url("notificacoes")));
  });

  app.get(ROTAS.abrir_notificacao, exigirLogin, async (req, res) => {
    const id = idDe(req.params.pk);
    const link = id ? await notificacoes.abrir(banco, hub, req.usuario.id, id) : null;
    if (link === null) return naoEncontrado(res);
    return res.redirect(caminhoSeguro(link, url("notificacoes")));
  });
}
