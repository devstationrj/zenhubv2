"""
Popula a central com a estrutura inicial: responsaveis, a rotina fixa da
semana, os projetos ja mapeados e as pastas de arquivos padrao.

Rode uma vez, logo depois do migrate:

    python manage.py popular_inicial

Pode rodar de novo sem medo — nada e duplicado, porque tudo usa
get_or_create. Para tambem gerar a rotina das proximas semanas:

    python manage.py popular_inicial --semanas 8
"""

import datetime as dt

from django.core.management.base import BaseCommand
from django.utils import timezone

from core.models import Arquivo, Canal, ItemAgenda, Projeto, Responsavel

# Responsavel e PESSOA, nunca setor: o setor vai na segunda coluna (`area`).
# A primeira versao deste comando semeava setores aqui ("Marketing", "Design"),
# e isso vazava para a tela de cadastro — "Marketing" como responsavel nao diz
# a ninguem quem vai fazer. A area fica em branco de proposito: quem sabe o
# setor de cada um e o Guilherme, e ele preenche na tela de Equipe.
RESPONSAVEIS = [
    ("Thais", ""),
    ("Erick", ""),
    ("Matheus Passos", ""),
    ("Guilherme", ""),
    ("Matsui", ""),
]

# dia da semana (0 = segunda) -> compromisso fixo
ROTINA = [
    (0, "09:00", "Reuniao de pauta da semana", ItemAgenda.Tipo.REUNIAO, Canal.INTERNO, None),
    (1, "21:00", "21 Live", ItemAgenda.Tipo.LIVE, Canal.LIVE_21, None),
    (2, "14:00", "Gravacao do podcast", ItemAgenda.Tipo.GRAVACAO, Canal.PODCAST, None),
    (3, "18:30", "Publicacao da novelinha", ItemAgenda.Tipo.PUBLICACAO, Canal.NOVELINHAS, None),
    (4, "17:00", "Fechamento dos numeros da semana", ItemAgenda.Tipo.ENTREGA, Canal.INTERNO, None),
]

PROJETOS = [
    ("Central de Marketing", Projeto.Status.ANDAMENTO, "Guilherme", 30,
     "Reunir agenda, demandas, projetos, metricas e parceiros em um lugar so."),
    ("Trafego pago — cotacao de seguro", Projeto.Status.ANDAMENTO, None, 40,
     "Campanhas de Meta e Google voltadas para pedido de cotacao."),
    ("Novelinhas", Projeto.Status.PLANEJAMENTO, None, 15,
     "Serie de videos curtos em formato de historia, para Instagram e Kwai."),
    ("Podcast", Projeto.Status.ANDAMENTO, None, 50,
     "Episodios quinzenais mais os cortes para os canais verticais."),
    ("Perfis da diretoria", Projeto.Status.PLANEJAMENTO, None, 10,
     "Calendario de conteudo para os perfis pessoais dos diretores."),
    ("Influenciadores", Projeto.Status.PLANEJAMENTO, None, 10,
     "Prospeccao, contrato e acompanhamento de entregas dos parceiros."),
]

ARQUIVOS = [
    ("Roteiros", Arquivo.Tipo.PASTA, "Novelinhas", "Um documento por episodio."),
    ("Brutos de video", Arquivo.Tipo.PASTA, "Podcast", "Material de gravacao, separado por data."),
    ("Artes finais", Arquivo.Tipo.PASTA, "Central de Marketing", "Pecas aprovadas, prontas para publicar."),
    ("Planilha de trafego pago", Arquivo.Tipo.PLANILHA, "Trafego pago — cotacao de seguro",
     "Base manual ate a API do Meta entrar."),
    ("Contratos de influenciadores", Arquivo.Tipo.PASTA, "Influenciadores", ""),
    ("Identidade visual", Arquivo.Tipo.PASTA, "Central de Marketing", "Logos, fontes e paleta da marca."),
]


class Command(BaseCommand):
    help = "Cria a estrutura inicial da central (responsaveis, rotina, projetos, pastas)."

    def add_arguments(self, parser):
        parser.add_argument(
            "--semanas", type=int, default=4,
            help="Quantas semanas de rotina fixa gerar a partir de hoje (padrao: 4).",
        )

    def handle(self, *args, **opcoes):
        # --- responsaveis
        pessoas = {}
        for nome, area in RESPONSAVEIS:
            pessoa, criado = Responsavel.objects.get_or_create(nome=nome, defaults={"area": area})
            pessoas[nome] = pessoa
            if criado:
                self.stdout.write(f"  responsavel: {nome}")

        # --- projetos
        projetos = {}
        for nome, status, responsavel, progresso, descricao in PROJETOS:
            projeto, criado = Projeto.objects.get_or_create(
                nome=nome,
                defaults={
                    "status": status,
                    "responsavel": pessoas.get(responsavel),
                    "progresso": progresso,
                    "descricao": descricao,
                },
            )
            projetos[nome] = projeto
            if criado:
                self.stdout.write(f"  projeto: {nome}")

        # --- pastas de arquivos
        for nome, tipo, projeto, obs in ARQUIVOS:
            _, criado = Arquivo.objects.get_or_create(
                nome=nome,
                defaults={"tipo": tipo, "projeto": projetos.get(projeto), "observacoes": obs},
            )
            if criado:
                self.stdout.write(f"  pasta: {nome}")

        # --- rotina fixa das proximas semanas
        hoje = timezone.localdate()
        segunda = hoje - dt.timedelta(days=hoje.weekday())
        criados = 0
        for semana in range(opcoes["semanas"]):
            base = segunda + dt.timedelta(weeks=semana)
            for dia, hora, titulo, tipo, canal, responsavel in ROTINA:
                data = base + dt.timedelta(days=dia)
                if data < hoje:
                    continue  # nao cria compromisso no passado
                _, criado = ItemAgenda.objects.get_or_create(
                    titulo=titulo,
                    data=data,
                    defaults={
                        "hora": dt.time.fromisoformat(hora),
                        "tipo": tipo,
                        "canal": canal,
                        "responsavel": pessoas.get(responsavel),
                    },
                )
                criados += criado
        if criados:
            self.stdout.write(f"  agenda: {criados} compromissos nas proximas {opcoes['semanas']} semanas")

        self.stdout.write(self.style.SUCCESS("Estrutura inicial pronta."))
