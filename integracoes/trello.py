"""
Trello — espelha os cards do quadro nas demandas da central.

Precisa de TRELLO_KEY, TRELLO_TOKEN e TRELLO_BOARD_ID no .env.
Chave e token: https://trello.com/power-ups/admin
"""

import os

import requests

API = "https://api.trello.com/1"

# Nome da lista no Trello -> etapa na central. Ajuste conforme o seu quadro.
MAPA_LISTAS = {
    "backlog": "backlog",
    "fazendo": "producao",
    "producao": "producao",
    "aprovacao": "aprovacao",
    "agendado": "agendado",
    "publicado": "publicado",
}


def listar_cards() -> list[dict]:
    chave, token, quadro = (
        os.getenv("TRELLO_KEY"),
        os.getenv("TRELLO_TOKEN"),
        os.getenv("TRELLO_BOARD_ID"),
    )
    if not all((chave, token, quadro)):
        return []

    resposta = requests.get(
        f"{API}/boards/{quadro}/cards",
        params={"key": chave, "token": token, "fields": "name,desc,due,idList"},
        timeout=30,
    )
    resposta.raise_for_status()
    return resposta.json()
