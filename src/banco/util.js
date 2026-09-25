// Apoio para quem grava direto no banco fora das telas (semente, comandos).

import { MODELOS } from "../dominio/modelos.js";
import * as repositorio from "../dominio/repositorio.js";

/**
 * Cria o registro so se ainda nao existir um com estes `chaves` (get_or_create).
 * Devolve { id, criado }.
 */
export async function inserirSeNaoExiste(banco, chave, chaves, resto) {
  const modelo = MODELOS[chave];
  const colunas = Object.keys(chaves).map((nome) => modelo.campos[nome]?.coluna ?? nome);
  const onde = colunas.map((c) => `${c} = ?`).join(" AND ");
  const existente = await banco.um(`SELECT id FROM ${modelo.tabela} WHERE ${onde}`, Object.values(chaves));
  if (existente) return { id: existente.id, criado: false };
  const id = await repositorio.inserir(banco, chave, { ...chaves, ...resto });
  return { id, criado: true };
}
