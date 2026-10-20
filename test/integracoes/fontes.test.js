import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { googleAds } from "../../backend/integracoes/fontes/google_ads.js";
import { metaAds } from "../../backend/integracoes/fontes/meta_ads.js";
import { youtube } from "../../backend/integracoes/fontes/youtube.js";
import { restaurarRede, simularRede } from "../apoio-rede.js";

const periodo = { inicio: "2026-09-01", fim: "2026-09-25" };

afterEach(restaurarRede);

describe("Meta Ads", () => {
  const env = { META_ADS_TOKEN: "segredo-da-meta", META_ADS_ACCOUNT_ID: "123456" };

  test("conta os leads pela acao 'lead' (sem somar os pedacos dela) e le os numeros que vem como texto", async () => {
    const chamadas = simularRede([{
      corpo: {
        data: [{
          spend: "150.50",
          reach: "1000",
          actions: [
            { action_type: "lead", value: "7" },
            { action_type: "onsite_conversion.lead_grouped", value: "5.0" },
            { action_type: "link_click", value: "999" },
          ],
        }],
      },
    }]);

    const dados = await metaAds.buscar(periodo, env);

    assert.deepEqual(dados, { investimento: 150.5, alcance: 1000, leads: 7 });
    const url = new URL(chamadas[0].url);
    assert.equal(url.pathname, "/v25.0/act_123456/insights");
    assert.equal(url.searchParams.get("time_range"), '{"since":"2026-09-01","until":"2026-09-25"}');
  });

  test("sem a acao 'lead', vale o lead dos formularios da Meta; conta com act_ na frente nao dobra o prefixo", async () => {
    const chamadas = simularRede([{
      corpo: { data: [{ spend: "10", reach: "5", actions: [{ action_type: "onsite_conversion.lead_grouped", value: "3" }] }] },
    }]);
    const dados = await metaAds.buscar(periodo, { ...env, META_ADS_ACCOUNT_ID: "act_123456" });
    assert.equal(dados.leads, 3);
    assert.equal(new URL(chamadas[0].url).pathname, "/v25.0/act_123456/insights");
  });

  test("sem linha no periodo devolve null", async () => {
    simularRede([{ corpo: { data: [] } }]);
    assert.equal(await metaAds.buscar(periodo, env), null);
  });

  test("valor que nao e numero falha em vez de virar zero", async () => {
    simularRede([{ corpo: { data: [{ spend: "abc", reach: "1" }] } }]);
    await assert.rejects(metaAds.buscar(periodo, env), /valor inesperado/);
  });

  test("a mensagem de erro nao leva a URL, que tem o token", async () => {
    simularRede([{ status: 400, corpo: { error: { message: "Invalid OAuth access token" } } }]);
    await assert.rejects(metaAds.buscar(periodo, env), (erro) => {
      assert.equal(erro.message, "HTTP 400: Invalid OAuth access token");
      assert.ok(!erro.message.includes("segredo-da-meta"));
      assert.ok(!erro.message.includes("graph.facebook.com"));
      return true;
    });
  });

  test("falha de rede vira mensagem sem detalhe da URL", async () => {
    simularRede([{ falhaDeRede: true }]);
    await assert.rejects(metaAds.buscar(periodo, env), { message: "falha de rede ao chamar a API" });
  });
});

describe("YouTube", () => {
  const env = { YOUTUBE_API_KEY: "chave-do-youtube", YOUTUBE_CHANNEL_ID: "UC123" };

  test("le as estatisticas do canal", async () => {
    const chamadas = simularRede([{
      corpo: { items: [{ statistics: { viewCount: "5000", subscriberCount: "300", videoCount: "42" } }] },
    }]);

    const dados = await youtube.buscar(periodo, env);

    assert.deepEqual(dados, { alcance: 5000, inscritos: 300, videos: 42 });
    const url = new URL(chamadas[0].url);
    assert.equal(url.searchParams.get("id"), "UC123");
    assert.equal(url.searchParams.get("part"), "statistics");
  });

  test("canal que nao existe devolve null", async () => {
    simularRede([{ corpo: { items: [] } }]);
    assert.equal(await youtube.buscar(periodo, env), null);
  });
});

describe("Google Ads", () => {
  const env = {
    GOOGLE_ADS_CLIENT_ID: "id",
    GOOGLE_ADS_CLIENT_SECRET: "segredo",
    GOOGLE_ADS_REFRESH_TOKEN: "refresh",
    GOOGLE_ADS_DEVELOPER_TOKEN: "dev-token",
    GOOGLE_ADS_CUSTOMER_ID: "123-456-7890",
  };
  const resposta = {
    corpo: { results: [{ metrics: { costMicros: "2500000", impressions: "8000", conversions: 3.4 } }] },
  };

  test("troca o refresh token, consulta a conta sem hifens e converte micros em reais", async () => {
    const chamadas = simularRede([{ corpo: { access_token: "acesso" } }, resposta]);

    const dados = await googleAds.buscar(periodo, env);

    assert.deepEqual(dados, { investimento: 2.5, alcance: 8000, leads: 3 });

    const [token, consulta] = chamadas;
    assert.equal(token.url, "https://oauth2.googleapis.com/token");
    assert.equal(token.pedido.body.get("grant_type"), "refresh_token");
    assert.equal(token.pedido.body.get("refresh_token"), "refresh");

    assert.equal(consulta.url, "https://googleads.googleapis.com/v25/customers/1234567890/googleAds:search");
    assert.equal(consulta.pedido.headers.Authorization, "Bearer acesso");
    assert.equal(consulta.pedido.headers["developer-token"], "dev-token");
    assert.ok(!("login-customer-id" in consulta.pedido.headers));
    const { query } = JSON.parse(consulta.pedido.body);
    assert.match(query, /BETWEEN '2026-09-01' AND '2026-09-25'/);
  });

  // O Google aposentou os developer tokens em 09/09/2026 e nao emite mais
  // nenhum. Quem entrar agora nao tem o que por nessa variavel, entao mandar o
  // cabecalho vazio — que o Google recusa — deixaria a integracao morta para
  // todo mundo que comecar hoje.
  test("sem developer token, o cabecalho simplesmente nao vai", async () => {
    const chamadas = simularRede([{ corpo: { access_token: "acesso" } }, resposta]);
    const { GOOGLE_ADS_DEVELOPER_TOKEN, ...semToken } = env;

    const dados = await googleAds.buscar(periodo, semToken);

    assert.deepEqual(dados, { investimento: 2.5, alcance: 8000, leads: 3 });
    assert.ok(!("developer-token" in chamadas[1].pedido.headers));
  });

  test("conta gerenciadora (MCC) entra no cabecalho, sem hifens", async () => {
    const chamadas = simularRede([{ corpo: { access_token: "acesso" } }, resposta]);
    await googleAds.buscar(periodo, { ...env, GOOGLE_ADS_LOGIN_CUSTOMER_ID: "999-888-7777" });
    assert.equal(chamadas[1].pedido.headers["login-customer-id"], "9998887777");
  });

  test("sem linhas no periodo devolve null", async () => {
    simularRede([{ corpo: { access_token: "acesso" } }, { corpo: {} }]);
    assert.equal(await googleAds.buscar(periodo, env), null);
  });

  test("refresh token revogado explica o motivo", async () => {
    simularRede([{
      status: 400,
      corpo: { error: "invalid_grant", error_description: "Token has been expired or revoked." },
    }]);
    await assert.rejects(googleAds.buscar(periodo, env), {
      message: "HTTP 400: invalid_grant: Token has been expired or revoked.",
    });
  });
});
