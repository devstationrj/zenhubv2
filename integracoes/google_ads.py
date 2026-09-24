"""
Google Ads — investimento, impressoes e leads (conversoes) das campanhas.

Precisa de GOOGLE_ADS_CLIENT_ID, GOOGLE_ADS_CLIENT_SECRET, GOOGLE_ADS_REFRESH_TOKEN,
GOOGLE_ADS_DEVELOPER_TOKEN e GOOGLE_ADS_CUSTOMER_ID no .env. GOOGLE_ADS_LOGIN_CUSTOMER_ID
e opcional — so entra quando a conta e acessada atraves de uma conta gerenciadora (MCC).

O developer token sai do Google Ads > Ferramentas e configuracoes > Centro de API, e
passa por aprovacao do Google (a parte mais lenta de liberar). O client_id/client_secret
vem de um app OAuth no Google Cloud Console; o refresh token sai de rodar o fluxo OAuth
uma vez, fora deste projeto, com esse app e a permissao da conta do Google Ads.
"""

import datetime as dt
import os

import requests

TOKEN_URL = "https://oauth2.googleapis.com/token"
API = "https://googleads.googleapis.com/v18"


def _token_de_acesso(client_id: str, client_secret: str, refresh_token: str) -> str:
    resposta = requests.post(
        TOKEN_URL,
        data={
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        },
        timeout=30,
    )
    resposta.raise_for_status()
    return resposta.json()["access_token"]


def buscar_insights(inicio: dt.date, fim: dt.date) -> dict | None:
    """Devolve os numeros do periodo, ou None se a integracao nao estiver configurada."""
    client_id = os.getenv("GOOGLE_ADS_CLIENT_ID")
    client_secret = os.getenv("GOOGLE_ADS_CLIENT_SECRET")
    refresh_token = os.getenv("GOOGLE_ADS_REFRESH_TOKEN")
    developer_token = os.getenv("GOOGLE_ADS_DEVELOPER_TOKEN")
    conta = os.getenv("GOOGLE_ADS_CUSTOMER_ID")
    if not all([client_id, client_secret, refresh_token, developer_token, conta]):
        return None

    token = _token_de_acesso(client_id, client_secret, refresh_token)
    cabecalhos = {
        "Authorization": f"Bearer {token}",
        "developer-token": developer_token,
        "Content-Type": "application/json",
    }
    login_customer_id = os.getenv("GOOGLE_ADS_LOGIN_CUSTOMER_ID")
    if login_customer_id:
        cabecalhos["login-customer-id"] = login_customer_id.replace("-", "")

    consulta = (
        "SELECT metrics.cost_micros, metrics.impressions, metrics.conversions "
        f"FROM customer WHERE segments.date BETWEEN '{inicio:%Y-%m-%d}' AND '{fim:%Y-%m-%d}'"
    )
    resposta = requests.post(
        f"{API}/customers/{conta.replace('-', '')}/googleAds:search",
        headers=cabecalhos,
        json={"query": consulta},
        timeout=30,
    )
    resposta.raise_for_status()
    linhas = resposta.json().get("results") or []
    if not linhas:
        return None

    m = linhas[0]["metrics"]
    return {
        "investimento": int(m.get("costMicros", 0)) / 1_000_000,
        "alcance": int(m.get("impressions", 0)),
        "leads": round(float(m.get("conversions", 0))),
    }
