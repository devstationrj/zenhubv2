from django.db import migrations

GRUPO_MARKETING = "Marketing"
GRUPO_DIRETORIA = "Diretoria"


def criar_grupos(apps, schema_editor):
    Group = apps.get_model("auth", "Group")
    Group.objects.get_or_create(name=GRUPO_MARKETING)
    Group.objects.get_or_create(name=GRUPO_DIRETORIA)


def remover_grupos(apps, schema_editor):
    Group = apps.get_model("auth", "Group")
    Group.objects.filter(name__in=[GRUPO_MARKETING, GRUPO_DIRETORIA]).delete()


class Migration(migrations.Migration):

    dependencies = [
        ("core", "0001_initial"),
        ("auth", "0001_initial"),
    ]

    operations = [
        migrations.RunPython(criar_grupos, remover_grupos),
    ]
