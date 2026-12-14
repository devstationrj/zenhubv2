// O canal de tempo real (Server-Sent Events).
//
// A tela abre uma conexao por pagina, dizendo quais assuntos quer acompanhar
// (?assuntos=agenda,visao) e, se for uma tela de edicao, qual registro esta
// aberto (?editando=demanda:12). Quem trata a conexao e o Hub.

import { podeEditar } from "../../dominio/permissoes.js";
import { carregarUsuario } from "../../dominio/contas.js";
import { carregarAcessoEfetivo } from "../acesso-efetivo.js";
import { exigeMfaInstitucional } from "../mfa-institucional.js";
import { instanteParaBanco } from "../../dominio/tempo.js";
import { alcanceDaAgenda, detalheDoItem } from "../../dominio/consultas.js";
import * as chat from "../../dominio/chat.js";
import { ehAssuntoDeNotificacao } from "../../dominio/notificacoes.js";
import { acessoAoQuadro, acessoPelaLista, acessoPeloCartao, ehAssuntoDeQuadro, podeAcompanhar } from "../../dominio/quadros.js";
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

/** A mesma regra vale ao assinar e antes de cada entrega, inclusive depois de uma retirada. */
async function podeAssinar(banco, usuario, ve, assunto) {
  if (!ASSUNTO.test(assunto ?? "")) return false;
  const aba = abaDoAssunto(assunto);
  if (aba && !ve(aba)) return false;
  if (!(await veORegistro(banco, usuario, assunto))) return false;
  if (assunto === "online" && !ve("equipe") && !ve("chat")) return false;
  if (/^(?:itemagenda|agenda):\d+$/.test(assunto) && !(await detalheDoItem(banco, Number(assunto.split(":")[1]), alcanceDaAgenda(usuario)))) return false;
  if (ehAssuntoDeNotificacao(assunto)) return assunto === `notificacoes:${usuario.id}`;
  if (chat.ehAssuntoDeConversa(assunto)) return chat.podeAcompanhar(banco, usuario, assunto);
  if (chat.ehAssuntoDaConta(assunto)) return assunto === chat.assuntoDaConta(usuario.id);
  return !ehAssuntoDeQuadro(assunto) || podeAcompanhar(banco, usuario, assunto);
}

async function podeConstarEditando(banco, usuario, ve, assunto) {
  if (!REGISTRO.test(assunto) || !(await podeAssinar(banco, usuario, ve, assunto))) return false;
  const [tipo, numero] = assunto.split(":");
  const acesso = { quadro: acessoAoQuadro, lista: acessoPelaLista, cartao: acessoPeloCartao }[tipo];
  return acesso ? Boolean((await acesso(banco, usuario, Number(numero)))?.pode_editar) : podeEditar(usuario);
}

export function registrarEventos(app, ctx) {
  app.get(ROTAS.eventos, exigirLogin, async (req, res) => {
    if (req.usuario.senha_provisoria) return res.status(403).end();
    const pedidos = String(req.query.assuntos ?? "")
      .split(",")
      .map((a) => a.trim())
      .filter((a) => ASSUNTO.test(a))
      .slice(0, 20);
    // Os assuntos dos quadros (quadro:<id>, cartao:<id>, meus-quadros:<conta>) so
    // para quem esta no quadro: o aviso leva o titulo do cartao na frase.
    const assuntos = [];
    for (const a of pedidos) {
      if (await podeAssinar(ctx.banco, req.usuario, req.veAba, a)) assuntos.push(a);
    }

    // So quem edita "consta" como editando: quem so le nunca aparece no aviso
    // de ninguem, e nao da para inventar presenca de mentira.
    const pedido = String(req.query.editando ?? "");
    const editando = await podeConstarEditando(ctx.banco, req.usuario, req.veAba, pedido) ? pedido : null;

    const autorizar = async (assunto, { editando: presenca, dados }) => {
      const sessao = await ctx.banco.um("SELECT usuario_id, expira_em FROM sessoes WHERE id_hash = ?", [req.sessao.idHash]);
      if (!sessao || sessao.usuario_id !== req.usuario.id || sessao.expira_em <= instanteParaBanco(new Date())) return false;
      const usuario = await carregarUsuario(ctx.banco, req.usuario.id);
      if (!usuario?.is_active || usuario.senha_provisoria || await exigeMfaInstitucional(ctx.banco,ctx.config,usuario)) return false;
      const acesso = await carregarAcessoEfetivo(ctx.banco, usuario);
      if(acesso.bloqueado)return false;
      const ve = acesso.ve;
      // A copia de uma mensagem em chat:<conta> tambem pode estar na fila quando
      // a conta sai do grupo. Ser dona do canal nao abre a conversa da previa.
      if (chat.ehAssuntoDaConta(assunto) && dados?.novidade?.conversa !== undefined) {
        const conversaId = Number(dados.novidade.conversa);
        if (!Number.isSafeInteger(conversaId) || conversaId <= 0 || !(await chat.acessoAConversa(ctx.banco, usuario, conversaId))) return false;
      }
      return presenca ? podeConstarEditando(ctx.banco, usuario, ve, assunto) : podeAssinar(ctx.banco, usuario, ve, assunto);
    };
    ctx.hub.abrir({ req, res, usuario: req.usuario, sessao: req.sessao, assuntos, editando, autorizar });

    // Quem abre as Metricas (assunto "canais") quer o numero de agora: a coleta so vai as APIs se o
    // que esta guardado ja tem mais de 5 minutos, e junta-se a uma que ja esteja
    // rodando. O numero novo chega pelo proprio canal, sem a tela esperar.
    if (assuntos.includes("canais")) {
      ctx.coleta.coletar().catch((erro) => ctx.registrar.error(`[coleta] ${erro.message}`));
    }
  });
}
