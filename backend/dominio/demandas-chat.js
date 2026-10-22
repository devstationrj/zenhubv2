// A mensagem de uma conversa individual e o vinculo de compartilhamento.
// Nao copiamos o cartao nem abrimos o restante do quadro. Limpar a conversa
// so para mim preserva o acesso; apagar a mensagem retira esse vinculo.
export const CARTOES_RECEBIDOS_NO_CHAT = `
  SELECT m.ref_id FROM core_mensagem m
    JOIN core_conversa cv ON cv.id = m.conversa_id
    JOIN core_conversamembro cm ON cm.conversa_id = cv.id
   WHERE cv.tipo = 'direta' AND m.tipo = 'cartao'
     AND cm.usuario_id = ? AND m.usuario_id <> ?`;

/** Os destinatarios dos cartoes: usados tambem ANTES de uma exclusao. */
export async function destinatariosDeDemandas(banco, { cartaoId, listaId, quadroId }) {
  const [filtro, id] = cartaoId ? ["c.id", cartaoId]
    : listaId ? ["l.id", listaId] : ["l.quadro_id", quadroId];
  const linhas = await banco.consultar(
    `SELECT DISTINCT cm.usuario_id FROM core_mensagem m
       JOIN core_conversa cv ON cv.id = m.conversa_id
       JOIN core_conversamembro cm ON cm.conversa_id = cv.id
       JOIN core_cartao c ON c.id = m.ref_id
       JOIN core_lista l ON l.id = c.lista_id
      WHERE cv.tipo = 'direta' AND m.tipo = 'cartao'
        AND cm.usuario_id <> m.usuario_id AND ${filtro} = ?`,
    [id],
  );
  const listas = await banco.consultar(`SELECT DISTINCT lm.usuario_id FROM core_listamembro lm
    JOIN core_lista l ON l.id = lm.lista_id JOIN core_cartao c ON c.lista_id = l.id WHERE ${filtro} = ?`, [id]);
  // Inclui listas vazias antes de excluir um quadro/lista.
  const vazias = cartaoId ? [] : await banco.consultar(`SELECT DISTINCT lm.usuario_id FROM core_listamembro lm
    JOIN core_lista l ON l.id = lm.lista_id WHERE ${listaId ? "l.id" : "l.quadro_id"} = ?`, [id]);
  return [...new Set([...linhas, ...listas, ...vazias].map((l) => l.usuario_id))];
}

/** Sem frases do quadro: elas podem citar OUTROS cartoes, que continuam privados. */
export function avisarDemandasRecebidas(hub, contas, cartaoId = null) {
  hub.publicarVarios([
    ...contas.map((id) => `meus-quadros:${id}`),
    ...(cartaoId ? [`cartao:${cartaoId}`] : []),
  ]);
}
