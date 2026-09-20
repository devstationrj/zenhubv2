"""
Regra de quem pode editar. Um lugar so.

Grupo Marketing: le e edita tudo. Grupo Diretoria: so le.
Superusuario conta como Marketing. Ver CLAUDE.md, secao "Acesso e cadastro".
"""

from functools import wraps

from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied

GRUPO_MARKETING = "Marketing"
GRUPO_DIRETORIA = "Diretoria"


def pode_editar(user):
    """True se o usuario pode criar, editar ou excluir algo no painel."""
    if not user.is_authenticated:
        return False
    if user.is_superuser:
        return True
    return user.groups.filter(name=GRUPO_MARKETING).exists()


def exige_edicao(view):
    """
    Barra (403) quem so tem leitura. Ja exige login, entao substitui
    @login_required nas views que alteram dado — nao empilhar os dois.

    O template pode usar `pode_editar` (via context processor) pra nem
    mostrar o botao, mas quem garante a regra e sempre a view.
    """

    @wraps(view)
    @login_required
    def envoltoria(request, *args, **kwargs):
        if not pode_editar(request.user):
            raise PermissionDenied("Sua conta so tem acesso de leitura.")
        return view(request, *args, **kwargs)

    return envoltoria
