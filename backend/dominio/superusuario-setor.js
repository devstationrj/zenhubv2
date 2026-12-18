// O setor de T.I. mantem o portal: quem esta nele e superusuario (17/12/2026).
//
// A marca is_superuser continua sendo a unica coisa que as telas e as consultas olham;
// esta regra so decide quem a recebe. core_superusuario_setor guarda QUEM a recebeu por
// estar no setor, para tirar a marca ao sair de T.I. sem tocar nas contas de socorro
// (as do `criar-superusuario`), que seguem superusuarias em qualquer setor.
//
// Duas travas que nao podem cair:
//   - so um superusuario poe alguem em T.I. (a rota confere): senao qualquer
//     administrador criaria superusuarios escolhendo o setor;
//   - conta de exibicao em TV nunca e promovida, nem com perfil em T.I.
//
// O acesso a TODOS os setores nas demandas corporativas e outra regra, em corporativo.js
// (`pleno`); as duas usam o mesmo setor.

export const SETOR_SUPERUSUARIO = "ti";

/** A conta e superusuaria so por estar em T.I. (e nao uma conta de socorro)? */
export async function superusuariaPeloSetor(tx, usuarioId) {
  return Boolean(await tx.um("SELECT usuario_id FROM core_superusuario_setor WHERE usuario_id = ?", [usuarioId]));
}

/**
 * Chame depois de mudar o setor de uma conta, na MESMA transacao.
 * Devolve "promovida", "rebaixada" ou null (nada mudou).
 */
export async function aplicarRegraDoSetor(tx, usuarioId) {
  const u = await tx.um("SELECT id, is_superuser FROM auth_user WHERE id = ?", [usuarioId]);
  if (!u) return null;
  const noSetor = await tx.um("SELECT usuario_id FROM core_corp_perfil WHERE usuario_id = ? AND setor = ?", [u.id, SETOR_SUPERUSUARIO]);
  const deTv = await tx.um("SELECT usuario_id FROM core_insights_tv WHERE usuario_id = ?", [u.id]);
  const emTi = Boolean(noSetor) && !deTv;
  const marcada = await superusuariaPeloSetor(tx, u.id);
  if (emTi && !u.is_superuser) {
    await tx.executar("UPDATE auth_user SET is_superuser = 1 WHERE id = ?", [u.id]);
    await tx.executar("INSERT INTO core_superusuario_setor(usuario_id) VALUES (?) ON CONFLICT(usuario_id) DO NOTHING", [u.id]);
    return "promovida";
  }
  if (!emTi && marcada) {
    await tx.executar("DELETE FROM core_superusuario_setor WHERE usuario_id = ?", [u.id]);
    await tx.executar("UPDATE auth_user SET is_superuser = 0 WHERE id = ?", [u.id]);
    return "rebaixada";
  }
  return null;
}
