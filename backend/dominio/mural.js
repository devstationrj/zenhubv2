// O Mural (22/10/2026, com o Runrun.it de referencia): avisos para toda a
// empresa ou para uma equipe. Quem ve: os de toda a empresa, todo mundo; os de
// uma equipe, os membros dela — e quem administra ve os de toda equipe. Quem mexe
// num aviso e quem o escreveu, ou quem administra.

import { equipesDaPessoa, iniciaisDe } from "./equipes.js";
import { podeAdministrar } from "./permissoes.js";
import { agoraParaBanco } from "./tempo.js";

/** As equipes cujos avisos esta conta ve: null = todas (administra). */
export async function equipesDoMural(banco, usuario) {
  if (podeAdministrar(usuario)) return null;
  const pessoa = usuario?.responsavel?.id;
  return pessoa ? (await equipesDaPessoa(banco, pessoa)).map((e) => e.id) : [];
}

export function podeMexerNoAviso(usuario, aviso) {
  if (!usuario) return false;
  if (podeAdministrar(usuario)) return true;
  return Boolean(aviso?.criado_por_id) && aviso.criado_por_id === usuario.id;
}

const AVISO_COM_NOMES = `
  SELECT a.*, q.nome AS equipe, q.cor AS equipe_cor, u.username AS autor_username, r.nome AS autor_nome, r.foto AS autor_foto
    FROM core_aviso a
    LEFT JOIN core_equipe q ON q.id = a.equipe_id
    LEFT JOIN auth_user u ON u.id = a.criado_por_id
    LEFT JOIN core_responsavel r ON r.usuario_id = a.criado_por_id`;

function decorar(a, usuario) {
  const autor = a.autor_nome || a.autor_username || "";
  return {
    ...a,
    fixado: Boolean(a.fixado),
    autor,
    autor_iniciais: iniciaisDe(autor),
    pode_mexer: podeMexerNoAviso(usuario, a),
  };
}

/**
 * Os avisos que esta conta ve, fixados primeiro e depois do mais novo ao mais
 * velho. `equipe` filtra: um id, ou "empresa" para so os de toda a empresa.
 */
export async function avisos(banco, usuario, { equipe = null, limite = null } = {}) {
  const minhas = await equipesDoMural(banco, usuario);
  const onde = ["(a.equipe_id IS NULL"];
  const parametros = [];
  if (minhas === null) onde[0] += " OR a.equipe_id IS NOT NULL)";
  else if (minhas.length) { onde[0] += ` OR a.equipe_id IN (${minhas.map(() => "?").join(",")}))`; parametros.push(...minhas); }
  else onde[0] += ")";
  if (equipe === "empresa") onde.push("a.equipe_id IS NULL");
  else if (equipe) { onde.push("a.equipe_id = ?"); parametros.push(equipe); }
  const linhas = await banco.consultar(
    `${AVISO_COM_NOMES} WHERE ${onde.join(" AND ")} ORDER BY a.fixado DESC, a.criado_em DESC, a.id DESC${limite ? ` LIMIT ${Number(limite)}` : ""}`,
    parametros,
  );
  return linhas.map((a) => decorar(a, usuario));
}

/** Um aviso, se esta conta o ve; senao null. */
export async function avisoPorId(banco, usuario, id) {
  return (await avisos(banco, usuario)).find((a) => a.id === id) ?? null;
}

/** Fixa ou desafixa (quem administra). */
export async function alternarFixado(banco, id) {
  const a = await banco.um("SELECT fixado FROM core_aviso WHERE id = ?", [id]);
  if (!a) return null;
  const novo = a.fixado ? 0 : 1;
  await banco.executar("UPDATE core_aviso SET fixado = ?, atualizado_em = ? WHERE id = ?", [novo, agoraParaBanco(), id]);
  return Boolean(novo);
}
