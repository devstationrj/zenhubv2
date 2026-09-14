"""
Rotina diaria de coleta.

Rode a mao:      python manage.py coletar_metricas
No servidor:     cron chamando esse mesmo comando as 3h da manha.

Cada integracao que nao estiver configurada no .env e simplesmente pulada,
entao da para ligar uma de cada vez sem quebrar as outras.
"""

import datetime as dt

from django.core.management.base import BaseCommand
from django.utils import timezone

from core.models import Canal, Metrica
from integracoes import meta_ads, youtube


class Command(BaseCommand):
    help = "Busca os numeros do mes corrente nas APIs e grava em Metrica."

    def handle(self, *args, **opcoes):
        hoje = timezone.localdate()
        inicio = hoje.replace(day=1)
        periodo = inicio

        coletas = [
            ("Meta Ads", Canal.TRAFEGO, lambda: meta_ads.buscar_insights(inicio, hoje)),
            ("YouTube", Canal.YOUTUBE, youtube.estatisticas_do_canal),
        ]

        for nome, canal, buscar in coletas:
            try:
                dados = buscar()
            except Exception as erro:  # noqa: BLE001 — uma falha nao pode derrubar as outras
                self.stderr.write(self.style.ERROR(f"{nome}: falhou — {erro}"))
                continue

            if dados is None:
                self.stdout.write(f"{nome}: sem credencial no .env, pulando.")
                continue

            Metrica.objects.update_or_create(
                canal=canal,
                periodo=periodo,
                defaults={
                    "investimento": dados.get("investimento", 0),
                    "alcance": dados.get("alcance", 0),
                    "leads": dados.get("leads", 0),
                    "origem": nome.lower().replace(" ", "_"),
                },
            )
            self.stdout.write(self.style.SUCCESS(f"{nome}: gravado para {periodo:%m/%Y}."))
