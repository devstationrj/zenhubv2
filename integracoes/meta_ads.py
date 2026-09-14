"""
Meta Ads — investimento, alcance e leads das campanhas.

Precisa de META_ADS_TOKEN e META_ADS_ACCOUNT_ID no .env.
O token e de sistema (nao expira): Business Manager > Configuracoes > Usuarios do sistema.
"""

import datetime as dt
import os

import requests

API = "https://graph.facebook.com/v21.0"


def buscar_insights(inicio: dt.date, fim: dt.date) -> dict | None:
    """Devolve os numeros do periodo, ou None se a integracao nao estiver configurada."""
    token = os.getenv("META_ADS_TOKEN")
    conta = os.getenv("META_ADS_ACCOUNT_ID")
    if not token or not conta:
        return None

    resposta = requests.get(
        f"{API}/act_{conta}/insights",
        params={
            "access_token": token,
            "fields": "spend,reach,actions",
            "time_range": f'{{"since":"{inicio:%Y-%m-%d}","until":"{fim:%Y-%m-%d}"}}',
        },
        timeout=30,
    )
    resposta.raise_for_status()
    dados = resposta.json().get("data") or []
    if not dados:
        return None

    linha = dados[0]
    leads = 0
    for acao in linha.get("actions", []):
        if acao.get("action_type") in ("lead", "onsite_conversion.lead_grouped"):
            leads += int(float(acao.get("value", 0)))

    return {
        "investimento": float(linha.get("spend", 0)),
        "alcance": int(linha.get("reach", 0)),
        "leads": leads,
    }
