"""
Cria o grupo Administracao e promove quem ja administrava.

O painel passa de dois niveis para tres. A linha nova separa "mexer no
trabalho" de "mexer em quem tem acesso": ate aqui, qualquer pessoa do
Marketing podia criar login para alguem de fora.

Quem ja esta no Marketing continua no Marketing — vira Editor, que e o que
essas pessoas de fato fazem. Ninguem e promovido automaticamente, porque
dar poder sem alguem pedir e exatamente o que esta migration corrige. O
superusuario passa por tudo de qualquer forma, entao o Guilherme continua
podendo administrar e escolhe a dedo quem mais sobe.
"""

from django.db import migrations

GRUPO = "Administracao"


def criar(apps, schema_editor):
    Group = apps.get_model("auth", "Group")
    Group.objects.get_or_create(name=GRUPO)


def remover(apps, schema_editor):
    Group = apps.get_model("auth", "Group")
    Group.objects.filter(name=GRUPO).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0005_movimentos_e_conta"),
        ("auth", "0012_alter_user_first_name_max_length"),
    ]

    operations = [
        migrations.RunPython(criar, remover),
    ]
