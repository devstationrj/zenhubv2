// Trello — os cards do quadro, para um dia virarem cartoes nos quadros da central.
//
// Precisa de TRELLO_KEY, TRELLO_TOKEN e TRELLO_BOARD_ID no .env.
// Chave e token: https://trello.com/power-ups/admin
//
// Nao e uma fonte de metrica: nao entra em fontes/index.js nem em Metrica.
// Devolve os cards como a API entrega. Ainda nao ha quem transforme card em
// cartao — quando houver, quem grava e dominio/quadros.js (que tambem avisa o
// quadro), e o cartao vai precisar de uma coluna para guardar o id do card.

import { pedirJson } from "./http.js";

const API = "https://api.trello.com/1";

export const VARIAVEIS = ["TRELLO_KEY", "TRELLO_TOKEN", "TRELLO_BOARD_ID"];

/** Os cards do quadro; lista vazia se o Trello nao estiver configurado. */
export async function listarCards(env = process.env) {
  if (!VARIAVEIS.every((nome) => Boolean(env[nome]))) return [];

  // A chave e o token vao na URL (e assim que o Trello pede). Por isso o
  // pedirJson nunca coloca a URL numa mensagem de erro.
  const parametros = new URLSearchParams({
    key: env.TRELLO_KEY,
    token: env.TRELLO_TOKEN,
    fields: "name,desc,due,idList",
  });
  return pedirJson(`${API}/boards/${env.TRELLO_BOARD_ID}/cards?${parametros}`);
}
