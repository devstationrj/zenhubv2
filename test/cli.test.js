// Os comandos de manutencao (backend/cli.js): nenhum teste os roda de verdade
// (mexem no banco de quem roda, abrem navegador), mas o arquivo precisa ao
// menos abrir — um erro de digitacao nele derruba todos os comandos de uma vez.

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { describe, test } from "node:test";

const rodar = promisify(execFile);

describe("comandos de manutencao", () => {
  test("o cli.js abre e lista os comandos, inclusive os de autorizacao", async () => {
    // Comando desconhecido: o cli.js carrega inteiro, lista o que existe e sai com 2.
    const erro = await rodar(process.execPath, ["backend/cli.js", "comando-que-nao-existe"]).then(() => null, (e) => e);
    assert.ok(erro, "comando desconhecido deveria falhar");
    assert.equal(erro.code, 2, erro.stderr);
    assert.match(erro.stderr, /google-ads-token/);
    assert.match(erro.stderr, /rd-marketing-token/);
  });
});
