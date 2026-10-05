// O retrato do canal do YouTube (aba YouTube das Metricas): o que se le da API,
// como se soma mes a mes e as regras de quando buscar.

import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { criarPainelDoYoutube, filtroDoCanal, resumoDoCanal } from "../../backend/integracoes/youtube_canal.js";
import { restaurarRede, simularRede } from "../apoio-rede.js";

afterEach(restaurarRede);

const env = { YOUTUBE_API_KEY: "chave-secreta", YOUTUBE_CHANNEL_ID: "UCabcdefghijklmnopqrstuv" };

const canal = {
  corpo: {
    items: [{
      snippet: { title: "Zen Seguros" },
      statistics: { viewCount: "9000", subscriberCount: "1200", videoCount: "3" },
      contentDetails: { relatedPlaylists: { uploads: "UUenvios" } },
    }],
  },
};
const envios = { corpo: { items: [{ contentDetails: { videoId: "v1" } }, { contentDetails: { videoId: "v2" } }, { contentDetails: { videoId: "v3" } }] } };
const videos = {
  corpo: {
    items: [
      { id: "v1", snippet: { title: "Seguro auto", publishedAt: "2026-10-02T12:00:00Z" }, statistics: { viewCount: "500", likeCount: "40", commentCount: "10" } },
      // Comentarios desligados: a API omite o campo.
      { id: "v2", snippet: { title: "Seguro vida", publishedAt: "2026-10-20T12:00:00Z" }, statistics: { viewCount: "300", likeCount: "20" } },
      // Velho demais para os 12 meses: conta no total, nao no mes a mes.
      { id: "v3", snippet: { title: "Antigo", publishedAt: "2024-01-05T12:00:00Z" }, statistics: { viewCount: "8000", likeCount: "100", commentCount: "5" } },
    ],
  },
};

describe("filtroDoCanal", () => {
  test("aceita o ID, o @ e o endereco do canal", () => {
    assert.deepEqual(filtroDoCanal("UCabcdefghijklmnopqrstuv"), { id: "UCabcdefghijklmnopqrstuv" });
    assert.deepEqual(filtroDoCanal("https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv"), { id: "UCabcdefghijklmnopqrstuv" });
    assert.deepEqual(filtroDoCanal("@zenseguros"), { forHandle: "@zenseguros" });
    assert.deepEqual(filtroDoCanal(" https://youtube.com/@zen.seguros/videos "), { forHandle: "@zen.seguros" });
    assert.deepEqual(filtroDoCanal("zenseguros"), { forHandle: "@zenseguros" });
  });
});

describe("resumoDoCanal", () => {
  test("soma visualizacoes e interacoes, mes a mes pela publicacao", async () => {
    const chamadas = simularRede([canal, envios, videos]);

    const r = await resumoDoCanal(env, { hoje: "2026-10-05" });

    assert.equal(r.nome, "Zen Seguros");
    assert.equal(r.inscritos, 1200);
    assert.equal(r.visualizacoes, 9000);
    assert.equal(r.curtidas, 160);
    assert.equal(r.comentarios, 15);
    assert.equal(r.interacoes, 175);
    assert.equal(r.meses.length, 12);
    assert.equal(r.meses[0].periodo, "2025-11-01");
    assert.deepEqual(r.meses.at(-1), { periodo: "2026-10-01", visualizacoes: 800, interacoes: 70, videos: 2 });
    assert.deepEqual(r.destaques.map((v) => v.id), ["v3", "v1", "v2"]);
    assert.equal(r.incompleto, false);

    assert.equal(new URL(chamadas[0].url).searchParams.get("id"), "UCabcdefghijklmnopqrstuv");
    assert.equal(new URL(chamadas[1].url).searchParams.get("playlistId"), "UUenvios");
    assert.equal(new URL(chamadas[2].url).searchParams.get("id"), "v1,v2,v3");
  });

  test("canal que nao existe vira erro sem a chave na mensagem", async () => {
    simularRede([{ corpo: { items: [] } }]);
    await assert.rejects(resumoDoCanal(env, { hoje: "2026-10-05" }), (e) => {
      assert.match(e.message, /canal não encontrado/);
      assert.ok(!e.message.includes("chave-secreta"));
      return true;
    });
  });

  test("API recusando a chave tambem nao vaza a chave", async () => {
    simularRede([{ status: 400, corpo: { error: { message: "API key not valid" } } }]);
    await assert.rejects(resumoDoCanal(env, { hoje: "2026-10-05" }), (e) => !e.message.includes("chave-secreta"));
  });
});

describe("painel do YouTube", () => {
  test("so busca ligado, respeita a validade e avisa a tela quando chega", async () => {
    let agora = 0;
    const avisos = [];
    const painel = criarPainelDoYoutube({
      env, hoje: () => "2026-10-05", publicar: (a) => avisos.push(a), registrar: { error() {} }, agora: () => agora,
    });

    simularRede([canal, envios, videos]);
    assert.equal(painel.atual().buscando, true);
    await painel.esperar();
    assert.deepEqual(avisos, ["canais"]);
    assert.equal(painel.atual().resumo.interacoes, 175);

    agora = 4 * 60_000; // ainda vale: nenhuma chamada (a rede simulada estouraria)
    assert.equal(painel.atual().buscando, false);

    const desligado = criarPainelDoYoutube({ env: {}, hoje: () => "2026-10-05" });
    assert.deepEqual(desligado.atual(), { ligado: false, resumo: null, minutos: null, erro: null, buscando: false });
  });
});
