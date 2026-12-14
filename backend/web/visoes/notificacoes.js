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
  const tiposVisiveis = notificacoes.tiposVisiveis;
  app.get(ROTAS.notificacoes, exigirLogin, async (req, res) => {
    const tipos = tiposVisiveis(req);
    const sino=req.query.parcial==="sino",estado=!sino&&["nao_lidas","lidas","adiadas"].includes(req.query.estado)?req.query.estado:"todos";
    const categoria=!sino&&typeof req.query.categoria==="string"?req.query.categoria:"";
    const filtrados=categoria?tipos.filter(t=>t===categoria):tipos;
    const [lista, nao_lidas, chat_nao_lidas,prefs] = await Promise.all([
      filtrados.length ? notificacoes.listar(banco, req.usuario.id, { limite: sino?8:100, tipos:filtrados,estado }) : [],
      req.resumoSino?.agenda ?? (tipos.length ? notificacoes.naoLidas(banco, req.usuario.id, { tipos }) : 0),
      req.resumoSino?.chat ?? (req.veAba("chat") ? mensagensNaoLidas(banco, req.usuario) : 0),
      req.resumoSino?.prefs ?? notificacoes.preferencias(banco,req.usuario.id),
    ]);
    res.set("Cache-Control","private, no-store");
    return paginaOuBloco(req, res, {
      pagina: "paginas/notificacoes.html",
      blocos: { principal: "parciais/_notificacoes.html", sino: "parciais/_sino.html" },
      dados: {
        aba: "notificacoes",
        titulo: "Notificações",
        subtitulo: nao_lidas ? `${nao_lidas} ${nao_lidas === 1 ? "aviso novo" : "avisos novos"}` : chat_nao_lidas ? `${chat_nao_lidas} ${chat_nao_lidas === 1 ? "mensagem não lida" : "mensagens não lidas"} no chat` : "nada novo por enquanto",
        notificacoes: lista,
        grupos:notificacoes.organizarCentral(lista,{agrupar:prefs.agrupar}),
        categorias:tipos.map(id=>({id,nome:notificacoes.categoriasNotificacao[id]})),categoria,estado,prefs,silencio_ativo:prefs.silencio_ate>Date.now(),
        chat_visivel:!categoria&&["todos","nao_lidas"].includes(estado),
        silencio_ate:prefs.silencio_ate,
        tem_lidas: lista.some(n => n.lida),
        nao_lidas,
        chat_nao_lidas,
        total_notificacoes: nao_lidas + (chat_nao_lidas > 0 ? 1 : 0),
        push_ativo: Boolean(ctx.push?.ativo),
      },
    });
  });

  app.post(ROTAS.preferencias_notificacoes,exigirLogin,async(req,res)=>{
    const minutos=req.body.minutos===undefined?null:Number(req.body.minutos);
    const agrupar=req.body.agrupar===undefined?null:req.body.agrupar==="1";
    if((minutos!==null&&(![0,30,60,120,480].includes(minutos)||typeof req.body.minutos!=="string"||!/^\d+$/.test(req.body.minutos)))||(agrupar!==null&&!["0","1"].includes(req.body.agrupar))||(minutos===null&&agrupar===null))return res.sendStatus(422);
    await notificacoes.salvarPreferencias(banco,hub,req.usuario.id,{minutos,agrupar});
    return ehChamadaDeFundo(req)?res.status(204).end():res.redirect(303,url("notificacoes"));
  });
  app.post(ROTAS.adiar_notificacao,exigirLogin,async(req,res)=>{
    const id=idDe(req.params.pk),minutos=Number(req.body.minutos);
    if(!id||typeof req.body.minutos!=="string"||!/^\d+$/.test(req.body.minutos)||![0,30,60,240,1440].includes(minutos))return res.sendStatus(422);
    if(!await notificacoes.adiar(banco,hub,req.usuario.id,id,minutos,{tipos:tiposVisiveis(req)}))return naoEncontrado(res);
    return ehChamadaDeFundo(req)?res.status(204).end():res.redirect(303,url("notificacoes")+(minutos===0?"?estado=adiadas":""));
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
