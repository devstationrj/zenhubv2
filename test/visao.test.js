// A Visao geral junta tudo: demandas, vendas (CRM), anuncios, agenda e projetos.
// O seletor do topo (?ver=) so decide quais secoes aparecem.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { demandasPorSemana } from "../backend/dominio/consultas.js";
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
const demanda = (titulo, criado_em) => app.banco.inserir("core_demanda", {
  titulo, canal: "instagram", etapa: "backlog", prioridade: "media", prazo: null, observacoes: "",
  trello_card_id: "", criado_em, atualizado_em: criado_em, projeto_id: null, responsavel_id: null, imagem: "",
});

describe("visao geral", () => {
  test("o seletor lista as frentes; sem escolha abre em Tudo, e valor estranho tambem", async () => {
    const t = (await leitor.get("/")).texto;
    const itens = [...t.matchAll(/class="seletor-fonte[^"]*" href="\?ver=([a-z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(itens, ["tudo", "demandas", "vendas", "anuncios", "agenda"]);
    assert.equal(ativa(t), "tudo");
    assert.equal(ativa((await leitor.get("/?ver=vendas")).texto), "vendas");
    assert.equal(ativa((await leitor.get("/?ver=%3Cscript%3E")).texto), "tudo");
  });

  test("sem CRM e sem anuncios, essas secoes ficam fora do Tudo e explicam onde ligar", async () => {
    const t = (await leitor.get("/")).texto.replace(/\s+/g, " ");
    assert.match(t, /<section class="metricas-secao" data-fonte="vendas">.*?RD Station CRM ainda não está ligado/);
    assert.match(t, /<section class="metricas-secao" data-fonte="anuncios">.*?Nenhuma plataforma de anúncios/);
    assert.match(t, /class="seletor-fonte desligada" href="\?ver=vendas"/);
  });

  test("com numeros de anuncio gravados, os graficos entram no Tudo", async () => {
    const mes = `${new Date().toISOString().slice(0, 7)}-01`;
    await app.banco.inserir("core_metrica", {
      canal: "trafego", periodo: mes, investimento: 900, alcance: 5000, leads: 9, conversas: 0, observacoes: "",
      origem: "meta_ads", atualizado_em: "2026-01-01 00:00:00.000000",
    });
    const t = (await leitor.get("/?parcial=principal")).texto;
    assert.match(t, /data-fonte="tudo anuncios"/);
    assert.match(t, /Leads: último valor 9 em/);
    assert.ok(!t.includes("<html"), "o bloco vem sem a pagina em volta");
  });

  test("demandas criadas por semana e as ultimas movimentacoes", async () => {
    await demanda("Carrossel de teste", "2026-09-29 15:00:00.000000");
    await demanda("Video antigo", "2026-09-10 15:00:00.000000");
    await demanda("Fora da janela", "2026-01-05 15:00:00.000000");
    // 02:30 UTC de segunda ainda e domingo a noite em Sao Paulo: conta na semana do domingo 20/09
    await demanda("Virada de fuso", "2026-09-21 02:30:00.000000");

    const semanas = await demandasPorSemana(app.banco, "2026-10-01", "America/Sao_Paulo");
    assert.equal(semanas.length, 8);
    assert.deepEqual(semanas.slice(-4), [
      { inicio: "2026-09-06", n: 1 }, { inicio: "2026-09-13", n: 0 }, { inicio: "2026-09-20", n: 1 }, { inicio: "2026-09-27", n: 1 },
    ]);
    assert.equal(semanas.reduce((s, x) => s + x.n, 0), 3, "a de janeiro fica de fora");

    const t = (await leitor.get("/")).texto;
    assert.match(t, /Últimas movimentações/);
    assert.match(t, /Carrossel de teste/);
  });
});
