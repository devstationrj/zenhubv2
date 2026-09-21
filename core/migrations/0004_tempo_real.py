"""
Carimbo de ultima alteracao e a tabela de quem esta editando.

O carimbo (`atualizado_em`) e o que permite recusar um salvamento feito em
cima de uma versao velha: o formulario leva a hora que leu, e a view compara
com a hora que esta no banco na hora de gravar.

Adicao pura, sem apagar nem renomear nada. Nas linhas que ja existem o campo
nasce com a hora da migration, que e o mais honesto disponivel.
"""

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


def carimbo():
    return models.DateTimeField(auto_now=True, verbose_name="atualizado em")


COM_CARIMBO = [
    "responsavel",
    "projeto",
    "itemagenda",
    "metrica",
    "influenciador",
    "novelinha",
    "perfildiretor",
    "arquivo",
]


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0003_demanda_imagem"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        *[
            migrations.AddField(model_name=nome, name="atualizado_em", field=carimbo())
            for nome in COM_CARIMBO
        ],
        migrations.CreateModel(
            name="EdicaoAberta",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("tipo", models.CharField(max_length=40, verbose_name="tipo de registro")),
                ("objeto_id", models.PositiveIntegerField(verbose_name="id do registro")),
                ("visto_em", models.DateTimeField(auto_now=True, verbose_name="visto em")),
                (
                    "usuario",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="usuario",
                    ),
                ),
            ],
            options={
                "verbose_name": "edicao aberta",
                "verbose_name_plural": "edicoes abertas",
            },
        ),
        migrations.AddConstraint(
            model_name="edicaoaberta",
            constraint=models.UniqueConstraint(
                fields=("tipo", "objeto_id", "usuario"), name="uma_edicao_por_pessoa_e_registro"
            ),
        ),
        migrations.AddIndex(
            model_name="edicaoaberta",
            index=models.Index(
                fields=["tipo", "objeto_id", "visto_em"], name="core_edicao_tipo_ob_visto_idx"
            ),
        ),
    ]
