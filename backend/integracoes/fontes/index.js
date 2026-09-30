// A lista de quem o coletor sabe buscar. Para somar uma integracao:
//
//   1. escreva o modulo em backend/integracoes/fontes/ com { chave, variaveis, buscar };
//      `buscar` devolve os numeros, devolve null quando a API nao trouxe dado
//      no periodo e levanta Error quando a API responde errado;
//   2. acrescente-o aqui;
//   3. em backend/integracoes/servico.js, ligue a chave ao canal de Metrica
//      (CANAL_DA_INTEGRACAO);
//   4. em backend/integracoes/registro.js, acrescente a ficha da tela de Conexoes
//      (INTEGRACOES).
//
// `variaveis` sao as obrigatorias: faltou alguma, a integracao conta como
// "sem chave" e e pulada, sem chamar a API. A ordem desta lista e a ordem do
// resultado.

import { googleAds } from "./google_ads.js";
import { metaAds } from "./meta_ads.js";
import { youtube } from "./youtube.js";

export const FONTES = [metaAds, youtube, googleAds];
