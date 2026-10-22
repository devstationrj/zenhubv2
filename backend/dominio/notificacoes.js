// O sino guarda alteracoes na agenda compartilhada. O chat entra apenas como
// contagem viva de mensagens nao lidas, sem copiar mensagens para esta tabela.
// Eventos antigos de outros tipos permanecem no banco, fora da lista/contador.

import { agoraParaBanco } from "./tempo.js";

export const assuntoDe = (usuarioId) => `notificacoes:${usuarioId}`;
export const ehAssuntoDeNotificacao = (assunto) => /^notificacoes:\d+$/.test(assunto);

const cortar = (texto, n) => (texto.length > n ? `${texto.slice(0, n - 1)}…` : texto);

/**
 * Cria a mesma notificacao para varias contas (ids repetidos e o autor ficam de fora).
 * `dados` = { tipo, texto, link }. Devolve quantas foram criadas.
 */
export async function notificar(banco, hub, contas, { tipo, texto, link = "" }, { exceto = null } = {}) {
  if (tipo !== "agenda") return 0;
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
    `SELECT * FROM core_notificacao WHERE usuario_id = ? AND tipo = 'agenda' ORDER BY lida, id DESC LIMIT ${Number(limite)}`,
    [usuarioId],
  );
  return linhas.map((n) => ({ ...n, lida: Boolean(n.lida) }));
}

export async function naoLidas(banco, usuarioId) {
  return Number((await banco.um("SELECT COUNT(*) AS n FROM core_notificacao WHERE usuario_id = ? AND tipo = 'agenda' AND lida = 0", [usuarioId])).n);
}

/** Marca como lidas: uma (id) ou todas. */
export async function marcarLidas(banco, hub, usuarioId, id = null) {
  if (id) await banco.executar("UPDATE core_notificacao SET lida = 1 WHERE usuario_id = ? AND id = ? AND tipo = 'agenda'", [usuarioId, id]);
  else await banco.executar("UPDATE core_notificacao SET lida = 1 WHERE usuario_id = ? AND lida = 0 AND tipo = 'agenda'", [usuarioId]);
  if (hub) hub.publicar(assuntoDe(usuarioId));
}

/** Abre uma notificacao: marca como lida e devolve o link (ou null se nao e desta conta). */
export async function abrir(banco, hub, usuarioId, id) {
  const n = await banco.um("SELECT link FROM core_notificacao WHERE usuario_id = ? AND id = ? AND tipo = 'agenda'", [usuarioId, id]);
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

/** Notifica somente quem ve a agenda compartilhada; nunca revela um item pessoal. */
export async function notificarAgenda(banco, hub, { antes = null, depois = null, autor, acao = "alterou" }) {
  if (!autor) return;
  const destinatarios = async (item) => {
    if (item?.visibilidade === "todos") return todasAsContas(banco);
    if (item?.visibilidade === "equipe" && item.equipe_id) return contasDaEquipe(banco, item.equipe_id);
    if (item?.visibilidade === "conjunta") {
      const contas = (await Promise.all((item.equipes || []).map((id) => contasDaEquipe(banco, id)))).flat();
      const dono = await banco.um("SELECT u.id FROM core_responsavel r JOIN auth_user u ON u.id = r.usuario_id WHERE r.id = ? AND u.is_active = 1", [item.responsavel_id]);
      if (dono) contas.push(dono.id);
      return [...new Set(contas)];
    }
    return [];
  };
  const anteriores = await destinatarios(antes);
  const atuais = await destinatarios(depois);
  const item = depois ?? antes;
  if (!item) return;
  const link = `/agenda/${item.id}/`;
  const mesmasEquipes = JSON.stringify([...(antes?.equipes || [])].sort((a, b) => a - b)) === JSON.stringify([...(depois?.equipes || [])].sort((a, b) => a - b));
  const mudouAlcance = antes && (!depois || antes.visibilidade !== depois.visibilidade || antes.equipe_id !== depois.equipe_id || !mesmasEquipes);
  if (mudouAlcance) {
    // Um titulo antigo nao pode continuar no sino de quem perdeu o acesso.
    await banco.executar(`DELETE FROM core_notificacao WHERE tipo = 'agenda' AND link = ?${atuais.length ? ` AND usuario_id NOT IN (${atuais.map(() => "?").join(",")})` : ""}`, [link, ...atuais]);
    for (const id of anteriores) hub?.publicar(assuntoDe(id));
  }
  if (antes && depois) {
    const campos = ["titulo", "data", "hora", "tipo", "canal", "observacoes", "visibilidade", "equipe_id"];
    if (acao === "alterou" && mesmasEquipes && campos.every((c) => antes[c] === depois[c])) return;
    const retiradas = anteriores.filter((id) => !atuais.includes(id));
    await notificar(banco, hub, retiradas, { tipo: "agenda", texto: `${autor.nome || autor.username} retirou um item da agenda compartilhada.`, link: "/agenda/" }, { exceto: autor.id });
    // Fecha também a assinatura de presença/detalhe já aberta antes da retirada.
    if (retiradas.length) hub?.recarregarContas(retiradas);
  }
  const [ano, mes, dia] = String(item.data).split("-");
  const quando = `${dia}/${mes}/${ano}${item.hora ? ` às ${String(item.hora).slice(0, 5)}` : ""}`;
  await notificar(banco, hub, depois ? atuais : anteriores, {
    tipo: "agenda", texto: `${autor.nome || autor.username} ${acao} na agenda: ${item.titulo} (${quando})`,
    link: depois ? link : "/agenda/",
  }, { exceto: autor.id });
}
