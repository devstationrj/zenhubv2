from django.urls import path

from . import views

app_name = "core"

urlpatterns = [
    path("", views.visao_geral, name="visao_geral"),

    # ---------------------------------------------------------- agenda
    path("agenda/", views.agenda, name="agenda"),
    path("agenda/nova/", views.criar_item_agenda, name="criar_item_agenda"),
    path("agenda/<int:pk>/editar/", views.editar_item_agenda, name="editar_item_agenda"),
    path("agenda/<int:pk>/excluir/", views.excluir_item_agenda, name="excluir_item_agenda"),

    # -------------------------------------------------------- demandas
    # A rota "nova" vem antes de "<int:pk>" so por clareza: o conversor
    # int ja impediria o conflito, mas ler na ordem ajuda.
    path("demandas/", views.demandas, name="demandas"),
    path("demandas/nova/", views.criar_demanda, name="criar_demanda"),
    path("demandas/<int:pk>/", views.demanda_detalhe, name="demanda_detalhe"),
    path("demandas/<int:pk>/editar/", views.editar_demanda, name="editar_demanda"),
    path("demandas/<int:pk>/excluir/", views.excluir_demanda, name="excluir_demanda"),
    path("demandas/<int:pk>/mover/", views.mover_demanda, name="mover_demanda"),
    path("demandas/<int:pk>/comentar/", views.comentar_demanda, name="comentar_demanda"),

    # ------------------------------------------------- cadastros simples
    # Tres rotas servem os seis cadastros. O <str:tipo> e a chave do
    # dicionario em core/cadastros.py — chave desconhecida da 404.
    path("cadastro/<str:tipo>/novo/", views.criar_cadastro, name="criar_cadastro"),
    path("cadastro/<str:tipo>/<int:pk>/editar/", views.editar_cadastro, name="editar_cadastro"),
    path("cadastro/<str:tipo>/<int:pk>/excluir/", views.excluir_cadastro, name="excluir_cadastro"),

    # ----------------------------------------------------------- resto
    path("projetos/", views.projetos, name="projetos"),
    path("canais/", views.canais, name="canais"),
    path("influenciadores/", views.influenciadores, name="influenciadores"),
    path("novelinhas/", views.novelinhas, name="novelinhas"),
    path("perfis/", views.perfis, name="perfis"),
    path("equipe/", views.equipe, name="equipe"),
    path("conexoes/", views.conexoes, name="conexoes"),

    # ---------------------------------------------------- administracao
    path("administracao/", views.administracao, name="administracao"),
    path("administracao/nova/", views.criar_pessoa, name="criar_pessoa"),
    path("administracao/<int:pk>/editar/", views.editar_pessoa, name="editar_pessoa"),
    path("administracao/<int:pk>/senha/", views.trocar_senha, name="trocar_senha"),
    path("administracao/<int:pk>/acesso/", views.alternar_acesso, name="alternar_acesso"),

    # ------------------------------------------------ atualizacao viva
    # Chamadas de fundo, feitas pelo navegador. Devolvem um pedaco de
    # HTML ou um JSON curto, nunca uma pagina inteira.
    path("vivo/visao/", views.pedaco_visao, name="pedaco_visao"),
    path("vivo/agenda/", views.pedaco_agenda, name="pedaco_agenda"),
    path("vivo/ponto/", views.bater_ponto, name="bater_ponto"),
    path("vivo/ponto/sair/", views.largar_ponto, name="largar_ponto"),
    path("vivo/canais/", views.pedaco_canais, name="pedaco_canais"),
    path("vivo/canais/atualizar/", views.atualizar_canais, name="atualizar_canais"),
]
