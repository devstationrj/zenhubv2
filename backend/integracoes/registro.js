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
import { VARIAVEIS as VARIAVEIS_RD_CONVERSAS } from "./rd_conversas.js";
import { VARIAVEIS as VARIAVEIS_RD_CRM } from "./rd_crm.js";
import { VARIAVEIS as VARIAVEIS_RD_MARKETING } from "./rd_marketing.js";
import { ENDERECO_DE_RETORNO as RETORNO_RD } from "./autorizar_rd.js";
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
    nome: "RD Station Marketing",
    categoria: "Leads",
    traz: "Visitantes, leads, oportunidades e vendas mês a mês, as conversões de cada landing page, formulário e pop-up, e as campanhas de e-mail do mês — só contagens, nenhum contato.",
    onde: "Métricas, em RD Station > Marketing",
    variaveis: VARIAVEIS_RD_MARKETING,
    como:
      "A chave de API do RD Marketing não serve: ela só envia conversões. É preciso um " +
      "aplicativo privado: appstore.rdstation.com > App Publisher > Quero criar um aplicativo > " +
      `Aplicativo privado, com a URL de callback ${RETORNO_RD}. Ele dá o client_id e o ` +
      "client_secret; depois rode node backend/cli.js rd-marketing-token na sua máquina, " +
      "autorize no navegador e copie o refresh token para o .env. Ele não expira.",
    quem: "Quem for administrador da conta do RD Station Marketing.",
    pronta: true,
  },
  {
    chave: "rd_crm",
    nome: "RD Station CRM",
    categoria: "Leads",
    traz: "Quantas negociações entraram no funil de vendas no mês, por origem, funil e etapa — só contagens, nenhum dado de cliente.",
    onde: "Métricas, em RD Station > Comercial, e o resumo na Visão geral",
    variaveis: VARIAVEIS_RD_CRM,
    como:
      "crm.rdstation.com > clique no seu perfil > Token da instância. É um token " +
      "só, sem OAuth, e dá acesso de leitura e escrita a toda a conta do CRM.",
    quem: "Quem for administrador da conta do RD Station CRM.",
    pronta: true,
  },
  {
    chave: "rd_conversas",
    nome: "RD Station Conversas",
    categoria: "Atendimento",
    traz: "Quantos atendimentos o mês teve, no geral e por setor, com tempo de espera, tempo de atendimento, nota média e de onde vieram os contatos novos — só contagens, nenhum dado de cliente.",
    onde: "Métricas, em RD Station > Conversas",
    variaveis: VARIAVEIS_RD_CONVERSAS,
    como:
      "No RD Station Conversas: Apps e Integrações > API (em contas antigas, Canais > " +
      "Configurar canais > Token de API) > Gerar token. Só existe nos planos Pro e Avançado. " +
      "O token dá acesso a toda a conta: a central só lê os relatórios e a lista de atendentes.",
    quem: "Quem for administrador da conta do RD Station Conversas.",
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
      "Tudo sai do Google Cloud Console, num projeto só. Primeiro ative a Google Ads " +
      "API e peça o nível de acesso em Níveis de acesso: \"Teste\" enxerga apenas contas " +
      "de teste, então a conta real precisa de \"Exploração\" — é o passo que demora, " +
      "peça primeiro. Depois, em Credenciais, crie um ID do cliente OAuth do tipo \"App " +
      "para computador\": dá o client_id e o client_secret. O refresh token sai de rodar " +
      "`node backend/cli.js google-ads-token` uma vez, autorizando no navegador com a " +
      "conta que enxerga o Google Ads. Antes disso, publique a tela de permissão OAuth " +
      "(status \"Em produção\"): em \"Teste\", o Google expira o refresh token em 7 dias e " +
      "a coleta para sozinha. O developer token não é mais pedido — o Google parou de " +
      "emiti-los em 09/09/2026 e o nível de acesso passou a ficar no projeto do Cloud. " +
      "GOOGLE_ADS_CUSTOMER_ID é o número no topo da conta do Ads, sem hífens; " +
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
