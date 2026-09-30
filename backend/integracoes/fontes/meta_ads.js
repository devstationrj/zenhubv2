// Meta Ads — investimento, alcance e leads das campanhas.
//
// Precisa de META_ADS_TOKEN e META_ADS_ACCOUNT_ID no .env.
// O token e de sistema (nao expira): Business Manager > Configuracoes >
// Usuarios do sistema.

import { pedirJson } from "../http.js";
import { inteiro, numero } from "../valores.js";

const API = "https://graph.facebook.com/v21.0";
const ACOES_DE_LEAD = new Set(["lead", "onsite_conversion.lead_grouped"]);

export const metaAds = {
  chave: "meta_ads",
  variaveis: ["META_ADS_TOKEN", "META_ADS_ACCOUNT_ID"],

  async buscar({ inicio, fim }, env) {
    const parametros = new URLSearchParams({
      access_token: env.META_ADS_TOKEN,
      fields: "spend,reach,actions",
      time_range: JSON.stringify({ since: inicio, until: fim }),
    });
    const corpo = await pedirJson(`${API}/act_${env.META_ADS_ACCOUNT_ID}/insights?${parametros}`);

    const linha = (corpo.data ?? [])[0];
    if (!linha) return null;

    let leads = 0;
    for (const acao of linha.actions ?? []) {
      if (ACOES_DE_LEAD.has(acao.action_type)) leads += inteiro(acao.value, "actions");
    }

    return {
      investimento: numero(linha.spend, "spend"),
      alcance: inteiro(linha.reach, "reach"),
      leads,
    };
  },
};
