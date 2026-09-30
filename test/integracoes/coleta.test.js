import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { coletar, periodoDe, redigir } from "../../backend/integracoes/coleta.js";

function fonte(chave, buscar, variaveis = [`${chave.toUpperCase()}_TOKEN`]) {
  return { chave, variaveis, buscar };
}

describe("periodo", () => {
  test("vai do dia 1 do mes ate hoje", () => {
    assert.deepEqual(periodoDe("2026-09-25"), { inicio: "2026-09-01", fim: "2026-09-25" });
    assert.deepEqual(periodoDe("2026-01-01"), { inicio: "2026-01-01", fim: "2026-01-01" });
  });
});

describe("coletar", () => {
  const hoje = "2026-09-25";

  test("cada situacao sai com o nome certo, na ordem das fontes", async () => {
    const fontes = [
      fonte("a", async () => ({ leads: 3 })),
      fonte("b", async () => null),
      fonte("c", async () => { throw new Error("HTTP 500"); }),
      fonte("d", async () => ({})),
    ];
    const env = { A_TOKEN: "1", B_TOKEN: "1", C_TOKEN: "1" }; // D sem chave

    const resultados = await coletar({ hoje, fontes, env });

    assert.deepEqual(resultados, [
      { chave: "a", situacao: "ok", dados: { leads: 3 } },
      { chave: "b", situacao: "vazia" },
      { chave: "c", situacao: "falhou", erro: "HTTP 500" },
      { chave: "d", situacao: "sem_chave" },
    ]);
  });

  test("uma que falha nao derruba as outras", async () => {
    const fontes = [
      fonte("a", async () => { throw new Error("fora do ar"); }),
      fonte("b", async () => ({ leads: 1 })),
    ];
    const resultados = await coletar({ hoje, fontes, env: { A_TOKEN: "1", B_TOKEN: "1" } });
    assert.deepEqual(resultados.map((r) => r.situacao), ["falhou", "ok"]);
  });

  test("sem chave nao chama a API", async () => {
    let chamou = false;
    const fontes = [fonte("a", async () => { chamou = true; return {}; })];
    await coletar({ hoje, fontes, env: {} });
    assert.equal(chamou, false);
  });

  test("variavel vazia conta como faltando", async () => {
    const fontes = [fonte("a", async () => ({}), ["A_TOKEN", "A_CONTA"])];
    const [r] = await coletar({ hoje, fontes, env: { A_TOKEN: "x", A_CONTA: "" } });
    assert.equal(r.situacao, "sem_chave");
  });

  test("--apenas roda so as escolhidas", async () => {
    const fontes = [fonte("a", async () => ({})), fonte("b", async () => ({}))];
    const resultados = await coletar({ hoje, fontes, chaves: ["b"], env: { A_TOKEN: "1", B_TOKEN: "1" } });
    assert.deepEqual(resultados.map((r) => r.chave), ["b"]);
  });

  test("as fontes recebem o periodo e o ambiente", async () => {
    let recebido;
    const fontes = [fonte("a", async (periodo, env) => { recebido = { periodo, env }; return {}; })];
    const env = { A_TOKEN: "1" };
    await coletar({ hoje, fontes, env });
    assert.deepEqual(recebido, { periodo: { inicio: "2026-09-01", fim: hoje }, env });
  });

  test("roda ao mesmo tempo, nao uma depois da outra", async () => {
    const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));
    const fontes = [1, 2, 3].map((n) => fonte(`f${n}`, async () => { await espera(80); return {}; }));
    const env = { F1_TOKEN: "1", F2_TOKEN: "1", F3_TOKEN: "1" };

    const inicio = Date.now();
    await coletar({ hoje, fontes, env });

    assert.ok(Date.now() - inicio < 200, "tres esperas de 80 ms em serie passariam de 240 ms");
  });

  test("segredo que escapar na mensagem de erro e coberto", async () => {
    const fontes = [fonte("a", async () => { throw new Error("token rejeitado: s3gr3d0-longo"); })];
    const [r] = await coletar({ hoje, fontes, env: { A_TOKEN: "s3gr3d0-longo" } });
    assert.equal(r.erro, "token rejeitado: ***");
  });
});

describe("redigir", () => {
  test("cobre todas as ocorrencias e so de variaveis com cara de segredo", () => {
    const f = { variaveis: ["X_TOKEN", "X_CONTA"] };
    const env = { X_TOKEN: "abc123def456", X_CONTA: "99999999" };
    assert.equal(
      redigir("abc123def456 e abc123def456, conta 99999999", f, env),
      "*** e ***, conta 99999999",
    );
  });

  test("valor curto nao e redigido: estragaria a mensagem sem proteger nada", () => {
    const f = { variaveis: ["X_TOKEN"] };
    assert.equal(redigir("invalid_grant", f, { X_TOKEN: "r" }), "invalid_grant");
  });
});
