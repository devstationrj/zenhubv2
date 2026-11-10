// A tela de Metricas e o seletor de integracoes: a escolha vem da URL
// (?fonte=), a tela traz sempre todas as secoes e cada plataforma tem a sua.

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";

import { restaurarRede, simularRede } from "./apoio-rede.js";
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
  test("lista Todas, o RD Station e cada plataforma; sem escolha, abre em Todas", async () => {
    const t = (await leitor.get("/metricas/")).texto;
    const [topo, rd] = t.split('class="seletor-fontes sub"');
    const itens = (texto) => [...texto.matchAll(/class="seletor-fonte[^"]*" href="\?fonte=([a-z_]+)"/g)].map((m) => m[1]);
    // Nada do RD ligado: o "RD Station" de cima abre no Comercial.
    assert.deepEqual(itens(topo), ["todas", "rd_crm", "meta_ads", "youtube", "google_ads"]);
    assert.match(topo, /data-grupo="rd_marketing rd_conversas rd_crm"/);
    assert.deepEqual(itens(rd), ["rd_marketing", "rd_conversas", "rd_crm"]);
    assert.match(rd.replace(/\s+/g, " "), /<b>Marketing<\/b>.*<b>Conversas<\/b>.*<b>Comercial<\/b>/);
    assert.equal(ativa(t), "todas");
    assert.match(t, /data-fonte="todas"\s+aria-current="true"/);
  });

  test("um produto do RD escolhido acende o RD Station de cima e o produto na segunda escolha", async () => {
    const t = (await leitor.get("/metricas/?fonte=rd_conversas")).texto;
    assert.equal(ativa(t), "rd_conversas");
    const [topo, rd] = t.split('class="seletor-fontes sub"');
    assert.match(topo, /href="\?fonte=rd_conversas" data-fonte="rd_conversas"\s+data-grupo="[^"]+"\s+aria-current="true"/);
    assert.match(rd, /data-fonte="rd_conversas"\s+aria-current="true"/);
    assert.match(t, /<section class="metricas-secao seletor-rd" data-fonte="rd_marketing rd_conversas rd_crm">/);
    assert.equal(ativa((await leitor.get("/metricas/?fonte=rd_crm")).texto), "rd_crm", "o endereco antigo do CRM continua valendo");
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
    assert.match(t, /<section class="metricas-secao" data-fonte="rd_conversas">.*?RD Station Conversas ainda não está ligado/);
    assert.match(t, /<section class="metricas-secao" data-fonte="rd_marketing">.*?RD Station Marketing ainda não está ligado/);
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

describe("aba YouTube das Metricas", () => {
  test("com o canal ligado, mostra visualizacoes, interacoes e os videos, em preto e vermelho", async () => {
    const yt = await subir({ env: { YOUTUBE_API_KEY: "chave", YOUTUBE_CHANNEL_ID: "@zenseguros" } });
    try {
      await yt.criarConta("dir", "Diretoria");
      const quem = yt.navegador();
      await quem.entrar("dir");
      const hoje = new Date().toISOString().slice(0, 10);
      simularRede([
        { corpo: { items: [{ snippet: { title: "Zen Seguros" }, statistics: { viewCount: "9000", subscriberCount: "1200", videoCount: "1" }, contentDetails: { relatedPlaylists: { uploads: "UU1" } } }] } },
        { corpo: { items: [{ contentDetails: { videoId: "v1" } }] } },
        { corpo: { items: [{ id: "v1", snippet: { title: "Seguro <auto>", publishedAt: `${hoje}T10:00:00Z` }, statistics: { viewCount: "500", likeCount: "40", commentCount: "10" } }] } },
      ]);

      const antes = (await quem.get("/metricas/?fonte=youtube")).texto;
      assert.match(antes, /Buscando os números do canal/);
      await yt.central.youtube.esperar();

      const t = (await quem.get("/metricas/?fonte=youtube&parcial=principal")).texto;
      const secao = t.split('data-fonte="youtube"')[1].split("</section>")[0];
      assert.match(secao, /class="yt-logo"/);
      assert.match(secao, /Zen Seguros/);
      assert.match(secao, /<b>9\.000<\/b>/);
      assert.match(secao, /<b>50<\/b>/, "interacoes = curtidas + comentarios");
      assert.match(secao, /Seguro &lt;auto&gt;/, "titulo do video sempre escapado");
      assert.match(secao, /youtube\.com\/watch\?v=v1/);
      assert.match(t, /<section class="metricas-secao youtube" data-fonte="youtube">/);
    } finally {
      restaurarRede();
      await yt.encerrar();
    }
  });
});

describe("graficos interativos das Metricas (10/11/2026)", () => {
  test("com duas plataformas no mes, aparecem as roscas de investimento e de leads, com legenda e tabela", async () => {
    const mes = new Date().toISOString().slice(0, 7);
    const linha = (canal, investimento, leads) => app.banco.inserir("core_metrica", {
      canal, periodo: `${mes}-01`, investimento, alcance: 100, leads, conversas: 0, observacoes: "",
      origem: "meta_ads", atualizado_em: new Date().toISOString().replace("T", " ").replace("Z", "000"),
    });
    await app.banco.executar("DELETE FROM core_metrica"); // os testes de cima deixam numeros
    await linha("trafego", 3000, 60);
    await linha("google_ads", 1000, 20);
    const { texto } = await leitor.get("/metricas/");
    try {
      assert.match(texto, /<figure class="pizza" data-pizza="[^"]+" data-chave="Onde foi o investimento/);
      assert.match(texto, /<figure class="pizza" data-pizza="[^"]+" data-chave="De onde vieram os leads/);
      // a cor nunca fala sozinha: nome, valor e porcentagem na legenda, e a tabela embaixo
      assert.match(texto, /<span class="pizza-nome"[^>]*>[^<]+<\/span>\s*<b>R\$\s?3\.000<\/b>\s*<small>75%<\/small>/);
      assert.match(texto, /<details class="montanha-tabela">\s*<summary>Ver os números<\/summary>\s*<table>\s*<thead><tr><th scope="col">Parte<\/th>/);
      // a ilha React e carregada, e o script antigo da montanha nao
      assert.match(texto, /<script src="\/static\/js\/graficos-react\.js[^"]*" defer><\/script>/);
      assert.ok(!/js\/graficos\.js/.test(texto));
      assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/.test(texto), "nenhum script inline (a CSP barraria)");
    } finally {
      await app.banco.executar("DELETE FROM core_metrica");
    }
  });

  test("as montanhas levam a moldura para a ilha React redesenhar", async () => {
    const mes = new Date().toISOString().slice(0, 7);
    await app.banco.executar("DELETE FROM core_metrica");
    await app.banco.inserir("core_metrica", {
      canal: "trafego", periodo: `${mes}-01`, investimento: 10, alcance: 10, leads: 3, conversas: 0, observacoes: "",
      origem: "meta_ads", atualizado_em: new Date().toISOString().replace("T", " ").replace("Z", "000"),
    });
    try {
      const { texto } = await leitor.get("/metricas/");
      assert.match(texto, /<figure class="montanha" data-montanha="[^"]+" data-montanha-moldura="[^"]*&quot;largura&quot;:640[^"]*" data-chave="leads">/);
    } finally {
      await app.banco.executar("DELETE FROM core_metrica");
    }
  });
});
