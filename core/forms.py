"""
Formularios do painel.

Sao os mesmos campos do /admin, mas dentro da nossa tela — o time cadastra
sem precisar entrar na administracao. Ver CLAUDE.md, "Acesso e cadastro".

Convencao daqui: nada de `fields = "__all__"`. A lista e escrita a mao para
que um campo novo no modelo nao apareca sozinho no formulario do time —
campo de integracao (trello_card_id, mlabs_post_id) e coisa de sistema,
nao de quem cadastra.
"""

from django import forms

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


class CampoData(forms.DateInput):
    """Calendario nativo do navegador. Sem isso o campo vira texto solto."""

    input_type = "date"


class CampoHora(forms.TimeInput):
    input_type = "time"


class DemandaForm(forms.ModelForm):
    class Meta:
        model = Demanda
        fields = [
            "titulo", "canal", "etapa", "prioridade", "prazo",
            "responsavel", "projeto", "imagem", "observacoes",
        ]
        widgets = {
            "prazo": CampoData(),
            "observacoes": forms.Textarea(attrs={
                "rows": 6,
                "placeholder": "O briefing da peca: o que precisa sair, para quem, com que tom.",
            }),
            "titulo": forms.TextInput(attrs={
                "placeholder": "Ex.: Carrossel sobre seguro residencial",
            }),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Quem nao trabalha mais na equipe nao deve aparecer na lista, mas
        # continua nas demandas antigas — por isso filtramos so a escolha.
        campo = self.fields["responsavel"]
        campo.queryset = campo.queryset.filter(ativo=True)
        campo.empty_label = "sem responsavel"
        self.fields["projeto"].empty_label = "nenhum projeto"
        self.fields["canal"].required = False


class ItemAgendaForm(forms.ModelForm):
    class Meta:
        model = ItemAgenda
        fields = ["titulo", "data", "hora", "tipo", "canal", "responsavel", "observacoes"]
        widgets = {
            "data": CampoData(),
            "hora": CampoHora(),
            "observacoes": forms.Textarea(attrs={"rows": 4}),
            "titulo": forms.TextInput(attrs={"placeholder": "Ex.: Gravacao do episodio 12"}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        campo = self.fields["responsavel"]
        campo.queryset = campo.queryset.filter(ativo=True)
        campo.empty_label = "sem responsavel"
        self.fields["canal"].required = False


# ---------------------------------------------------------------------------
# Os outros cadastros.
#
# Mesmo padrao dos dois de cima. Nenhum deles precisa de tela propria: os tres
# formularios (criar, editar, excluir) sao servidos pelas views genericas, que
# acham o ModelForm certo pelo registro em core/cadastros.py.
# ---------------------------------------------------------------------------


class ProjetoForm(forms.ModelForm):
    class Meta:
        model = Projeto
        fields = ["nome", "status", "responsavel", "prazo", "progresso", "pasta", "descricao"]
        widgets = {
            "prazo": CampoData(),
            "descricao": forms.Textarea(attrs={"rows": 5}),
            "progresso": forms.NumberInput(attrs={"min": 0, "max": 100, "step": 5}),
            "pasta": forms.URLInput(attrs={"placeholder": "https://drive.google.com/..."}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        campo = self.fields["responsavel"]
        campo.queryset = campo.queryset.filter(ativo=True)
        campo.empty_label = "sem responsavel"

    def clean_progresso(self):
        valor = self.cleaned_data["progresso"]
        if valor > 100:
            raise forms.ValidationError("O progresso vai de 0 a 100.")
        return valor


class MetricaForm(forms.ModelForm):
    """
    `origem` fica de fora de proposito: ela diz quem lancou o numero, e um
    lancamento feito aqui e sempre manual (o default do modelo). A rotina de
    coleta preenche esse campo sozinha quando busca na API.
    """

    class Meta:
        model = Metrica
        fields = ["canal", "periodo", "investimento", "alcance", "leads", "conversas", "observacoes"]
        widgets = {
            "periodo": CampoData(),
            "observacoes": forms.Textarea(attrs={"rows": 4}),
        }

    def clean_periodo(self):
        # O banco tem constraint de um lancamento por canal e periodo. Sem isto,
        # lancar 05/03 e 20/03 criaria dois marcos do mesmo mes de marco.
        data = self.cleaned_data["periodo"]
        return data.replace(day=1)


class InfluenciadorForm(forms.ModelForm):
    class Meta:
        model = Influenciador
        fields = [
            "nome", "rede", "handle", "seguidores", "status",
            "contrato_ate", "entregas_mes", "proxima_entrega", "observacoes",
        ]
        widgets = {
            "contrato_ate": CampoData(),
            "proxima_entrega": CampoData(),
            "observacoes": forms.Textarea(attrs={"rows": 4}),
            "handle": forms.TextInput(attrs={"placeholder": "@perfil"}),
        }


class NovelinhaForm(forms.ModelForm):
    class Meta:
        model = Novelinha
        fields = ["titulo", "episodio", "status", "canal", "responsavel", "publicacao", "sinopse"]
        widgets = {
            "publicacao": CampoData(),
            "sinopse": forms.Textarea(attrs={"rows": 6}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        campo = self.fields["responsavel"]
        campo.queryset = campo.queryset.filter(ativo=True)
        campo.empty_label = "sem responsavel"


class PerfilDiretorForm(forms.ModelForm):
    class Meta:
        model = PerfilDiretor
        fields = [
            "nome", "cargo", "rede", "handle",
            "meta_semanal", "posts_semana", "ultimo_post", "observacoes",
        ]
        widgets = {
            "ultimo_post": CampoData(),
            "observacoes": forms.Textarea(attrs={"rows": 5}),
            "handle": forms.TextInput(attrs={"placeholder": "@perfil"}),
        }


class ArquivoForm(forms.ModelForm):
    class Meta:
        model = Arquivo
        fields = ["nome", "tipo", "projeto", "url", "observacoes"]
        widgets = {
            "url": forms.URLInput(attrs={"placeholder": "https://drive.google.com/..."}),
            "observacoes": forms.Textarea(attrs={"rows": 4}),
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["projeto"].empty_label = "nenhum projeto"


class ResponsavelForm(forms.ModelForm):
    """
    Quem toca as demandas.

    Responsavel e sempre uma PESSOA, nunca um setor: o setor dela vai no campo
    `area`. "Marketing" como responsavel nao diz a ninguem quem vai fazer.

    Nao confundir com usuario do sistema: usuario e quem entra no painel
    (criado no /admin, com senha); responsavel e quem aparece como dono de uma
    demanda. As duas listas podem ter os mesmos nomes sem serem a mesma coisa —
    um freelancer pode ser responsavel sem nunca entrar no painel.
    """

    class Meta:
        model = Responsavel
        fields = ["nome", "area", "ativo"]
        widgets = {
            "nome": forms.TextInput(attrs={"placeholder": "Ex.: Thais"}),
            "area": forms.TextInput(attrs={"placeholder": "Ex.: Design, Audiovisual, Diretoria"}),
        }
        help_texts = {
            "ativo": "Desmarque quando a pessoa sair: ela some das listas de escolha, "
                     "mas continua nas demandas antigas.",
        }
