// Trello — os cards do quadro, para virarem demandas na central.
//
// Precisa de TRELLO_KEY, TRELLO_TOKEN e TRELLO_BOARD_ID no .env.
// Chave e token: https://trello.com/power-ups/admin
//
// Nao e uma fonte de metrica: nao entra em fontes/index.js nem em Metrica.
// Devolve os cards como a API entrega. Ainda nao ha quem transforme card em
// Demanda — quando houver, quem grava e o servidor, pelos servicos de
// backend/dominio/servicos.js (mesma regra da coleta de metricas), usando o
// trello_card_id para casar card com demanda.

import { pedirJson } from "./http.js";

const API = "https://api.trello.com/1";

export const VARIAVEIS = ["TRELLO_KEY", "TRELLO_TOKEN", "TRELLO_BOARD_ID"];

// Nome da lista no Trello -> etapa na central. Ajuste conforme o seu quadro.
//
// Atencao: cada card traz `idList` (o ID da lista), nao o nome. Para usar este
// mapa e preciso buscar tambem as listas do quadro (/boards/{id}/lists) e
// trocar o ID pelo nome antes.
export const MAPA_LISTAS = {
  backlog: "backlog",
  fazendo: "producao",
  producao: "producao",
  aprovacao: "aprovacao",
  agendado: "agendado",
  publicado: "publicado",
};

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
