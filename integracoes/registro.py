"""
O catalogo das integracoes.

Uma integracao aqui e uma promessa: "quando estas chaves existirem no .env,
este dado entra sozinho neste lugar do painel". Enquanto as chaves nao
existem, a promessa fica visivel na tela de Conexoes em vez de sumir.

Isso resolve um problema chato: sem esta tela, uma integracao desligada e
indistinguivel de uma integracao quebrada. Aqui a diferenca fica na cara.

Para somar uma integracao: escreva o modulo em integracoes/ seguindo o
contrato (devolve None quando falta credencial, levanta excecao quando a API
responde errado) e acrescente uma entrada nesta lista.
"""

import os

INTEGRACOES = [
    {
        "chave": "meta_ads",
        "nome": "Meta Ads",
        "categoria": "Anuncios",
        "traz": "Investimento, alcance e leads das campanhas do Facebook e Instagram.",
        "onde": "Canais e metricas, no canal Trafego pago",
        "variaveis": ["META_ADS_TOKEN", "META_ADS_ACCOUNT_ID"],
        "como": (
            "Business Manager > Configuracoes do negocio > Usuarios do sistema. "
            "Crie um usuario de sistema, gere um token com a permissao ads_read e "
            "atribua a conta de anuncios a ele. Esse token nao expira."
        ),
        "quem": "Quem for administrador do Business Manager da Zen.",
        "pronta": True,
    },
    {
        "chave": "youtube",
        "nome": "YouTube",
        "categoria": "Conteudo",
        "traz": "Inscritos, visualizacoes e numero de videos do canal.",
        "onde": "Canais e metricas, no canal YouTube",
        "variaveis": ["YOUTUBE_API_KEY", "YOUTUBE_CHANNEL_ID"],
        "como": (
            "Google Cloud Console > APIs e servicos > Credenciais > Criar chave de API, "
            "com a YouTube Data API v3 ativada. O ID do canal esta em "
            "studio.youtube.com > Configuracoes > Configuracoes avancadas."
        ),
        "quem": "Quem tiver o Google da Zen com acesso ao canal.",
        "pronta": True,
    },
    {
        "chave": "trello",
        "nome": "Trello",
        "categoria": "Demandas",
        "traz": "Os cartoes do quadro, com titulo, lista e prazo.",
        "onde": "Demandas — cada cartao vira uma demanda, casada pelo trello_card_id",
        "variaveis": ["TRELLO_KEY", "TRELLO_TOKEN", "TRELLO_BOARD_ID"],
        "como": (
            "trello.com/power-ups/admin para a chave, e o proprio Trello gera o token "
            "no primeiro uso. O ID do quadro sai da URL dele acrescentando .json."
        ),
        "quem": "Qualquer pessoa com acesso ao quadro.",
        "pronta": False,
    },
    {
        "chave": "mlabs",
        "nome": "mLabs",
        "categoria": "Conteudo",
        "traz": "Os posts agendados, com data, hora e rede.",
        "onde": "Agenda semanal — cada post agendado vira um item",
        "variaveis": ["MLABS_TOKEN"],
        "como": (
            "A API do mLabs nao e aberta a todos os planos: e preciso pedir o acesso "
            "ao suporte deles e confirmar se o plano da Zen inclui."
        ),
        "quem": "Quem administra a conta do mLabs — comeca por um chamado no suporte.",
        "pronta": False,
    },
    {
        "chave": "rd_station",
        "nome": "RD Station",
        "categoria": "Leads",
        "traz": "Leads e o estagio de cada um no funil.",
        "onde": "Canais e metricas (contagem de leads) e, depois, a ponte com o CRM de vendas",
        "variaveis": ["RD_CLIENT_ID", "RD_CLIENT_SECRET", "RD_REFRESH_TOKEN"],
        "como": (
            "appstore.rdstation.com > area do desenvolvedor: crie um aplicativo e faca "
            "o fluxo OAuth uma vez para obter o refresh token, que e o que fica no .env."
        ),
        "quem": "Quem for administrador da conta do RD Station.",
        "pronta": False,
    },
    {
        "chave": "google_ads",
        "nome": "Google Ads",
        "categoria": "Anuncios",
        "traz": "Investimento, impressoes (alcance) e leads (conversoes) das campanhas.",
        "onde": "Canais e metricas, no canal Google Ads — separado do Meta Ads, para comparar",
        "variaveis": [
            "GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN",
            "GOOGLE_ADS_DEVELOPER_TOKEN", "GOOGLE_ADS_CUSTOMER_ID",
        ],
        "como": (
            "O developer token sai do Google Ads > Ferramentas e configuracoes > Centro de "
            "API e passa por aprovacao do Google, que costuma demorar alguns dias — a mais "
            "lenta de liberar, entao peca primeiro se for ligar alguma. O client_id e o "
            "client_secret vem de um app OAuth no Google Cloud Console; o refresh token sai "
            "de rodar o fluxo OAuth uma vez com esse app e a conta do Google Ads. "
            "GOOGLE_ADS_LOGIN_CUSTOMER_ID e opcional, so entra se a conta for acessada por "
            "uma conta gerenciadora (MCC)."
        ),
        "quem": "Quem for administrador da conta do Google Ads.",
        "pronta": True,
    },
]


def estado(integracao):
    """
    Diz em que pe esta uma integracao, sem chamar a API — so olhando o .env.

    Devolve (situacao, faltando):
      configurada  todas as variaveis preenchidas
      parcial      algumas preenchidas, outras nao (quase sempre erro de digitacao)
      desligada    nenhuma preenchida
    """
    faltando = [v for v in integracao["variaveis"] if not os.getenv(v)]
    if not faltando:
        return "configurada", []
    if len(faltando) < len(integracao["variaveis"]):
        return "parcial", faltando
    return "desligada", faltando
