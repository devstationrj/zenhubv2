// Meta Ads — investimento, alcance e leads das campanhas.
//
// Precisa de META_ADS_TOKEN e META_ADS_ACCOUNT_ID no .env.
// O token e de sistema (nao expira): Business Manager > Configuracoes >
// Usuarios do sistema.

import { pedirJson } from "../http.js";
import { inteiro, numero } from "../valores.js";

// A Meta aposenta cada versao da Marketing API cerca de um ano depois de lancar
// a seguinte (a v21.0 venceu em 09/09/2025). Se a coleta passar a falhar com
// HTTP 400 falando de versao, e aqui que se troca.
const API = "https://graph.facebook.com/v25.0";

// Os tipos de acao de lead, do mais completo ao mais estreito. "lead" e a coluna
// Leads do Gerenciador de Anuncios (todos os leads); os outros sao pedacos dele
// e so contam quando ele nao vem. Somar os tres contaria o mesmo lead duas vezes.
const ACOES_DE_LEAD = ["lead", "onsite_conversion.lead_grouped", "offsite_conversion.fb_pixel_lead"];

/** "act_123", "123" ou "123 " -> "123". */
const contaDe = (id) => String(id).trim().replace(/^act_/, "");

export const metaAds = {
  chave: "meta_ads",
  variaveis: ["META_ADS_TOKEN", "META_ADS_ACCOUNT_ID"],

  async buscar({ inicio, fim }, env) {
    const parametros = new URLSearchParams({
      access_token: env.META_ADS_TOKEN,
      fields: "spend,reach,actions",
      time_range: JSON.stringify({ since: inicio, until: fim }),
    });
    const corpo = await pedirJson(`${API}/act_${contaDe(env.META_ADS_ACCOUNT_ID)}/insights?${parametros}`);

    const linha = (corpo.data ?? [])[0];
    if (!linha) return null;

    const porTipo = new Map((linha.actions ?? []).map((a) => [a.action_type, a.value]));
    const tipo = ACOES_DE_LEAD.find((t) => porTipo.has(t));

    return {
      investimento: numero(linha.spend, "spend"),
      alcance: inteiro(linha.reach, "reach"),
      leads: tipo ? inteiro(porTipo.get(tipo), "actions") : 0,
    };
  },
};
