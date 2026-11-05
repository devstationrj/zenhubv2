// A paleta de cores personalizada (04/11/2026). Alem das cores fixas do painel
// (CORES_EQUIPE, que sao classes de CSS com um token por tema), a pessoa cria as
// suas em hexadecimal (#FF1234) em core_cor. Cada cor criada vale em todo campo de
// cor do painel (equipe, projeto, quadro, lista, anotacao) com o valor `p<id>`, e o
// base.html emite as classes `.cor-p<id>` com os mesmos tokens das cores fixas
// (`--eq`, `--eq-soft`, `--postit`), entao templates e CSS nao mudam.

import { CORES_ANOTACAO, CORES_EQUIPE } from "./modelos.js";
import { agoraParaBanco } from "./tempo.js";

export const HEX_VALIDO = /^#[0-9a-fA-F]{6}$/;
export const PREFIXO = "p";

/** As cores criadas, na ordem: [{ id, nome, hex, valor }]. */
export async function coresPersonalizadas(banco) {
  return (await banco.consultar("SELECT id, nome, hex FROM core_cor ORDER BY posicao, nome, id")).map((c) => ({ ...c, valor: `${PREFIXO}${c.id}` }));
}

/**
 * A cor escolhida na bolinha "outra cor" de um formulario (05/11/2026): se ja existe uma
 * cor da paleta com esse hexadecimal, e ela; senao nasce uma, com o proprio hex como nome
 * (da para renomear na Administracao). Devolve o valor do campo (`p<id>`), ou null se o
 * hexadecimal nao vale.
 */
export async function garantirCor(banco, hex) {
  const limpo = String(hex ?? "").trim().toUpperCase();
  if (!HEX_VALIDO.test(limpo)) return null;
  const existente = await banco.um("SELECT id FROM core_cor WHERE UPPER(hex) = ?", [limpo]);
  if (existente) return `${PREFIXO}${existente.id}`;
  const posicao = (await banco.um("SELECT COALESCE(MAX(posicao), 0) + 1 AS p FROM core_cor")).p;
  const id = await banco.inserir("core_cor", { nome: limpo, hex: limpo, posicao, atualizado_em: agoraParaBanco() });
  return `${PREFIXO}${id}`;
}

/** As opcoes de um campo de cor: as fixas e depois as criadas ("Nome (#hex)"). */
export async function paletaDeCores(banco, fixas = CORES_EQUIPE) {
  const criadas = await coresPersonalizadas(banco);
  return [...fixas, ...criadas.map((c) => [c.valor, c.nome === c.hex.toUpperCase() ? c.hex.toUpperCase() : `${c.nome} (${c.hex.toUpperCase()})`])];
}

/** O rotulo de uma cor, fixa ou criada, dado o mapa de criadas (de coresPersonalizadas). */
export function rotuloDaCor(valor, criadas = []) {
  const fixa = [...CORES_EQUIPE, ...CORES_ANOTACAO].find(([v]) => v === valor);
  if (fixa) return fixa[1];
  return criadas.find((c) => c.valor === valor)?.nome ?? valor ?? "";
}

/**
 * O CSS das cores criadas, para o <style> do base.html. Os tokens sao os mesmos das
 * cores fixas: `--eq` (a cor), `--eq-soft` (um fundo claro dela, misturado com a
 * superficie do tema) e `--postit` (o papel da anotacao).
 */
export function cssDaPaleta(criadas) {
  return criadas
    .filter((c) => HEX_VALIDO.test(c.hex))
    .map((c) => `.cor-${c.valor}{--eq:${c.hex};--eq-soft:color-mix(in srgb,${c.hex} 16%,var(--surface));--postit:color-mix(in srgb,${c.hex} 32%,var(--surface))}`)
    .join("\n");
}

/**
 * Onde uma cor e usada e o padrao de cada campo: todo modelo com `paleta: true` em
 * modelos.js precisa estar aqui, senao apagar a cor deixa a linha com um `p<id>` sem CSS.
 */
const USOS_DA_COR = [
  ["core_equipe", "azul"], ["core_projeto", "azul"], ["core_etapa", "azul"],
  ["core_quadro", "azul"], ["core_lista", "cinza"], ["core_cartao", "amarelo"],
];

/** Apagar uma cor: o que a usava volta para a cor padrao do campo, numa transacao. */
export async function limparUsosDaCor(banco, valor) {
  return banco.transacao(async (tx) => {
    for (const [tabela, padrao] of USOS_DA_COR) await tx.executar(`UPDATE ${tabela} SET cor = ? WHERE cor = ?`, [padrao, valor]);
  });
}
