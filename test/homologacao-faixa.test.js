// A homologação (ZEN_AMBIENTE=hml, 18/12/2026) se anuncia em toda página e fica fora dos buscadores.
import assert from "node:assert/strict";
import test from "node:test";
import { subir } from "./apoio-web.js";

test("HML: faixa 'Homologação' e [HML] no título em toda página; a produção não mostra", async (t) => {
  const hml = await subir({ config: { ambiente: "hml" } });
  t.after(() => hml.encerrar());
  await hml.criarConta("ana", "Marketing");
  const nav = hml.navegador();
  const entrar = await nav.get("/contas/entrar/");
  assert.match(entrar.texto, /<title>\[HML\] /);
  assert.match(entrar.texto, /class="faixa-hml" role="note"><b>Homologação<\/b>/);
  assert.equal(entrar.cabecalhos.get("x-robots-tag"), "noindex, nofollow, noarchive");
  await nav.entrar("ana");
  const inicio = await nav.get("/meu-dia/");
  assert.match(inicio.texto, /<title>\[HML\] Início — Zen Plus<\/title>/);
  assert.match(inicio.texto, /class="faixa-hml"/);

  const prod = await subir();
  t.after(() => prod.encerrar());
  const p = await prod.navegador().get("/contas/entrar/");
  assert.doesNotMatch(p.texto, /faixa-hml|\[HML\]/);
});
