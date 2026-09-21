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
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.contrib.auth.password_validation import validate_password
from django.db import transaction

from .models import (
    Arquivo,
    Demanda,
    Influenciador,
    ItemAgenda,
    Metrica,
    Novelinha,
    Movimento,
    PerfilDiretor,
    Projeto,
    Responsavel,
)
from .permissoes import NIVEIS

# O modelo de usuario do projeto. Hoje e o padrao do Django; pedir assim
# evita reescrever tudo se um dia ele for trocado.
User = get_user_model()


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
        fields = ["nome", "area", "usuario", "ativo"]
        widgets = {
            "nome": forms.TextInput(attrs={"placeholder": "Ex.: Thais"}),
            "area": forms.TextInput(attrs={"placeholder": "Ex.: Design, Audiovisual, Diretoria"}),
        }
        help_texts = {
            "ativo": "Desmarque quando a pessoa sair: ela some das listas de escolha, "
                     "mas continua nas demandas antigas.",
        }

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        # Conta ja usada por outra pessoa nao deve aparecer na lista — a
        # ligacao e um-para-um, e o banco recusaria na hora de salvar.
        campo = self.fields["usuario"]
        campo.empty_label = "sem conta de acesso"
        ocupadas = Responsavel.objects.exclude(usuario=None).values_list("usuario_id", flat=True)
        if self.instance.pk and self.instance.usuario_id:
            ocupadas = [u for u in ocupadas if u != self.instance.usuario_id]
        campo.queryset = campo.queryset.exclude(pk__in=list(ocupadas)).order_by("username")


class ComentarioForm(forms.ModelForm):
    """Um recado na demanda. So o texto: o resto a view preenche."""

    class Meta:
        model = Movimento
        fields = ["texto"]
        widgets = {
            "texto": forms.Textarea(attrs={
                "rows": 3,
                "placeholder": "Escreva um recado para quem esta nesta demanda...",
            }),
        }
        labels = {"texto": ""}

    def clean_texto(self):
        texto = (self.cleaned_data.get("texto") or "").strip()
        if not texto:
            raise forms.ValidationError("Escreva alguma coisa antes de enviar.")
        return texto


# ---------------------------------------------------------------------------
# Administracao: pessoa, conta e nivel numa coisa so
#
# Ate aqui, por um colega no painel dava tres passos em dois sistemas: criar
# o usuario no /admin, por no grupo no /admin, e criar a pessoa na Equipe.
# Os formularios abaixo fazem isso numa tela.
# ---------------------------------------------------------------------------


def _opcoes_de_nivel():
    return [(grupo, f"{rotulo} — {explicacao}") for grupo, rotulo, explicacao in NIVEIS]


class PessoaComContaForm(forms.Form):
    """
    Cria ou edita uma pessoa da equipe junto com o acesso dela.

    Nao e ModelForm porque mexe em duas tabelas ao mesmo tempo (Responsavel e
    o usuario do Django) e as duas precisam nascer ou mudar juntas.

    A senha so aparece na criacao. Trocar senha depois e outra tela, de
    proposito: e uma acao com consequencia propria e nao deve acontecer de
    raspao enquanto alguem corrige a area de trabalho de um colega.
    """

    nome = forms.CharField(
        label="nome", max_length=80,
        widget=forms.TextInput(attrs={"placeholder": "Ex.: Thais"}),
    )
    area = forms.CharField(
        label="area", max_length=60, required=False,
        widget=forms.TextInput(attrs={"placeholder": "Ex.: Design, Audiovisual"}),
        help_text="O setor da pessoa. Serve para leitura, nao muda permissao.",
    )
    usuario = forms.CharField(
        label="usuario de acesso", max_length=150, required=False,
        widget=forms.TextInput(attrs={"placeholder": "Ex.: thais"}),
        help_text="Deixe em branco para quem nao entra no painel — um freelancer, por exemplo.",
    )
    email = forms.EmailField(label="e-mail", required=False)
    senha = forms.CharField(
        label="senha inicial", required=False,
        widget=forms.PasswordInput(render_value=False),
        help_text="So na criacao. A pessoa deve trocar no primeiro acesso.",
    )
    nivel = forms.ChoiceField(label="nivel de acesso", required=False)
    ativo = forms.BooleanField(
        label="ativo", required=False, initial=True,
        help_text="Desmarque quando a pessoa sair: ela some das listas, mas "
                  "continua nas demandas antigas.",
    )

    def __init__(self, *args, pessoa=None, **kwargs):
        self.pessoa = pessoa
        super().__init__(*args, **kwargs)
        self.fields["nivel"].choices = [("", "sem acesso ao painel")] + _opcoes_de_nivel()

        if pessoa:
            # Na edicao a senha sai de cena — existe tela propria para isso.
            del self.fields["senha"]
            conta = pessoa.usuario
            self.fields["nome"].initial = pessoa.nome
            self.fields["area"].initial = pessoa.area
            self.fields["ativo"].initial = pessoa.ativo
            if conta:
                self.fields["usuario"].initial = conta.username
                self.fields["email"].initial = conta.email
                grupo = conta.groups.first()
                self.fields["nivel"].initial = grupo.name if grupo else ""

    def clean_usuario(self):
        nome = (self.cleaned_data.get("usuario") or "").strip()
        if not nome:
            return ""
        consulta = User.objects.filter(username__iexact=nome)
        if self.pessoa and self.pessoa.usuario_id:
            consulta = consulta.exclude(pk=self.pessoa.usuario_id)
        if consulta.exists():
            raise forms.ValidationError("Ja existe uma conta com este usuario.")
        return nome

    def clean_senha(self):
        senha = self.cleaned_data.get("senha") or ""
        if senha:
            # As mesmas regras do resto do Django. Melhor recusar aqui, com o
            # motivo na tela, do que deixar passar uma senha fraca em silencio.
            validate_password(senha)
        return senha

    def clean(self):
        dados = super().clean()
        usuario = dados.get("usuario")
        nivel = dados.get("nivel")
        senha = dados.get("senha")

        if nivel and not usuario:
            self.add_error("usuario", "Para dar um nivel de acesso, a pessoa precisa de um usuario.")
        if usuario and not nivel:
            self.add_error("nivel", "Escolha o que esta pessoa pode fazer no painel.")
        # Conta nova sem senha nao consegue entrar e ninguem percebe ate ela tentar.
        if usuario and not self.pessoa and "senha" in self.fields and not senha:
            self.add_error("senha", "Defina uma senha inicial para a pessoa conseguir entrar.")
        return dados

    @transaction.atomic
    def salvar(self):
        """Grava pessoa e conta juntas. Uma falha desfaz as duas."""
        dados = self.cleaned_data
        pessoa = self.pessoa or Responsavel()
        pessoa.nome = dados["nome"]
        pessoa.area = dados.get("area") or ""
        pessoa.ativo = dados.get("ativo", False)

        login = dados.get("usuario")
        if login:
            conta = pessoa.usuario or User()
            conta.username = login
            conta.email = dados.get("email") or ""
            if dados.get("senha"):
                conta.set_password(dados["senha"])
            # is_staff da acesso ao /admin do Django. So o superusuario tem —
            # o painel inteiro acontece nas nossas telas.
            conta.is_staff = False
            conta.save()

            conta.groups.set(Group.objects.filter(name=dados["nivel"]))
            pessoa.usuario = conta
        elif pessoa.usuario:
            # Tirou o usuario do formulario: a pessoa fica, o acesso sai.
            antiga = pessoa.usuario
            pessoa.usuario = None
            antiga.is_active = False
            antiga.save(update_fields=["is_active"])

        pessoa.save()
        return pessoa


class TrocarSenhaForm(forms.Form):
    """Define uma senha nova para outra pessoa. Sem pedir a antiga."""

    senha = forms.CharField(
        label="senha nova", widget=forms.PasswordInput(render_value=False),
        help_text="Combine com a pessoa e peca para ela trocar depois de entrar.",
    )
    repetir = forms.CharField(
        label="repita a senha nova", widget=forms.PasswordInput(render_value=False),
    )

    def clean_senha(self):
        senha = self.cleaned_data["senha"]
        validate_password(senha)
        return senha

    def clean(self):
        dados = super().clean()
        if dados.get("senha") and dados.get("repetir") and dados["senha"] != dados["repetir"]:
            self.add_error("repetir", "As duas nao conferem.")
        return dados
