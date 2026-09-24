"""
Rotina diaria de coleta.

Rode a mao:      python manage.py coletar_metricas
No servidor:     cron chamando esse mesmo comando as 3h da manha.

O que sabe buscar mora em integracoes/coleta.py — a tela de Canais usa a
mesma funcao quando alguem abre a pagina. Duas copias da mesma logica dariam,
mais cedo ou mais tarde, numeros diferentes dependendo de por onde vieram.

Cada integracao que nao estiver configurada no .env e simplesmente pulada,
entao da para ligar uma de cada vez sem quebrar as outras.
"""

from django.core.management.base import BaseCommand

from integracoes.coleta import coletar


class Command(BaseCommand):
    help = "Busca os numeros do mes corrente nas APIs e grava em Metrica."

    def add_arguments(self, parser):
        parser.add_argument(
            "--apenas", nargs="+", metavar="CHAVE",
            help="Coleta so estas integracoes (ex.: --apenas google_ads meta_ads).",
        )

    def handle(self, *args, **opcoes):
        # A rotina diaria sempre busca de novo: e ela que garante o fechamento
        # do dia, mesmo que alguem tenha aberto a tela cinco minutos antes.
        for r in coletar(chaves=opcoes.get("apenas"), forcar=True):
            nome, situacao = r["nome"], r["situacao"]
            if situacao == "gravado":
                self.stdout.write(self.style.SUCCESS(f"{nome}: gravado."))
            elif situacao == "sem_chave":
                self.stdout.write(f"{nome}: sem credencial no .env, pulando.")
            elif situacao == "vazia":
                self.stdout.write(f"{nome}: configurada, mas a API nao devolveu dado no periodo.")
            elif situacao == "fresca":
                self.stdout.write(f"{nome}: buscada ha instantes, mantida.")
            else:
                self.stderr.write(self.style.ERROR(f"{nome}: falhou — {r.get('erro')}"))
