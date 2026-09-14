from django.urls import path

from . import views

app_name = "core"

urlpatterns = [
    path("", views.visao_geral, name="visao_geral"),
    path("agenda/", views.agenda, name="agenda"),
    path("demandas/", views.demandas, name="demandas"),
    path("demandas/<int:pk>/mover/", views.mover_demanda, name="mover_demanda"),
    path("projetos/", views.projetos, name="projetos"),
    path("canais/", views.canais, name="canais"),
    path("influenciadores/", views.influenciadores, name="influenciadores"),
    path("novelinhas/", views.novelinhas, name="novelinhas"),
    path("perfis/", views.perfis, name="perfis"),
]
