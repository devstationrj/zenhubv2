import assert from "node:assert/strict";
import { afterEach, test } from "node:test";

import { listarCards } from "../../backend/integracoes/trello.js";
import { restaurarRede, simularRede } from "../apoio-rede.js";

const env = { TRELLO_KEY: "chave-do-trello", TRELLO_TOKEN: "token-do-trello", TRELLO_BOARD_ID: "quadro1" };

afterEach(restaurarRede);

test("sem configuracao devolve lista vazia e nao chama a API", async () => {
  const chamadas = simularRede([]);
  for (const faltando of ["TRELLO_KEY", "TRELLO_TOKEN", "TRELLO_BOARD_ID"]) {
    assert.deepEqual(await listarCards({ ...env, [faltando]: "" }), []);
  }
  assert.deepEqual(await listarCards({}), []);
  assert.equal(chamadas.length, 0);
});

test("busca os cards do quadro e devolve como a API entrega", async () => {
  const cards = [{ id: "c1", name: "Post de setembro", desc: "", due: null, idList: "l1" }];
  const chamadas = simularRede([{ corpo: cards }]);

  assert.deepEqual(await listarCards(env), cards);

  const url = new URL(chamadas[0].url);
  assert.equal(url.pathname, "/1/boards/quadro1/cards");
  assert.equal(url.searchParams.get("key"), "chave-do-trello");
  assert.equal(url.searchParams.get("token"), "token-do-trello");
  assert.equal(url.searchParams.get("fields"), "name,desc,due,idList");
});

test("chave invalida: o erro nao carrega a URL, que tem chave e token", async () => {
  simularRede([{ status: 401, corpo: "invalid key" }]);
  await assert.rejects(listarCards(env), (erro) => {
    assert.equal(erro.message, "HTTP 401");
    assert.ok(!erro.message.includes("chave-do-trello"));
    assert.ok(!erro.message.includes("token-do-trello"));
    return true;
  });
});
