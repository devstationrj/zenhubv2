// O canal de tempo real (Server-Sent Events).
//
// A tela abre uma conexao por pagina, dizendo quais assuntos quer acompanhar
// (?assuntos=agenda,visao) e, se for uma tela de edicao, qual registro esta
// aberto (?editando=demanda:12). Quem trata a conexao e o Hub.

import { podeEditar } from "../../dominio/permissoes.js";
import { areaPorId } from "../../dominio/areas-trabalho.js";
import { alcanceDaAgenda, detalheDoItem } from "../../dominio/consultas.js";
import * as chat from "../../dominio/chat.js";
import { ehAssuntoDeNotificacao } from "../../dominio/notificacoes.js";
import { ehAssuntoDeQuadro, podeAcompanhar } from "../../dominio/quadros.js";
import { ROTAS } from "../rotas.js";
import { abaDoAssunto } from "../acesso-abas.js";
import { exigirLogin } from "../seguranca.js";
import { alcanceDaEquipe, veArquivo, veProjeto } from "../../dominio/alcance-equipe.js";

const ASSUNTO = /^[a-z0-9_:-]{1,40}$/;
const REGISTRO = /^[a-z0-9_]{1,30}:\d{1,10}$/;

/**
 * Projeto, arquivo e trabalho de outra equipe (revisao de seguranca de 11/11/2026): sem esta
 * checagem, quem nao ve o registro assinava `projeto:<id>` e via quem estava editando, ou
 * aparecia como "tambem editando" na tela dos outros. true = este assunto nao e de registro
 * com equipe, ou a conta ve o registro.
 */
async function veORegistro(banco, usuario, assunto) {
  const m = /^(projeto|arquivo|trabalho):(\d+)$/.exec(assunto);
  if (!m) return true;
  const id = Number(m[2]);
  const alcance = await alcanceDaEquipe(banco, usuario);
  if (m[1] === "projeto") return veProjeto(alcance, await banco.um("SELECT id, equipe_id FROM core_projeto WHERE id = ?", [id]));
  if (m[1] === "arquivo") return veArquivo(banco, alcance, await banco.um("SELECT id, projeto_id, equipe_id FROM core_arquivo WHERE id = ?", [id]));
  const t = await banco.um("SELECT projeto_id FROM core_trabalho WHERE id = ?", [id]);
  if (!t) return false;
  if (!t.projeto_id) return alcance.tudo;
  return veProjeto(alcance, await banco.um("SELECT id, equipe_id FROM core_projeto WHERE id = ?", [t.projeto_id]));
}

export function registrarEventos(app, ctx) {
  app.get(ROTAS.eventos, exigirLogin, async (req, res) => {
    const pedidos = String(req.query.assuntos ?? "")
      .split(",")
      .map((a) => a.trim())
      .filter((a) => ASSUNTO.test(a))
      .slice(0, 20);
    // Os assuntos dos quadros (quadro:<id>, cartao:<id>, meus-quadros:<conta>) so
    // para quem esta no quadro: o aviso leva o titulo do cartao na frase.
    const assuntos = [];
    for (const a of pedidos) {
      const aba = abaDoAssunto(a);
      if (aba && !req.veAba(aba)) continue;
      if (!(await veORegistro(ctx.banco, req.usuario, a))) continue;
      if (/^area:\d+$/.test(a) && !(await areaPorId(ctx.banco, req.usuario, Number(a.split(":")[1])))) continue;
      if (a === "online" && !req.veAba("equipe") && !req.veAba("chat")) continue;
      if (/^(?:itemagenda|agenda):\d+$/.test(a) && !(await detalheDoItem(ctx.banco, Number(a.split(":")[1]), alcanceDaAgenda(req.usuario)))) continue;
      // O sino (notificacoes:<conta>) so para a propria conta.
      if (ehAssuntoDeNotificacao(a)) { if (a === `notificacoes:${req.usuario.id}`) assuntos.push(a); }
      else if (chat.ehAssuntoDeConversa(a)) { if (await chat.podeAcompanhar(ctx.banco, req.usuario, a)) assuntos.push(a); }
      // Os avisos de mensagem nova (chat:<conta>) so para a propria conta.
      else if (chat.ehAssuntoDaConta(a)) { if (a === chat.assuntoDaConta(req.usuario.id)) assuntos.push(a); }
      else if (!ehAssuntoDeQuadro(a) || (await podeAcompanhar(ctx.banco, req.usuario, a))) assuntos.push(a);
    }

    // So quem edita "consta" como editando: quem so le nunca aparece no aviso
    // de ninguem, e nao da para inventar presenca de mentira.
    const pedido = String(req.query.editando ?? "");
    const abaEditando = abaDoAssunto(pedido);
    let editando = REGISTRO.test(pedido) && podeEditar(req.usuario) && (!abaEditando || req.veAba(abaEditando)) ? pedido : null;
    if (editando && /^(?:itemagenda|agenda):\d+$/.test(editando) && !(await detalheDoItem(ctx.banco, Number(editando.split(":")[1]), alcanceDaAgenda(req.usuario)))) editando = null;
    if (editando && !(await veORegistro(ctx.banco, req.usuario, editando))) editando = null;
    // O cartao e o quadro seguem a regra do quadro (quem nao esta nele nao consta).
    if (editando && ehAssuntoDeQuadro(editando) && !(await podeAcompanhar(ctx.banco, req.usuario, editando))) editando = null;
    if (editando && /^area:\d+$/.test(editando) && !(await areaPorId(ctx.banco, req.usuario, Number(editando.split(":")[1])))) editando = null;

    ctx.hub.abrir({ req, res, usuario: req.usuario, sessao: req.sessao, assuntos, editando });

    // Quem abre as Metricas (assunto "canais") quer o numero de agora: a coleta so vai as APIs se o
    // que esta guardado ja tem mais de 5 minutos, e junta-se a uma que ja esteja
    // rodando. O numero novo chega pelo proprio canal, sem a tela esperar.
    if (assuntos.includes("canais")) {
      ctx.coleta.coletar().catch((erro) => ctx.registrar.error(`[coleta] ${erro.message}`));
    }
  });
}
