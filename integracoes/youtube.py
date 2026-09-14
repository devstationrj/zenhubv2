"""
YouTube — visualizacoes e inscritos ganhos no periodo.

Precisa de YOUTUBE_API_KEY e YOUTUBE_CHANNEL_ID no .env.
A chave sai do Google Cloud Console com a YouTube Data API v3 habilitada.
"""

import os

import requests

API = "https://www.googleapis.com/youtube/v3"


def estatisticas_do_canal() -> dict | None:
    chave = os.getenv("YOUTUBE_API_KEY")
    canal = os.getenv("YOUTUBE_CHANNEL_ID")
    if not chave or not canal:
        return None

    resposta = requests.get(
        f"{API}/channels",
        params={"part": "statistics", "id": canal, "key": chave},
        timeout=30,
    )
    resposta.raise_for_status()
    itens = resposta.json().get("items") or []
    if not itens:
        return None

    e = itens[0]["statistics"]
    return {
        "alcance": int(e.get("viewCount", 0)),
        "inscritos": int(e.get("subscriberCount", 0)),
        "videos": int(e.get("videoCount", 0)),
    }
