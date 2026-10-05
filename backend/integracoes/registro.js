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
import { VARIAVEIS as VARIAVEIS_RD_CRM } from "./rd_crm.js";
import { VARIAVEIS as VARIAVEIS_TRELLO } from "./trello.js";

const variaveisDe = (chave) => FONTES.find((f) => f.chave === chave).variaveis;

export const INTEGRACOES = [
  {
    chave: "meta_ads",
    nome: "Meta Ads",
    categoria: "Anúncios",
    traz: "Investimento, alcance e leads das campanhas do Facebook e Instagram.",
    onde: "Métricas, na integração Meta Ads (canal Tráfego pago)",
    variaveis: variaveisDe("meta_ads"),
    como:
      "Business Manager > Configurações do negócio > Usuários do sistema. " +
      "Crie um usuário de sistema, gere um token com a permissão ads_read e " +
      "atribua a conta de anúncios a ele. Esse token não expira.",
    quem: "Quem for administrador do Business Manager da Zen.",
    pronta: true,
  },
  {
    chave: "youtube",
    nome: "YouTube",
    categoria: "Conteúdo",
    traz: "Visualizações, interações (curtidas e comentários), inscritos e os vídeos mais vistos do canal.",
    onde: "Métricas, na integração YouTube",
    variaveis: variaveisDe("youtube"),
    como:
      "Google Cloud Console > APIs e serviços > Credenciais > Criar chave de API, " +
      "com a YouTube Data API v3 ativada. No ID do canal vale o @ do canal (ex.: @zenseguros) " +
      "ou o ID que está em studio.youtube.com > Configurações > Configurações avançadas.",
    quem: "Quem tiver o Google da Zen com acesso ao canal.",
    pronta: true,
  },
  {
    chave: "trello",
    nome: "Trello",
    categoria: "Demandas",
    traz: "Os cartões do quadro, com título, lista e prazo.",
    onde: "Demandas — os cartões ainda não viram cartão de um quadro da central",
    variaveis: VARIAVEIS_TRELLO,
    como:
      "trello.com/power-ups/admin para a chave, e o próprio Trello gera o token " +
      "no primeiro uso. O ID do quadro sai da URL dele acrescentando .json.",
    quem: "Qualquer pessoa com acesso ao quadro.",
    pronta: false,
  },
  {
    chave: "mlabs",
    nome: "mLabs",
    categoria: "Conteúdo",
    traz: "Os posts agendados, com data, hora e rede.",
    onde: "Agenda semanal — cada post agendado vira um item",
    variaveis: ["MLABS_TOKEN"],
    como:
      "A API do mLabs não é aberta a todos os planos: é preciso pedir o acesso " +
      "ao suporte deles e confirmar se o plano da Zen inclui.",
    quem: "Quem administra a conta do mLabs — começa por um chamado no suporte.",
    pronta: false,
  },
  {
    chave: "rd_station",
    nome: "RD Station",
    categoria: "Leads",
    traz: "Leads e o estágio de cada um no funil.",
    onde: "Métricas (contagem de leads) e, depois, a ponte com o CRM de vendas",
    variaveis: ["RD_CLIENT_ID", "RD_CLIENT_SECRET", "RD_REFRESH_TOKEN"],
    como:
      "appstore.rdstation.com > área do desenvolvedor: crie um aplicativo e faça " +
      "o fluxo OAuth uma vez para obter o refresh token, que é o que fica no .env.",
    quem: "Quem for administrador da conta do RD Station.",
    pronta: false,
  },
  {
    chave: "rd_crm",
    nome: "RD Station CRM",
    categoria: "Leads",
    traz: "Quantas negociações entraram no funil de vendas no mês, por origem, funil e etapa — só contagens, nenhum dado de cliente.",
    onde: "Métricas e Visão geral, no funil de vendas",
    variaveis: VARIAVEIS_RD_CRM,
    como:
      "crm.rdstation.com > clique no seu perfil > Token da instância. É um token " +
      "só, sem OAuth, e dá acesso de leitura e escrita a toda a conta do CRM.",
    quem: "Quem for administrador da conta do RD Station CRM.",
    pronta: true,
  },
  {
    chave: "google_ads",
    nome: "Google Ads",
    categoria: "Anúncios",
    traz: "Investimento, impressões (alcance) e leads (conversões) das campanhas.",
    onde: "Métricas, na integração Google Ads — separado do Meta Ads, para comparar",
    variaveis: variaveisDe("google_ads"),
    como:
      "O developer token sai do Google Ads > Ferramentas e configurações > Centro de " +
      "API e passa por aprovação do Google, que costuma demorar alguns dias — a mais " +
      "lenta de liberar, então peça primeiro se for ligar alguma. O client_id e o " +
      "client_secret vêm de um app OAuth no Google Cloud Console; o refresh token sai " +
      "de rodar o fluxo OAuth uma vez com esse app e a conta do Google Ads. " +
      "GOOGLE_ADS_LOGIN_CUSTOMER_ID é opcional, só entra se a conta for acessada por " +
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

/** Alguma integracao que traz metrica esta ligada? (decide se a tela de Metricas mostra "Atualizar agora") */
export function temColetaAutomatica(env = process.env) {
  return INTEGRACOES.some((i) => FONTES.some((f) => f.chave === i.chave) && estado(i, env)[0] === "configurada");
}
