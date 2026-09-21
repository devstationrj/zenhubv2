"""
Linha do tempo da demanda e a ponte entre responsavel e conta de acesso.

Duas adicoes, nenhuma remocao:

  Responsavel.usuario  liga quem faz a quem entra no painel. Opcional — e o
                       que permite "minhas demandas" funcionar.
  Movimento            comentarios e historico de alteracoes de uma demanda,
                       na mesma linha do tempo.
"""

import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0004_tempo_real"),
        migrations.swappable_dependency(settings.AUTH_USER_MODEL),
    ]

    operations = [
        migrations.AddField(
            model_name="responsavel",
            name="usuario",
            field=models.OneToOneField(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name="responsavel",
                to=settings.AUTH_USER_MODEL,
                verbose_name="conta de acesso",
                help_text=(
                    "So preencha se esta pessoa entra no painel. "
                    "Serve para ela ver as demandas dela."
                ),
            ),
        ),
        migrations.CreateModel(
            name="Movimento",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                (
                    "tipo",
                    models.CharField(
                        choices=[
                            ("comentario", "Comentario"),
                            ("alteracao", "Alteracao"),
                            ("etapa", "Mudanca de etapa"),
                            ("criacao", "Criacao"),
                        ],
                        default="comentario",
                        max_length=20,
                        verbose_name="tipo",
                    ),
                ),
                ("texto", models.TextField(verbose_name="texto")),
                ("criado_em", models.DateTimeField(auto_now_add=True, verbose_name="quando")),
                (
                    "demanda",
                    models.ForeignKey(
                        on_delete=django.db.models.deletion.CASCADE,
                        related_name="movimentos",
                        to="core.demanda",
                        verbose_name="demanda",
                    ),
                ),
                (
                    "usuario",
                    models.ForeignKey(
                        null=True,
                        on_delete=django.db.models.deletion.SET_NULL,
                        to=settings.AUTH_USER_MODEL,
                        verbose_name="quem fez",
                    ),
                ),
            ],
            options={
                "verbose_name": "movimento",
                "verbose_name_plural": "movimentos",
                "ordering": ["-criado_em"],
            },
        ),
        migrations.AddIndex(
            model_name="movimento",
            index=models.Index(fields=["demanda", "-criado_em"], name="core_movim_demanda_data_idx"),
        ),
    ]
