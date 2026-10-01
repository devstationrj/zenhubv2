// A tela de Metricas e o seletor de integracoes: a escolha vem da URL
// (?fonte=), a tela traz sempre todas as secoes e cada plataforma tem a sua.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { subir } from "./apoio-web.js";

let app;
let leitor;

before(async () => {
  app = await subir();
  await app.criarConta("leitor", "Diretoria");
  leitor = app.navegador();
  await leitor.entrar("leitor");
});
after(() => app.encerrar());

const ativa = (texto) => /data-fonte-ativa="([^"]*)"/.exec(texto)?.[1];

describe("seletor de integracoes das Metricas", () => {
  test("lista Todas, o CRM e cada plataforma; sem escolha, abre em Todas", async () => {
    const t = (await leitor.get("/metricas/")).texto;
    const itens = [...t.matchAll(/class="seletor-fonte[^"]*" href="\?fonte=([a-z_]+)"/g)].map((m) => m[1]);
    assert.deepEqual(itens, ["todas", "rd_crm", "meta_ads", "youtube", "google_ads"]);
    assert.equal(ativa(t), "todas");
    assert.match(t, /data-fonte="todas"\s+aria-current="true"/);
  });

  test("?fonte= escolhe a integracao; valor desconhecido cai em Todas", async () => {
    const t = (await leitor.get("/metricas/?fonte=meta_ads")).texto;
    assert.equal(ativa(t), "meta_ads");
    assert.match(t, /data-fonte="meta_ads"\s+aria-current="true"/);
    assert.equal(ativa((await leitor.get("/metricas/?fonte=%22%3E%3Cscript%3E")).texto), "todas");
    assert.equal(ativa((await leitor.get("/metricas/?fonte=a&fonte=b")).texto), "todas");
  });

  test("integracao desligada aparece como desligada e a secao dela explica onde ligar", async () => {
    const t = (await leitor.get("/metricas/")).texto.replace(/\s+/g, " ");
    assert.match(t, /class="seletor-fonte desligada" href="\?fonte=meta_ads"/);
    assert.match(t, /<section class="metricas-secao" data-fonte="meta_ads">.*?Meta Ads ainda não está ligado/);
    assert.match(t, /<section class="metricas-secao" data-fonte="rd_crm">.*?RD Station CRM ainda não está ligado/);
  });

  test("a secao de cada plataforma mostra so os numeros do canal dela", async () => {
    const mes = `${new Date().toISOString().slice(0, 7)}-01`;
    const base = { periodo: mes, alcance: 0, conversas: 0, observacoes: "", atualizado_em: "2026-01-01 00:00:00.000000" };
    await app.banco.inserir("core_metrica", { ...base, canal: "trafego", investimento: 1000, leads: 11, origem: "meta_ads" });
    await app.banco.inserir("core_metrica", { ...base, canal: "google_ads", investimento: 500, leads: 4, origem: "google_ads" });

    const t = (await leitor.get("/metricas/?parcial=principal")).texto;
    const secao = (chave) => t.split(`data-fonte="${chave}"`)[1].split("</section>")[0];
    assert.match(secao("meta_ads"), /último valor 11 em/);
    assert.match(secao("google_ads"), /último valor 4 em/);
    assert.match(secao("todas"), /último valor 15 em/, "em Todas, a soma das plataformas");
    assert.match(secao("youtube"), /YouTube ainda não está ligado/);
  });
});
