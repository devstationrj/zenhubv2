"""
Context processor das permissoes.

Deixa `pode_editar` e `pode_administrar` disponiveis em todo template, sem
cada view ter que mandar. E so conveniencia de template: quem garante a regra
e sempre a view, pelos decoradores de core/permissoes.py. Esconder um botao
nao protege nada sozinho.
"""

from .permissoes import pode_administrar as _pode_administrar
from .permissoes import pode_editar as _pode_editar


def permissoes(request):
    return {
        "pode_editar": _pode_editar(request.user),
        "pode_administrar": _pode_administrar(request.user),
    }
