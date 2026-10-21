// O sino (22/10/2026): as notificacoes de cada conta.
//
// Uma notificacao e um texto curto, um link para onde ela leva e se ja foi lida.
// Quem cria e o codigo que sabe do acontecimento (uma mensagem no chat, um
// trabalho posto no seu nome, um aviso no mural, um item da agenda para a sua
// equipe): ele chama `notificar` com as contas de destino. Quem fez nunca e
// avisado do que acabou de fazer. O hub publica "notificacoes:<conta>", e so a
// propria conta pode acompanhar esse assunto (visoes/eventos.js).

import { agoraParaBanco } from "./tempo.js";

export const assuntoDe = (usuarioId) => `notificacoes:${usuarioId}`;
export const ehAssuntoDeNotificacao = (assunto) => /^notificacoes:\d+$/.test(assunto);

const cortar = (texto, n) => (texto.length > n ? `${texto.slice(0, n - 1)}…` : texto);

/**
 * Cria a mesma notificacao para varias contas (ids repetidos e o autor ficam de fora).
 * `dados` = { tipo, texto, link }. Devolve quantas foram criadas.
 */
export async function notificar(banco, hub, contas, { tipo, texto, link = "" }, { exceto = null } = {}) {
  const destino = [...new Set(contas.map(Number).filter((id) => Number.isInteger(id) && id > 0 && id !== exceto))];
  if (!destino.length) return 0;
  const agora = agoraParaBanco();
  for (const usuario_id of destino) {
    await banco.inserir("core_notificacao", { usuario_id, tipo, texto: cortar(String(texto), 240), link: String(link).slice(0, 240), lida: 0, criado_em: agora }, { retorno: null });
  }
  if (hub) for (const id of destino) hub.publicar(assuntoDe(id));
  return destino.length;
}

/** As ultimas notificacoes da conta (nao lidas primeiro). */
export async function listar(banco, usuarioId, { limite = 30 } = {}) {
  const linhas = await banco.consultar(
    `SELECT * FROM core_notificacao WHERE usuario_id = ? ORDER BY lida, id DESC LIMIT ${Number(limite)}`,
    [usuarioId],
  );
  return linhas.map((n) => ({ ...n, lida: Boolean(n.lida) }));
}

export async function naoLidas(banco, usuarioId) {
  return Number((await banco.um("SELECT COUNT(*) AS n FROM core_notificacao WHERE usuario_id = ? AND lida = 0", [usuarioId])).n);
}

/** Marca como lidas: uma (id) ou todas. */
export async function marcarLidas(banco, hub, usuarioId, id = null) {
  if (id) await banco.executar("UPDATE core_notificacao SET lida = 1 WHERE usuario_id = ? AND id = ?", [usuarioId, id]);
  else await banco.executar("UPDATE core_notificacao SET lida = 1 WHERE usuario_id = ? AND lida = 0", [usuarioId]);
  if (hub) hub.publicar(assuntoDe(usuarioId));
}

/** Abre uma notificacao: marca como lida e devolve o link (ou null se nao e desta conta). */
export async function abrir(banco, hub, usuarioId, id) {
  const n = await banco.um("SELECT link FROM core_notificacao WHERE usuario_id = ? AND id = ?", [usuarioId, id]);
  if (!n) return null;
  await marcarLidas(banco, hub, usuarioId, id);
  return n.link || "/";
}

/** Apaga as lidas com mais de `dias` dias (chamado de vez em quando, para a tabela nao crescer sem fim). */
export async function limparVelhas(banco, dias = 60) {
  const corte = new Date(Date.now() - dias * 86_400_000).toISOString().replace("T", " ").slice(0, 19);
  await banco.executar("DELETE FROM core_notificacao WHERE lida = 1 AND criado_em < ?", [corte]);
}

// ------------------------------------------------------------ destinatarios

/** As contas ativas das pessoas de uma equipe. */
export async function contasDaEquipe(banco, equipeId) {
  const linhas = await banco.consultar(
    `SELECT r.usuario_id FROM core_equipemembro m JOIN core_responsavel r ON r.id = m.pessoa_id
       JOIN auth_user u ON u.id = r.usuario_id AND u.is_active = 1
      WHERE m.equipe_id = ? AND r.usuario_id IS NOT NULL`,
    [equipeId],
  );
  return linhas.map((l) => l.usuario_id);
}

/** Todas as contas ativas. */
export async function todasAsContas(banco) {
  return (await banco.consultar("SELECT id FROM auth_user WHERE is_active = 1")).map((l) => l.id);
}

/** A conta de uma pessoa da equipe (ou null). */
export async function contaDaPessoa(banco, pessoaId) {
  if (!pessoaId) return null;
  const l = await banco.um("SELECT usuario_id FROM core_responsavel WHERE id = ?", [pessoaId]);
  return l?.usuario_id ?? null;
}
