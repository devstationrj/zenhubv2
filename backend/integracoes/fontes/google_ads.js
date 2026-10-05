// Google Ads — investimento, impressoes (alcance) e leads (conversoes).
//
// Precisa de GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET,
// GOOGLE_ADS_REFRESH_TOKEN e GOOGLE_ADS_CUSTOMER_ID no .env.
// GOOGLE_ADS_LOGIN_CUSTOMER_ID e opcional: so entra quando a conta e acessada
// por uma conta gerenciadora (MCC).
//
// GOOGLE_ADS_DEVELOPER_TOKEN tambem e opcional desde 9 de setembro de 2026,
// quando o Google aposentou os developer tokens: o nivel de acesso passou a
// ficar colado no projeto do Google Cloud que gerou as credenciais OAuth, nao
// num token. Quem se cadastra hoje nem recebe um. O cabecalho continua sendo
// enviado quando a variavel existe, para nao quebrar quem ainda tem o seu.
//
// O que demora e a aprovacao do nivel de acesso, pedida no proprio Cloud
// Console: "Teste" so enxerga contas de teste, entao o painel precisa de
// "Exploracao" (o "Basic" da documentacao em ingles) para ler a conta real.
//
// O client_id e o client_secret vem de um app OAuth no Google Cloud Console; o
// refresh token sai de rodar o fluxo OAuth uma vez, fora deste projeto, com
// esse app e a permissao da conta do Google Ads.

import { pedirJson } from "../http.js";
import { inteiro, numero } from "../valores.js";

const URL_DO_TOKEN = "https://oauth2.googleapis.com/token";
// O Google aposenta versoes da API com o tempo — cada uma vive cerca de um
// ano. Se a coleta passar a falhar com HTTP 404, e aqui que se troca.
// v25 saiu em julho de 2026 e tem sunset previsto para agosto de 2027.
const VERSAO = "v25";
const API = `https://googleads.googleapis.com/${VERSAO}`;

async function tokenDeAcesso(env) {
  const corpo = await pedirJson(URL_DO_TOKEN, {
    metodo: "POST",
    formulario: {
      client_id: env.GOOGLE_ADS_CLIENT_ID,
      client_secret: env.GOOGLE_ADS_CLIENT_SECRET,
      refresh_token: env.GOOGLE_ADS_REFRESH_TOKEN,
      grant_type: "refresh_token",
    },
  });
  if (!corpo.access_token) throw new Error("o Google não devolveu o token de acesso");
  return corpo.access_token;
}

export const googleAds = {
  chave: "google_ads",
  // O developer token nao entra aqui: exigi-lo deixaria a integracao apagada
  // para sempre, porque o Google nao emite mais nenhum.
  variaveis: [
    "GOOGLE_ADS_CLIENT_ID",
    "GOOGLE_ADS_CLIENT_SECRET",
    "GOOGLE_ADS_REFRESH_TOKEN",
    "GOOGLE_ADS_CUSTOMER_ID",
  ],

  async buscar({ inicio, fim }, env) {
    const cabecalhos = { Authorization: `Bearer ${await tokenDeAcesso(env)}` };
    // Mandar o cabecalho vazio e pior que nao mandar: o Google recusa.
    if (env.GOOGLE_ADS_DEVELOPER_TOKEN) {
      cabecalhos["developer-token"] = env.GOOGLE_ADS_DEVELOPER_TOKEN;
    }
    if (env.GOOGLE_ADS_LOGIN_CUSTOMER_ID) {
      cabecalhos["login-customer-id"] = env.GOOGLE_ADS_LOGIN_CUSTOMER_ID.replaceAll("-", "");
    }

    // As datas vem do coletar.js ja validadas (AAAA-MM-DD), por isso entram
    // direto na consulta.
    const consulta =
      "SELECT metrics.cost_micros, metrics.impressions, metrics.conversions " +
      `FROM customer WHERE segments.date BETWEEN '${inicio}' AND '${fim}'`;

    const conta = env.GOOGLE_ADS_CUSTOMER_ID.replaceAll("-", "");
    const corpo = await pedirJson(`${API}/customers/${conta}/googleAds:search`, {
      metodo: "POST",
      cabecalhos,
      json: { query: consulta },
    });

    const linha = (corpo.results ?? [])[0];
    if (!linha) return null;

    const m = linha.metrics ?? {};
    return {
      investimento: numero(m.costMicros, "costMicros") / 1_000_000,
      alcance: inteiro(m.impressions, "impressions"),
      leads: Math.round(numero(m.conversions, "conversions")),
    };
  },
};
