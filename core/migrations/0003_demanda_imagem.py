"""
Adiciona o campo de arte na demanda.

Escrita a mao porque e uma adicao simples: coluna nova, opcional, sem
mexer em nada existente. Nenhum dado corre risco aqui.
"""

from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0002_grupos_acesso"),
    ]

    operations = [
        migrations.AddField(
            model_name="demanda",
            name="imagem",
            field=models.ImageField(
                blank=True,
                help_text="A peca pronta ou a referencia. Aparece na tela da demanda.",
                upload_to="demandas/%Y/%m",
                verbose_name="arte",
            ),
        ),
    ]
