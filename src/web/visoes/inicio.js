// A visao geral: o que esta aberto, o que vence e o que vai ao ar.

import { visaoGeral } from "../../dominio/consultas.js";
import { ROTAS } from "../rotas.js";
import { exigirLogin } from "../seguranca.js";
import { hojeDaEmpresa, paginaOuBloco } from "./comum.js";

export function registrarInicio(app, ctx) {
  app.get(ROTAS.visao_geral, exigirLogin, async (req, res) =>
    paginaOuBloco(req, res, {
      pagina: "paginas/visao_geral.html",
      blocos: { principal: "parciais/_visao.html" },
      dados: {
        aba: "visao",
        titulo: "Visao geral",
        subtitulo: "o que esta aberto, o que vence e o que vai ao ar",
        ...(await visaoGeral(ctx.banco, hojeDaEmpresa(ctx.config))),
      },
    }));
}
