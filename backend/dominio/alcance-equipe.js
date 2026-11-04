// O alcance por equipe (04/11/2026): cada equipe so ve o que e dela em Projetos,
// Arquivos e Metricas.
//
// A regra e uma so, e vale para ler e para gravar:
//   - um projeto (ou um arquivo sem projeto) tem `equipe_id`: so os membros dessa
//     equipe o veem; sem equipe (nulo, o legado e o que quem administra marca como
//     "toda a empresa"), todo mundo ve;
//   - o arquivo COM projeto e da equipe do projeto, seja o que for o seu proprio campo;
//   - quem administra (e o superusuario) ve tudo.
// `alcance` e o mesmo objeto da esteira (`tudo`, `equipes`, `pessoa`): os trabalhos
// seguem o projeto em que estao.

import { equipesDaPessoa } from "./equipes.js";
import { podeAdministrar } from "./permissoes.js";

/** As equipes desta conta e se ela alcanca tudo. */
export async function alcanceDaEquipe(banco, usuario) {
  const pessoa = usuario?.responsavel?.id ?? 0;
  const equipes = pessoa ? (await equipesDaPessoa(banco, pessoa)).map((e) => e.id) : [];
  // (um usuario so com id, como o dominio recebe em alguns pontos, nao administra)
  const tudo = Boolean(usuario?.is_superuser) || (Array.isArray(usuario?.grupos) && podeAdministrar(usuario));
  return { tudo, pessoa, equipes: new Set(equipes) };
}

/** Esta conta ve o que e desta equipe? Sem equipe, todo mundo ve. */
function veDaEquipe(alcance, equipeId) {
  return !equipeId || Boolean(alcance?.tudo) || Boolean(alcance?.equipes?.has(equipeId));
}

/**
 * O pedaco de WHERE que deixa passar so o que a conta ve: `expressao` e a coluna
 * (ou expressao SQL) com o id da equipe. Sem alcance, nao filtra (uso interno).
 */
export function filtroDeEquipe(alcance, expressao) {
  if (!alcance || alcance.tudo) return { sql: "1=1", parametros: [] };
  const ids = [...alcance.equipes];
  if (!ids.length) return { sql: `(${expressao}) IS NULL`, parametros: [] };
  return { sql: `((${expressao}) IS NULL OR (${expressao}) IN (${ids.map(() => "?").join(",")}))`, parametros: ids };
}

/** A equipe efetiva de um arquivo: a do projeto, se tem projeto; senao a dele. */
export const EQUIPE_DO_ARQUIVO = "CASE WHEN a.projeto_id IS NULL THEN a.equipe_id ELSE p.equipe_id END";

/** Esta conta ve este projeto (a linha de core_projeto)? */
export const veProjeto = (alcance, projeto) => Boolean(projeto) && veDaEquipe(alcance, projeto.equipe_id);

/** Esta conta ve este arquivo? Precisa do banco para achar a equipe do projeto dele. */
export async function veArquivo(banco, alcance, arquivo) {
  if (!arquivo) return false;
  if (alcance.tudo) return true;
  if (!arquivo.projeto_id) return veDaEquipe(alcance, arquivo.equipe_id);
  const p = await banco.um("SELECT equipe_id FROM core_projeto WHERE id = ?", [arquivo.projeto_id]);
  return veProjeto(alcance, p);
}
