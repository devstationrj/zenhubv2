// O catalogo das integracoes.
//
// Uma integracao aqui e uma promessa: "quando estas chaves existirem no .env,
// este dado entra sozinho neste lugar do painel". Enquanto as chaves nao
// existem, a promessa fica visivel na tela de Conexoes em vez de sumir.
//
// Sem esta tela, uma integracao desligada e indistinguivel de uma integracao
// quebrada. Aqui a diferenca fica na cara.
//
// As variaveis das integracoes que ja tem codigo vem do proprio modulo — uma
// lista so, que nao tem como divergir do que o codigo realmente le.

import { FONTES } from "./fontes/index.js";
import { VARIAVEIS as VARIAVEIS_TRELLO } from "./trello.js";

const variaveisDe = (chave) => FONTES.find((f) => f.chave === chave).variaveis;

export const INTEGRACOES = [
  {
    chave: "meta_ads",
    nome: "Meta Ads",
    categoria: "Anuncios",
    traz: "Investimento, alcance e leads das campanhas do Facebook e Instagram.",
    onde: "Canais e metricas, no canal Trafego pago",
    variaveis: variaveisDe("meta_ads"),
    como:
      "Business Manager > Configuracoes do negocio > Usuarios do sistema. " +
      "Crie um usuario de sistema, gere um token com a permissao ads_read e " +
      "atribua a conta de anuncios a ele. Esse token nao expira.",
    quem: "Quem for administrador do Business Manager da Zen.",
    pronta: true,
  },
  {
    chave: "youtube",
    nome: "YouTube",
    categoria: "Conteudo",
    traz: "Inscritos, visualizacoes e numero de videos do canal.",
    onde: "Canais e metricas, no canal YouTube",
    variaveis: variaveisDe("youtube"),
    como:
      "Google Cloud Console > APIs e servicos > Credenciais > Criar chave de API, " +
      "com a YouTube Data API v3 ativada. O ID do canal esta em " +
      "studio.youtube.com > Configuracoes > Configuracoes avancadas.",
    quem: "Quem tiver o Google da Zen com acesso ao canal.",
    pronta: true,
  },
  {
    chave: "trello",
    nome: "Trello",
    categoria: "Demandas",
    traz: "Os cartoes do quadro, com titulo, lista e prazo.",
    onde: "Demandas — cada cartao vira uma demanda, casada pelo trello_card_id",
    variaveis: VARIAVEIS_TRELLO,
    como:
      "trello.com/power-ups/admin para a chave, e o proprio Trello gera o token " +
      "no primeiro uso. O ID do quadro sai da URL dele acrescentando .json.",
    quem: "Qualquer pessoa com acesso ao quadro.",
    pronta: false,
  },
  {
    chave: "mlabs",
    nome: "mLabs",
    categoria: "Conteudo",
    traz: "Os posts agendados, com data, hora e rede.",
    onde: "Agenda semanal — cada post agendado vira um item",
    variaveis: ["MLABS_TOKEN"],
    como:
      "A API do mLabs nao e aberta a todos os planos: e preciso pedir o acesso " +
      "ao suporte deles e confirmar se o plano da Zen inclui.",
    quem: "Quem administra a conta do mLabs — comeca por um chamado no suporte.",
    pronta: false,
  },
  {
    chave: "rd_station",
    nome: "RD Station",
    categoria: "Leads",
    traz: "Leads e o estagio de cada um no funil.",
    onde: "Canais e metricas (contagem de leads) e, depois, a ponte com o CRM de vendas",
    variaveis: ["RD_CLIENT_ID", "RD_CLIENT_SECRET", "RD_REFRESH_TOKEN"],
    como:
      "appstore.rdstation.com > area do desenvolvedor: crie um aplicativo e faca " +
      "o fluxo OAuth uma vez para obter o refresh token, que e o que fica no .env.",
    quem: "Quem for administrador da conta do RD Station.",
    pronta: false,
  },
  {
    chave: "google_ads",
    nome: "Google Ads",
    categoria: "Anuncios",
    traz: "Investimento, impressoes (alcance) e leads (conversoes) das campanhas.",
    onde: "Canais e metricas, no canal Google Ads — separado do Meta Ads, para comparar",
    variaveis: variaveisDe("google_ads"),
    como:
      "O developer token sai do Google Ads > Ferramentas e configuracoes > Centro de " +
      "API e passa por aprovacao do Google, que costuma demorar alguns dias — a mais " +
      "lenta de liberar, entao peca primeiro se for ligar alguma. O client_id e o " +
      "client_secret vem de um app OAuth no Google Cloud Console; o refresh token sai " +
      "de rodar o fluxo OAuth uma vez com esse app e a conta do Google Ads. " +
      "GOOGLE_ADS_LOGIN_CUSTOMER_ID e opcional, so entra se a conta for acessada por " +
      "uma conta gerenciadora (MCC).",
    quem: "Quem for administrador da conta do Google Ads.",
    pronta: true,
  },
];

/**
 * Diz em que pe esta uma integracao, sem chamar a API — so olhando o ambiente.
 *
 * Devolve [situacao, faltando]:
 *   configurada  todas as variaveis preenchidas
 *   parcial      algumas preenchidas, outras nao (quase sempre erro de digitacao)
 *   desligada    nenhuma preenchida
 */
export function estado(integracao, env = process.env) {
  const faltando = integracao.variaveis.filter((v) => !env[v]);
  if (faltando.length === 0) return ["configurada", []];
  if (faltando.length < integracao.variaveis.length) return ["parcial", faltando];
  return ["desligada", faltando];
}

/** Alguma integracao que traz metrica esta ligada? (decide se a tela de Canais mostra "Atualizar agora") */
export function temColetaAutomatica(env = process.env) {
  return INTEGRACOES.some((i) => FONTES.some((f) => f.chave === i.chave) && estado(i, env)[0] === "configurada");
}
