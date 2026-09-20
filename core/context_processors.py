from .permissoes import pode_editar as _pode_editar


def permissoes(request):
    """Expoe pode_editar aos templates, pra nao renderizar botao que a view vai barrar."""
    return {"pode_editar": _pode_editar(request.user)}
