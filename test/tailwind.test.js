// O Tailwind da Visao geral: so ela carrega o CSS dele, as classes tw: estao
// todas no arquivo gerado, e o arquivo esta em dia com os templates.

import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";

import { construirTailwind, SAIDA } from "../frontend/tailwind/construir.mjs";
import { subir } from "./apoio-web.js";

let app;
let quem;
before(async () => {
  app = await subir();
  await app.criarConta("ana", "Marketing");
  quem = app.navegador();
  await quem.entrar("ana");
});
after(() => app.encerrar());

const semCr = (texto) => texto.replaceAll("\r\n", "\n");
const LINK = /<link rel="stylesheet" href="\/static\/css\/visao-tailwind\.css[^"]*">/;

describe("Tailwind na Visao geral", () => {
  test("so a Visao geral carrega o CSS do Tailwind, depois do CSS do painel", async () => {
    const visao = (await quem.get("/")).texto;
    assert.match(visao, LINK);
    assert.ok(visao.indexOf("area-trabalho.css") < visao.search(LINK), "vem depois, para valer sobre o do painel");
    for (const outra of ["/metricas/", "/agenda/", "/demandas/"]) {
      assert.doesNotMatch((await quem.get(outra)).texto, LINK, outra);
    }
  });

  test("a Visao geral nao tem mais estilo escrito a mao, so a largura das barras", async () => {
    const t = (await quem.get("/?parcial=principal")).texto;
    const estilos = [...t.matchAll(/style="([^"]*)"/g)].map((m) => m[1]);
    assert.ok(estilos.every((e) => /^width:\d+%$/.test(e)), `sobrou: ${estilos.filter((e) => !/^width:\d+%$/.test(e))}`);
    assert.match(t, /class="tw:ml-auto[^"]*" href="\/demandas\/">abrir os quadros →<\/a>/);
  });

  test("cada classe tw: da pagina existe no CSS gerado, e nenhuma classe do painel virou Tailwind", async () => {
    const css = await readFile(SAIDA, "utf8");
    const t = (await quem.get("/")).texto;
    const classes = new Set([...t.matchAll(/class="([^"]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter((c) => c.startsWith("tw:")));
    assert.ok(classes.size > 10);
    // No CSS, ":" "." "[" "(" "," "%" "/" "&" "+" vem escapados com "\".
    const escapar = (c) => c.replace(/[:.[\]()/,%&+]/g, (x) => `\\${x}`);
    for (const c of classes) assert.ok(css.includes(`.${escapar(c)}`), `falta no CSS: ${c}`);
    assert.doesNotMatch(css, /(^|[^\\:])\.(grid|panel|kpi|pill|flex)\{/, "sem prefixo, o Tailwind brigaria com o painel");
    assert.doesNotMatch(css, /\bhtml,|\bbody\{/, "sem o reset (preflight) do Tailwind");
  });

  test("o CSS gerado esta em dia com os templates (rode npm run build)", async () => {
    const pasta = await mkdtemp(path.join(tmpdir(), "tailwind-"));
    try {
      const novo = path.join(pasta, "visao.css");
      await construirTailwind(novo);
      assert.equal(semCr(await readFile(SAIDA, "utf8")), semCr(await readFile(novo, "utf8")),
        "visao-tailwind.css esta velho: rode `npm run build` e mande o arquivo para o git");
    } finally {
      await rm(pasta, { recursive: true, force: true });
    }
  });
});
