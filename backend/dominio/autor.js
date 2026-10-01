// Quem esta fazendo o pedido atual.
//
// O middleware de sessao (web/seguranca.js) guarda aqui a conta de cada pedido,
// e servicos.js le para contar, no aviso de tempo real, quem mexeu ("Ana moveu
// a demanda..."). Fora de um pedido (comandos do cli.js, coleta, testes de
// dominio) nao ha autor — e o aviso sai sem a frase.

import { AsyncLocalStorage } from "node:async_hooks";

export const pedidoAtual = new AsyncLocalStorage();

/** A conta do pedido em andamento, ou null. */
export const autorAtual = () => pedidoAtual.getStore()?.usuario ?? null;
