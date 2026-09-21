"""
Quem pode o que. Um lugar so.

Tres niveis, e a linha que separa os dois primeiros importa:

  Administracao  faz o trabalho E gerencia quem entra: cria conta, troca
                 senha, desliga acesso.
  Marketing      faz o trabalho do dia — cria e edita demanda, agenda,
                 projeto, metrica. Nao mexe em conta de ninguem.
  Diretoria      so le. Acompanha numeros e agenda sem risco de apagar algo.

Separar "mexer no trabalho" de "mexer em quem tem acesso" e o ponto: quem
edita uma demanda nao precisa poder dar login para alguem de fora.

Superusuario passa por tudo — e a conta de socorro, e ela existe justamente
para quando a configuracao de grupo der errado.

Ver CLAUDE.md, secao "Acesso e cadastro".
"""

from functools import wraps

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied

GRUPO_ADMIN = "Administracao"
GRUPO_MARKETING = "Marketing"
GRUPO_DIRETORIA = "Diretoria"

# Ordem do mais poderoso para o menos. A tela usa isto para listar.
NIVEIS = [
    (GRUPO_ADMIN, "Administrador", "faz tudo e gerencia as contas"),
    (GRUPO_MARKETING, "Editor", "cria e edita o trabalho do dia"),
    (GRUPO_DIRETORIA, "Leitura", "acompanha sem alterar"),
]


def _nos_grupos(user, *nomes):
    return user.groups.filter(name__in=nomes).exists()


def pode_editar(user):
    """True se pode criar, editar ou excluir o trabalho do dia."""
    if not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    return _nos_grupos(user, GRUPO_ADMIN, GRUPO_MARKETING)


def pode_administrar(user):
    """True se pode mexer em pessoas, contas e niveis de acesso."""
    if not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    return _nos_grupos(user, GRUPO_ADMIN)


def nivel_de(user):
    """
    O rotulo do nivel da pessoa, para mostrar na tela.

    Superusuario aparece como "Superusuario" mesmo sem grupo: esconder isso
    faria a lista mentir sobre quem pode o que.
    """
    if not user.is_authenticated:
        return "sem acesso"
    if user.is_superuser:
        return "Superusuario"
    for grupo, rotulo, _ in NIVEIS:
        if _nos_grupos(user, grupo):
            return rotulo
    return "sem nivel"


def _barra(teste, recado):
    """Monta um decorador que exige login e mais uma condicao."""

    def decorador(view):
        @wraps(view)
        @login_required
        def envoltoria(request, *args, **kwargs):
            if not teste(request.user):
                raise PermissionDenied(recado)
            return view(request, *args, **kwargs)

        return envoltoria

    return decorador


# Ja exigem login, entao substituem @login_required — nao empilhar os dois.
#
# O template pode usar `pode_editar` e `pode_administrar` (via context
# processor) para nem mostrar o botao, mas quem garante a regra e sempre a
# view. Esconder botao e conveniencia; barrar e seguranca.
exige_edicao = _barra(pode_editar, "Sua conta so tem acesso de leitura.")
exige_administracao = _barra(
    pode_administrar, "Só quem administra o painel pode mexer em contas e acessos."
)
