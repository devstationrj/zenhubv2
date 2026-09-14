"""
Cada registro aqui vira uma tela completa de cadastro em /admin.
E de graca: listagem, busca, filtro, permissao por usuario.
"""

from django.contrib import admin

from .models import (
    Arquivo,
    Demanda,
    Influenciador,
    ItemAgenda,
    Metrica,
    Novelinha,
    PerfilDiretor,
    Projeto,
    Responsavel,
)


@admin.register(Responsavel)
class ResponsavelAdmin(admin.ModelAdmin):
    list_display = ("nome", "area", "ativo")
    list_filter = ("ativo",)
    search_fields = ("nome", "area")


@admin.register(Projeto)
class ProjetoAdmin(admin.ModelAdmin):
    list_display = ("nome", "status", "responsavel", "prazo", "progresso")
    list_filter = ("status", "responsavel")
    search_fields = ("nome", "descricao")
    date_hierarchy = "prazo"


@admin.register(Demanda)
class DemandaAdmin(admin.ModelAdmin):
    list_display = ("titulo", "etapa", "canal", "responsavel", "prazo", "prioridade")
    list_filter = ("etapa", "canal", "prioridade", "responsavel")
    search_fields = ("titulo", "observacoes")
    list_editable = ("etapa",)
    date_hierarchy = "prazo"
    autocomplete_fields = ("responsavel", "projeto")


@admin.register(ItemAgenda)
class ItemAgendaAdmin(admin.ModelAdmin):
    list_display = ("data", "hora", "titulo", "tipo", "canal", "responsavel")
    list_filter = ("tipo", "canal", "responsavel")
    search_fields = ("titulo",)
    date_hierarchy = "data"


@admin.register(Metrica)
class MetricaAdmin(admin.ModelAdmin):
    list_display = ("canal", "periodo", "investimento", "alcance", "leads", "conversas", "origem")
    list_filter = ("canal", "origem")
    date_hierarchy = "periodo"


@admin.register(Influenciador)
class InfluenciadorAdmin(admin.ModelAdmin):
    list_display = ("nome", "rede", "seguidores", "status", "entregas_mes", "proxima_entrega")
    list_filter = ("status", "rede")
    search_fields = ("nome", "handle")


@admin.register(Novelinha)
class NovelinhaAdmin(admin.ModelAdmin):
    list_display = ("episodio", "titulo", "status", "canal", "responsavel", "publicacao")
    list_filter = ("status", "canal")
    search_fields = ("titulo", "sinopse")


@admin.register(PerfilDiretor)
class PerfilDiretorAdmin(admin.ModelAdmin):
    list_display = ("nome", "cargo", "rede", "meta_semanal", "posts_semana", "ultimo_post")
    list_filter = ("rede",)
    search_fields = ("nome", "handle")


@admin.register(Arquivo)
class ArquivoAdmin(admin.ModelAdmin):
    list_display = ("nome", "tipo", "projeto", "url")
    list_filter = ("tipo", "projeto")
    search_fields = ("nome",)
