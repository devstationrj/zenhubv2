"""
Registro dos cadastros simples do painel.

Seis modelos precisam da mesma coisa: uma tela de criar, uma de editar e uma
de confirmar exclusao. Escrever dezoito views quase iguais seria dezoito
lugares para o mesmo erro aparecer. Entao as views sao tres, genericas, e o
que muda de um cadastro para o outro mora aqui.

Para somar um cadastro novo: escreva o ModelForm em core/forms.py e acrescente
uma linha neste dicionario. Nao ha view nem rota nem template a criar.

Demanda e ItemAgenda ficam de fora de proposito: elas tem tela de detalhe e
comportamento proprio (mover de etapa, anexar arte), entao tem views proprias.
"""

from . import forms as f
from .models import (
    Arquivo,
    Influenciador,
    Metrica,
    Novelinha,
    PerfilDiretor,
    Projeto,
    Responsavel,
)

# chave da URL -> o que a view generica precisa saber
#   form      o ModelForm
#   modelo    a classe, para buscar o objeto
#   singular  aparece no titulo da tela ("Novo projeto", "Editar projeto")
#   artigo    "o" ou "a" — portugues tem genero, e "Nova metrica" != "Novo metrica"
#   volta     nome da rota da lista de onde veio, para o Cancelar
#   aba       qual item do menu lateral fica aceso
#   descreve  funcao que resume o objeto na tela de exclusao
CADASTROS = {
    "responsavel": {
        "form": f.ResponsavelForm,
        "modelo": Responsavel,
        "singular": "pessoa da equipe",
        "artigo": "a",
        "volta": "core:equipe",
        "aba": "equipe",
        "descreve": lambda o: o.area or "sem area",
    },
    "projeto": {
        "form": f.ProjetoForm,
        "modelo": Projeto,
        "singular": "projeto",
        "artigo": "o",
        "volta": "core:projetos",
        "aba": "projetos",
        "descreve": lambda o: o.get_status_display(),
    },
    "arquivo": {
        "form": f.ArquivoForm,
        "modelo": Arquivo,
        "singular": "arquivo",
        "artigo": "o",
        "volta": "core:projetos",
        "aba": "projetos",
        "descreve": lambda o: o.get_tipo_display(),
    },
    "metrica": {
        "form": f.MetricaForm,
        "modelo": Metrica,
        "singular": "lancamento",
        "artigo": "o",
        "volta": "core:canais",
        "aba": "canais",
        "descreve": lambda o: f"{o.get_canal_display()} · {o.periodo:%m/%Y}",
    },
    "influenciador": {
        "form": f.InfluenciadorForm,
        "modelo": Influenciador,
        "singular": "influenciador",
        "artigo": "o",
        "volta": "core:influenciadores",
        "aba": "influenciadores",
        "descreve": lambda o: o.get_status_display(),
    },
    "novelinha": {
        "form": f.NovelinhaForm,
        "modelo": Novelinha,
        "singular": "novelinha",
        "artigo": "a",
        "volta": "core:novelinhas",
        "aba": "novelinhas",
        "descreve": lambda o: o.get_status_display(),
    },
    "perfil": {
        "form": f.PerfilDiretorForm,
        "modelo": PerfilDiretor,
        "singular": "perfil de diretor",
        "artigo": "o",
        "volta": "core:perfis",
        "aba": "perfis",
        "descreve": lambda o: o.cargo or "sem cargo",
    },
}
