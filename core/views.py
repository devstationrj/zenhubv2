"""
Telas da central. Toda view exige login — a central nao tem area publica.
"""

import datetime as dt

from django.contrib.auth import get_user_model
from django.contrib.auth.decorators import login_required
from django.core.exceptions import PermissionDenied
from django.db.models import Count, Q
from django.http import Http404, JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.http import url_has_allowed_host_and_scheme
from django.views.decorators.http import require_POST

from .cadastros import CADASTROS
from .forms import (
    ComentarioForm,
    DemandaForm,
    ItemAgendaForm,
    PessoaComContaForm,
    TrocarSenhaForm,
)
from .models import (
    Arquivo,
    Demanda,
    EdicaoAberta,
    Influenciador,
    ItemAgenda,
    Metrica,
    Movimento,
    Novelinha,
    PerfilDiretor,
    Projeto,
    Responsavel,
)
from .permissoes import NIVEIS, exige_administracao, exige_edicao, nivel_de
from integracoes.coleta import coletar
from integracoes.registro import INTEGRACOES, estado

User = get_user_model()


def destino_seguro(request, padrao):
    """
    Para onde voltar depois de salvar.

    Le o ?next= (ou o campo escondido do formulario) e so aceita se o
    endereco for deste mesmo site. Sem essa checagem, um link de fora
    poderia usar nossas telas como trampolim de redirecionamento.
    """
    alvo = request.POST.get("next") or request.GET.get("next") or ""
    if alvo and url_has_allowed_host_and_scheme(alvo, {request.get_host()}, request.is_secure()):
        return alvo
    return padrao


def inicio_da_semana(dia=None):
    """Domingo da semana do dia informado."""
    dia = dia or timezone.localdate()
    return dia - dt.timedelta(days=(dia.weekday() + 1) % 7)


def funil_por_etapa():
    """Contagem por etapa, com rotulo legivel e largura ja calculada em %."""
    contagem = dict(
        Demanda.objects.values_list("etapa").annotate(n=Count("id")).values_list("etapa", "n")
    )
    maximo = max(contagem.values(), default=0) or 1
    return [
        {
            "etapa": etapa.label,
            "n": contagem.get(etapa.value, 0),
            "largura": round(contagem.get(etapa.value, 0) / maximo * 100),
        }
        for etapa in Demanda.Etapa
    ]


def _numeros_da_visao():
    """
    Os cinco numeros do topo.

    Em funcao propria porque a tela recarrega so este pedaco de tempos em
    tempos — o resto da pagina fica parado.
    """
    hoje = timezone.localdate()
    abertas = Demanda.objects.exclude(etapa=Demanda.Etapa.PUBLICADO)
    return {
        "total_abertas": abertas.count(),
        "em_aprovacao": abertas.filter(etapa=Demanda.Etapa.APROVACAO).count(),
        "atrasadas": abertas.filter(prazo__lt=hoje).count(),
        "projetos_ativos": Projeto.objects.filter(status=Projeto.Status.ANDAMENTO).count(),
        "publicacoes_semana": ItemAgenda.objects.filter(
            tipo=ItemAgenda.Tipo.PUBLICACAO, data__gte=inicio_da_semana()
        ).count(),
    }


@login_required
def visao_geral(request):
    hoje = timezone.localdate()
    abertas = Demanda.objects.exclude(etapa=Demanda.Etapa.PUBLICADO)

    contexto = {
        "aba": "visao",
        "titulo": "Visao geral",
        "subtitulo": "o que esta aberto, o que vence e o que vai ao ar",
        **_numeros_da_visao(),
        "atencao": abertas.filter(prazo__lte=hoje + dt.timedelta(days=3)).select_related(
            "responsavel"
        )[:7],
        "funil": funil_por_etapa(),
        "hoje_agenda": ItemAgenda.objects.filter(data=hoje).select_related("responsavel"),
        "projetos": Projeto.objects.filter(status=Projeto.Status.ANDAMENTO)[:5],
    }
    return render(request, "core/visao_geral.html", contexto)


def _semana_da_agenda(request):
    """Os sete dias e o que ha em cada um. Serve a tela e o recarregamento."""
    try:
        deslocamento = int(request.GET.get("semana", 0))
    except ValueError:
        deslocamento = 0

    inicio = inicio_da_semana() + dt.timedelta(weeks=deslocamento)
    fim = inicio + dt.timedelta(days=6)
    itens = ItemAgenda.objects.filter(data__range=(inicio, fim)).select_related("responsavel")

    dias = []
    for i in range(7):
        data = inicio + dt.timedelta(days=i)
        dias.append({
            "data": data,
            "hoje": data == timezone.localdate(),
            "itens": [x for x in itens if x.data == data],
        })

    return {
        "dias": dias,
        "inicio": inicio,
        "fim": fim,
        "semana_anterior": deslocamento - 1,
        "semana_proxima": deslocamento + 1,
        "deslocamento": deslocamento,
    }


@login_required
def agenda(request):
    semana = _semana_da_agenda(request)
    return render(request, "core/agenda.html", {
        "aba": "agenda",
        "titulo": "Agenda semanal",
        "subtitulo": f"semana de {semana['inicio']:%d/%m} a {semana['fim']:%d/%m}",
        **semana,
    })


def _meu_responsavel(usuario):
    """
    Qual Responsavel e esta pessoa, se alguem fez a ligacao.

    Devolve None quando a conta nao esta ligada a ninguem — e nesse caso o
    atalho "minhas" nao aparece, em vez de aparecer e nao filtrar nada.
    """
    if not usuario.is_authenticated:
        return None
    return Responsavel.objects.filter(usuario=usuario).first()


@login_required
def demandas(request):
    consulta = Demanda.objects.select_related("responsavel", "projeto")

    canal = request.GET.get("canal") or ""
    busca = request.GET.get("q") or ""
    quem = request.GET.get("quem") or ""
    eu = _meu_responsavel(request.user)

    if canal:
        consulta = consulta.filter(canal=canal)
    if busca:
        consulta = consulta.filter(Q(titulo__icontains=busca) | Q(observacoes__icontains=busca))

    # "minhas" e um atalho para o filtro por pessoa, nao um caminho separado:
    # um codigo so, e a tela decide como oferecer.
    if quem == "minhas" and eu:
        consulta = consulta.filter(responsavel=eu)
    elif quem == "ninguem":
        consulta = consulta.filter(responsavel__isnull=True)
    elif quem.isdigit():
        consulta = consulta.filter(responsavel_id=int(quem))

    colunas = [
        {"chave": etapa.value, "nome": etapa.label,
         "itens": [d for d in consulta if d.etapa == etapa.value]}
        for etapa in Demanda.Etapa
    ]

    return render(request, "core/demandas.html", {
        "aba": "demandas",
        "titulo": "Demandas",
        "subtitulo": "quadro de etapas do time de marketing",
        "colunas": colunas,
        "canais": Demanda._meta.get_field("canal").choices,
        "canal_atual": canal,
        "busca": busca,
        "quem": quem,
        "eu": eu,
        "pessoas": Responsavel.objects.filter(ativo=True),
        "algum_filtro": bool(canal or busca or quem),
    })


@exige_edicao
@require_POST
def mover_demanda(request, pk):
    """Avanca ou volta uma demanda de etapa. Chamado pelos botoes do cartao."""
    demanda = get_object_or_404(Demanda, pk=pk)
    etapa_antiga = demanda.etapa
    etapas = [e.value for e in Demanda.Etapa]
    atual = etapas.index(demanda.etapa)
    destino = request.POST.get("para")

    if destino in etapas:
        demanda.etapa = destino
    elif request.POST.get("direcao") == "frente" and atual < len(etapas) - 1:
        demanda.etapa = etapas[atual + 1]
    elif request.POST.get("direcao") == "tras" and atual > 0:
        demanda.etapa = etapas[atual - 1]

    if demanda.etapa != etapa_antiga:
        demanda.save(update_fields=["etapa", "atualizado_em"])
        Movimento.objects.create(
            demanda=demanda, usuario=request.user, tipo=Movimento.Tipo.ETAPA,
            texto=f"{dict(Demanda.Etapa.choices)[etapa_antiga]} para {demanda.get_etapa_display()}",
        )

    # So volta para a pagina anterior se ela for deste mesmo site — evita
    # que um link de fora use esta view como trampolim de redirecionamento.
    origem = request.META.get("HTTP_REFERER", "")
    if origem and url_has_allowed_host_and_scheme(origem, {request.get_host()}, request.is_secure()):
        return redirect(origem)
    return redirect("core:demandas")


@login_required
def projetos(request):
    return render(request, "core/projetos.html", {
        "aba": "projetos",
        "titulo": "Projetos e arquivos",
        "subtitulo": "projetos em andamento e onde ficam os arquivos",
        "projetos": Projeto.objects.select_related("responsavel"),
        "arquivos": Arquivo.objects.select_related("projeto"),
    })


def _cartoes_de_canal():
    """
    Um cartao por canal, com o mes mais recente e a variacao contra o anterior.

    Separado da view porque a tela recarrega so este pedaco de tempos em
    tempos, e porque a busca sob demanda precisa devolver exatamente o mesmo
    HTML — se fossem duas montagens diferentes, uma sairia do lugar.
    """
    agora = timezone.now()
    resumo = {}
    for m in Metrica.objects.all():
        resumo.setdefault(m.canal, []).append(m)

    cartoes = []
    for serie in resumo.values():
        serie.sort(key=lambda x: x.periodo)
        atual, anterior = serie[-1], (serie[-2] if len(serie) > 1 else None)
        variacao = None
        if anterior and anterior.leads:
            variacao = round((atual.leads - anterior.leads) / anterior.leads * 100)
        cartoes.append({
            "canal": atual.get_canal_display(),
            "atual": atual,
            "variacao": variacao,
            # Quem ve o numero precisa saber de quando ele e. Sem isso, um
            # valor velho por falha de API passa por atual.
            "automatica": atual.origem != "manual",
            "minutos": int((agora - atual.atualizado_em).total_seconds() // 60),
        })
    return cartoes


@login_required
def canais(request):
    metricas = Metrica.objects.all()
    canal_grafico = request.GET.get("canal") or ""

    cartoes = _cartoes_de_canal()

    serie_grafico = [m for m in metricas if not canal_grafico or m.canal == canal_grafico]
    serie_grafico.sort(key=lambda x: x.periodo)
    maximo = max((m.leads for m in serie_grafico), default=1) or 1

    return render(request, "core/canais.html", {
        "aba": "canais",
        "titulo": "Canais e metricas",
        "subtitulo": "desempenho por canal e periodo",
        "cartoes": cartoes,
        "metricas": metricas,
        "serie": [{"m": m, "altura": round(m.leads / maximo * 100)} for m in serie_grafico],
        "canais": Metrica._meta.get_field("canal").choices,
        "canal_atual": canal_grafico,
        "tem_automatica": any(estado(i)[0] == "configurada" for i in INTEGRACOES),
    })


@login_required
def influenciadores(request):
    return render(request, "core/lista_simples.html", {
        "aba": "influenciadores",
        "titulo": "Influenciadores",
        "subtitulo": "contrato, entregas combinadas e status de cada parceiro",
        "objetos": Influenciador.objects.all(),
        "modelo": "influenciador",
        "rotulo_novo": "Influenciador",
    })


@login_required
def novelinhas(request):
    return render(request, "core/lista_simples.html", {
        "aba": "novelinhas",
        "titulo": "Novelinhas",
        "subtitulo": "episodios em roteiro, gravacao, edicao e no ar",
        "objetos": Novelinha.objects.select_related("responsavel"),
        "modelo": "novelinha",
        "rotulo_novo": "Novelinha",
    })


@login_required
def perfis(request):
    return render(request, "core/lista_simples.html", {
        "aba": "perfis",
        "titulo": "Perfis dos diretores",
        "subtitulo": "meta de publicacoes por semana e o que ja saiu",
        "objetos": PerfilDiretor.objects.all(),
        "modelo": "perfil",
        "rotulo_novo": "Perfil",
    })


# ===========================================================================
# Cadastro dentro do painel
#
# O time nao entra no /admin: cria, edita e exclui por aqui. Toda view que
# altera dado usa @exige_edicao — que ja exige login. Esconder o botao no
# template e conveniencia; quem garante a regra e a view.
# ===========================================================================


def _salvar(request, form, destino_padrao):
    """Valida e grava. Devolve o redirect quando deu certo, None quando nao."""
    if request.method == "POST" and form.is_valid():
        form.save()
        return redirect(destino_seguro(request, destino_padrao))
    return None


# ---------------------------------------------------------------------------
# Trabalho ao mesmo tempo
#
# Duas pessoas no mesmo registro e situacao normal num time. O que nao pode e
# a segunda gravar por cima da primeira sem ninguem perceber. Sao duas defesas,
# e elas resolvem coisas diferentes:
#
#   a trava   recusa o salvamento quando o registro mudou depois que o
#             formulario foi aberto. E ela que protege o trabalho.
#   o aviso   mostra "fulano esta editando" ao abrir. E ela que evita o
#             encontro, mas nao garante nada sozinha.
# ---------------------------------------------------------------------------


def _versao(objeto):
    """A hora da ultima alteracao, em texto, para viajar no formulario."""
    return objeto.atualizado_em.isoformat()


def _conflitou(request, objeto):
    """
    True quando o registro mudou entre abrir o formulario e salvar.

    Formulario sem o campo `versao` (uma tela antiga, um robo) passa direto:
    a trava vale para quem a carrega, e recusar o resto quebraria mais do que
    protege.
    """
    enviado = request.POST.get("versao") or ""
    return bool(enviado) and enviado != _versao(objeto)


# Campos cuja mudanca vale anotar. Os de fora (observacoes, imagem) mudam
# demais e encheriam a linha do tempo de ruido sem dizer nada util.
VIGIADOS = ["titulo", "canal", "etapa", "prioridade", "prazo", "responsavel", "projeto"]


def _retrato(demanda):
    """
    Como a demanda esta agora, em texto.

    Tem que ser chamado ANTES de o formulario ser validado: o ModelForm
    escreve os valores novos na propria instancia durante o is_valid(), e
    depois disso o "antes" ja virou o "depois".
    """
    return {c: str(getattr(demanda, c) or "—") for c in VIGIADOS}


def _anotar_alteracoes(demanda, antes, usuario):
    """Compara o retrato antigo com o atual e anota o que mudou."""
    rotulos = {c: demanda._meta.get_field(c).verbose_name for c in VIGIADOS}
    mudancas = [
        f"{rotulos[c]}: {antes[c]} para {str(getattr(demanda, c) or '—')}"
        for c in VIGIADOS
        if antes[c] != str(getattr(demanda, c) or "—")
    ]
    if mudancas:
        Movimento.objects.create(
            demanda=demanda, usuario=usuario,
            tipo=Movimento.Tipo.ALTERACAO, texto="; ".join(mudancas),
        )


def _salvar_com_trava(request, form, objeto, destino_padrao):
    """
    Como `_salvar`, mas confere a versao antes de gravar.

    Devolve (redirect_ou_None, conflitou). Quando conflitou, quem chama
    re-desenha o formulario com o que a pessoa digitou — nada se perde,
    ela so precisa decidir o que fazer com a mudanca do outro.
    """
    if request.method == "POST" and _conflitou(request, objeto):
        return None, True
    return _salvar(request, form, destino_padrao), False


# ------------------------------------------------------------------ demanda


@login_required
def demanda_detalhe(request, pk):
    """A tela que abre ao clicar no cartao: a arte, o briefing e a ficha."""
    demanda = get_object_or_404(
        Demanda.objects.select_related("responsavel", "projeto"), pk=pk
    )
    return render(request, "core/demanda_detalhe.html", {
        "aba": "demandas",
        "titulo": demanda.titulo,
        "subtitulo": f"demanda · {demanda.projeto or 'sem projeto'}",
        "demanda": demanda,
        "etapas": [(e.value, e.label) for e in Demanda.Etapa],
        "movimentos": demanda.movimentos.select_related("usuario")[:50],
        "form_comentario": ComentarioForm(),
    })


@exige_edicao
def criar_demanda(request):
    form = DemandaForm(request.POST or None, request.FILES or None)
    pronto = _salvar(request, form, reverse("core:demandas"))
    if pronto:
        Movimento.objects.create(
            demanda=form.instance, usuario=request.user,
            tipo=Movimento.Tipo.CRIACAO, texto="Demanda criada.",
        )
        return pronto
    return render(request, "core/formulario.html", {
        "aba": "demandas",
        "titulo": "Nova demanda",
        "subtitulo": "um cartao novo no quadro",
        "form": form,
        "voltar_para": reverse("core:demandas"),
    })


@exige_edicao
def editar_demanda(request, pk):
    demanda = get_object_or_404(Demanda, pk=pk)
    antes = _retrato(demanda)  # antes do form tocar na instancia
    form = DemandaForm(request.POST or None, request.FILES or None, instance=demanda)
    pronto, conflitou = _salvar_com_trava(
        request, form, demanda, reverse("core:demanda_detalhe", args=[demanda.pk])
    )
    if pronto:
        _anotar_alteracoes(demanda, antes, request.user)
        return pronto
    return render(request, "core/formulario.html", {
        "aba": "demandas",
        "titulo": "Editar demanda",
        "subtitulo": demanda.titulo,
        "form": form,
        "objeto": demanda,
        "versao": _versao(demanda),
        "conflitou": conflitou,
        "presenca_tipo": "demanda",
        "presenca_id": demanda.pk,
        "url_excluir": "core:excluir_demanda",
        "voltar_para": reverse("core:demanda_detalhe", args=[demanda.pk]),
    })


@exige_edicao
def excluir_demanda(request, pk):
    demanda = get_object_or_404(Demanda, pk=pk)
    if request.method == "POST":
        demanda.delete()
        return redirect("core:demandas")
    return render(request, "core/confirmar_exclusao.html", {
        "aba": "demandas",
        "titulo": "Excluir demanda",
        "subtitulo": "confirme antes — nao da para desfazer",
        "objeto": demanda,
        "descricao": demanda.get_etapa_display(),
        "voltar_para": reverse("core:demanda_detalhe", args=[demanda.pk]),
    })


# ------------------------------------------------------------- item da agenda


@exige_edicao
def criar_item_agenda(request):
    # A agenda manda ?data=AAAA-MM-DD no link "+ adicionar" de cada dia.
    inicial = {}
    if request.GET.get("data"):
        inicial["data"] = request.GET["data"]

    form = ItemAgendaForm(request.POST or None, initial=inicial)
    pronto = _salvar(request, form, reverse("core:agenda"))
    if pronto:
        return pronto
    return render(request, "core/formulario.html", {
        "aba": "agenda",
        "titulo": "Novo item na agenda",
        "subtitulo": "gravacao, live, publicacao, reuniao ou entrega",
        "form": form,
        "voltar_para": reverse("core:agenda"),
    })


@exige_edicao
def editar_item_agenda(request, pk):
    item = get_object_or_404(ItemAgenda, pk=pk)
    form = ItemAgendaForm(request.POST or None, instance=item)
    pronto, conflitou = _salvar_com_trava(request, form, item, reverse("core:agenda"))
    if pronto:
        return pronto
    return render(request, "core/formulario.html", {
        "aba": "agenda",
        "titulo": "Editar item da agenda",
        "subtitulo": item.titulo,
        "form": form,
        "objeto": item,
        "versao": _versao(item),
        "conflitou": conflitou,
        "presenca_tipo": "agenda",
        "presenca_id": item.pk,
        "url_excluir": "core:excluir_item_agenda",
        "voltar_para": reverse("core:agenda"),
    })


@exige_edicao
def excluir_item_agenda(request, pk):
    item = get_object_or_404(ItemAgenda, pk=pk)
    if request.method == "POST":
        item.delete()
        return redirect("core:agenda")
    return render(request, "core/confirmar_exclusao.html", {
        "aba": "agenda",
        "titulo": "Excluir item da agenda",
        "subtitulo": "confirme antes — nao da para desfazer",
        "objeto": item,
        "descricao": f"{item.data:%d/%m/%Y} · {item.get_tipo_display()}",
        "voltar_para": reverse("core:agenda"),
    })


# ===========================================================================
# Cadastros simples — Projeto, Arquivo, Metrica, Influenciador, Novelinha e
# PerfilDiretor.
#
# Uma view de cada tipo serve os seis. O que muda entre eles esta em
# core/cadastros.py; aqui so tem o que e igual para todos. Cadastro novo nao
# precisa de view nova.
# ===========================================================================


def _cadastro(tipo):
    """Acha a ficha do cadastro pela chave da URL. Chave errada = 404."""
    try:
        return CADASTROS[tipo]
    except KeyError:
        raise Http404(f"Nao existe cadastro chamado '{tipo}'.")


@exige_edicao
def criar_cadastro(request, tipo):
    ficha = _cadastro(tipo)
    form = ficha["form"](request.POST or None)
    destino = reverse(ficha["volta"])

    pronto = _salvar(request, form, destino)
    if pronto:
        return pronto

    artigo = "Nova" if ficha["artigo"] == "a" else "Novo"
    return render(request, "core/formulario.html", {
        "aba": ficha["aba"],
        "titulo": f"{artigo} {ficha['singular']}",
        "subtitulo": "preencha e salve — volta para a lista depois",
        "form": form,
        "voltar_para": destino,
    })


@exige_edicao
def editar_cadastro(request, tipo, pk):
    ficha = _cadastro(tipo)
    objeto = get_object_or_404(ficha["modelo"], pk=pk)
    form = ficha["form"](request.POST or None, instance=objeto)
    destino = reverse(ficha["volta"])

    pronto, conflitou = _salvar_com_trava(request, form, objeto, destino)
    if pronto:
        return pronto

    return render(request, "core/formulario.html", {
        "aba": ficha["aba"],
        "titulo": f"Editar {ficha['singular']}",
        "subtitulo": str(objeto),
        "form": form,
        "objeto": objeto,
        "versao": _versao(objeto),
        "conflitou": conflitou,
        "presenca_tipo": tipo,
        "presenca_id": objeto.pk,
        # A rota de excluir recebe o tipo junto com o pk, entao o template
        # generico nao da conta: mandamos o endereco ja montado.
        "url_excluir_pronta": reverse("core:excluir_cadastro", args=[tipo, objeto.pk]),
        "voltar_para": destino,
    })


@exige_edicao
def excluir_cadastro(request, tipo, pk):
    ficha = _cadastro(tipo)
    objeto = get_object_or_404(ficha["modelo"], pk=pk)

    if request.method == "POST":
        objeto.delete()
        return redirect(ficha["volta"])

    return render(request, "core/confirmar_exclusao.html", {
        "aba": ficha["aba"],
        "titulo": f"Excluir {ficha['singular']}",
        "subtitulo": "confirme antes — nao da para desfazer",
        "objeto": objeto,
        "descricao": ficha["descreve"](objeto),
        "voltar_para": reverse("core:editar_cadastro", args=[tipo, objeto.pk]),
    })


@login_required
def conexoes(request):
    """
    Tela de Conexoes: o que a central puxa sozinha e o que ainda depende de
    alguem colar uma chave no .env.

    Nao chama nenhuma API — so compara o catalogo com o que existe no
    ambiente. E de proposito: a tela tem que abrir rapido e nunca quebrar
    porque um servico de fora caiu.
    """
    hoje = timezone.localdate()
    # Quantos numeros deste mes ja vieram de cada integracao, para dizer
    # "esta ligada e trouxe dado" em vez de so "esta ligada".
    colhido = dict(
        Metrica.objects.filter(periodo=hoje.replace(day=1))
        .exclude(origem="manual")
        .values_list("origem")
        .annotate(n=Count("id"))
        .values_list("origem", "n")
    )

    lista = []
    for i in INTEGRACOES:
        situacao, faltando = estado(i)
        lista.append({**i, "situacao": situacao, "faltando": faltando,
                      "colhido": colhido.get(i["chave"], 0)})

    ligadas = sum(1 for i in lista if i["situacao"] == "configurada")
    return render(request, "core/conexoes.html", {
        "aba": "conexoes",
        "titulo": "Conexoes",
        "subtitulo": f"{ligadas} de {len(lista)} ferramentas ligadas",
        "integracoes": lista,
        "manuais": Metrica.objects.filter(origem="manual").count(),
    })


@login_required
def equipe(request):
    """
    Quem pode ser responsavel por uma demanda.

    Sao pessoas, nao setores: o setor de cada uma vai no campo area. Quem sai
    da equipe e desativado, nao apagado — assim as demandas antigas continuam
    dizendo quem fez.
    """
    pessoas = Responsavel.objects.annotate(
        n_demandas=Count("demanda", distinct=True),
        n_agenda=Count("itemagenda", distinct=True),
    )
    return render(request, "core/equipe.html", {
        "aba": "equipe",
        "titulo": "Equipe",
        "subtitulo": "quem aparece na lista de responsavel pelas demandas",
        "ativas": [p for p in pessoas if p.ativo],
        "inativas": [p for p in pessoas if not p.ativo],
    })


# ===========================================================================
# Atualizacao sem recarregar a pagina
#
# Nada de WebSocket aqui: o navegador pergunta de tempos em tempos e troca o
# pedaco que mudou. Com um time pequeno isso e indistinguivel de tempo real,
# roda no mesmo nginx + gunicorn de sempre e nao tem como derrubar o painel.
#
# Se um dia doze segundos incomodarem, o transporte troca sem mexer nestas
# views: elas continuam devolvendo o mesmo pedaco de HTML.
# ===========================================================================


@login_required
def pedaco_visao(request):
    """Os cinco numeros do topo da visao geral, sozinhos."""
    return render(request, "core/_visao_numeros.html", _numeros_da_visao())


@login_required
def pedaco_agenda(request):
    """A grade dos sete dias, sozinha. Respeita o ?semana= da tela."""
    return render(request, "core/_agenda_semana.html", _semana_da_agenda(request))


@login_required
@require_POST
def bater_ponto(request):
    """
    "Ainda estou com esta tela aberta."

    Chamado pelo navegador de quem esta num formulario, a cada meio minuto.
    Devolve quem mais esta no mesmo registro, para a tela avisar.

    Nunca levanta erro por dado estranho: e uma chamada de fundo, e uma tela
    quebrada por causa dela seria pior do que o aviso que ela entrega.
    """
    tipo = (request.POST.get("tipo") or "").strip()[:40]
    try:
        objeto_id = int(request.POST.get("id") or 0)
    except (TypeError, ValueError):
        objeto_id = 0

    if not tipo or objeto_id <= 0:
        return JsonResponse({"outros": []})

    EdicaoAberta.objects.update_or_create(
        tipo=tipo, objeto_id=objeto_id, usuario=request.user, defaults={}
    )

    # Faxina oportunista: so das linhas velhas deste mesmo registro. Barato,
    # e evita precisar de uma tarefa agendada so para isto.
    corte = timezone.now() - dt.timedelta(seconds=EdicaoAberta.VALIDADE * 4)
    EdicaoAberta.objects.filter(tipo=tipo, objeto_id=objeto_id, visto_em__lt=corte).delete()

    return JsonResponse({"outros": EdicaoAberta.outros_editando(tipo, objeto_id, request.user)})


@login_required
@require_POST
def largar_ponto(request):
    """Saiu da tela de propria vontade. Some da lista na hora, sem esperar."""
    tipo = (request.POST.get("tipo") or "").strip()[:40]
    try:
        objeto_id = int(request.POST.get("id") or 0)
    except (TypeError, ValueError):
        objeto_id = 0
    if tipo and objeto_id > 0:
        EdicaoAberta.objects.filter(
            tipo=tipo, objeto_id=objeto_id, usuario=request.user
        ).delete()
    return JsonResponse({"ok": True})


@exige_edicao
@require_POST
def comentar_demanda(request, pk):
    """
    Guarda um recado na linha do tempo da demanda.

    Nao tem tela propria: o formulario mora na propria demanda e volta para
    ela, com ou sem erro. Um comentario vazio nao vira movimento — a tela
    apenas recarrega.
    """
    demanda = get_object_or_404(Demanda, pk=pk)
    form = ComentarioForm(request.POST)
    if form.is_valid():
        Movimento.objects.create(
            demanda=demanda,
            usuario=request.user,
            tipo=Movimento.Tipo.COMENTARIO,
            texto=form.cleaned_data["texto"],
        )
    return redirect("core:demanda_detalhe", pk=demanda.pk)


# ===========================================================================
# Administracao — pessoas, contas e niveis
#
# Existe para o /admin do Django deixar de ser necessario no dia a dia. La
# um clique errado apaga coisa; aqui as acoes sao poucas e explicadas.
#
# Toda view daqui usa @exige_administracao: quem edita demanda nao mexe em
# quem tem login.
# ===========================================================================


@exige_administracao
def administracao(request):
    """Quem existe, quem entra, com que nivel e quando entrou pela ultima vez."""
    pessoas = Responsavel.objects.select_related("usuario").order_by("-ativo", "nome")
    linhas = [
        {
            "pessoa": p,
            "conta": p.usuario,
            "nivel": nivel_de(p.usuario) if p.usuario else "sem acesso",
            "bloqueada": bool(p.usuario and not p.usuario.is_active),
        }
        for p in pessoas
    ]

    # Contas que existem mas nao estao ligadas a ninguem da equipe. Quase
    # sempre e o superusuario de desenvolvimento — mas pode ser conta
    # esquecida, e conta esquecida com senha velha e porta aberta.
    ligadas = Responsavel.objects.exclude(usuario=None).values_list("usuario_id", flat=True)
    soltas = User.objects.exclude(pk__in=list(ligadas)).order_by("username")

    return render(request, "core/administracao.html", {
        "aba": "administracao",
        "titulo": "Administracao",
        "subtitulo": "pessoas da equipe, contas de acesso e niveis",
        "linhas": linhas,
        "soltas": soltas,
        "niveis": NIVEIS,
    })


@exige_administracao
def criar_pessoa(request):
    form = PessoaComContaForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        form.salvar()
        return redirect("core:administracao")
    return render(request, "core/formulario.html", {
        "aba": "administracao",
        "titulo": "Nova pessoa",
        "subtitulo": "cadastra a pessoa e, se ela entrar no painel, o acesso dela",
        "form": form,
        "voltar_para": reverse("core:administracao"),
    })


@exige_administracao
def editar_pessoa(request, pk):
    pessoa = get_object_or_404(Responsavel, pk=pk)
    form = PessoaComContaForm(request.POST or None, pessoa=pessoa)
    if request.method == "POST" and form.is_valid():
        form.salvar()
        return redirect("core:administracao")
    return render(request, "core/formulario.html", {
        "aba": "administracao",
        "titulo": "Editar pessoa e acesso",
        "subtitulo": pessoa.nome,
        "form": form,
        "objeto": pessoa,
        "voltar_para": reverse("core:administracao"),
    })


@exige_administracao
def trocar_senha(request, pk):
    pessoa = get_object_or_404(Responsavel.objects.select_related("usuario"), pk=pk)
    if not pessoa.usuario:
        raise Http404("Esta pessoa nao tem conta de acesso.")

    form = TrocarSenhaForm(request.POST or None)
    if request.method == "POST" and form.is_valid():
        pessoa.usuario.set_password(form.cleaned_data["senha"])
        pessoa.usuario.save(update_fields=["password"])
        return redirect("core:administracao")

    return render(request, "core/formulario.html", {
        "aba": "administracao",
        "titulo": "Trocar senha",
        "subtitulo": f"{pessoa.nome} · usuario {pessoa.usuario.username}",
        "form": form,
        "voltar_para": reverse("core:administracao"),
    })


@exige_administracao
@require_POST
def alternar_acesso(request, pk):
    """
    Liga ou desliga a entrada de alguem, sem apagar nada.

    E o certo para quem sai da empresa: a conta para de entrar, mas a pessoa
    continua nas demandas antigas dizendo quem fez o que. Apagar quebraria o
    historico, que e justamente o que se quer preservar.
    """
    pessoa = get_object_or_404(Responsavel.objects.select_related("usuario"), pk=pk)
    conta = pessoa.usuario
    if not conta:
        raise Http404("Esta pessoa nao tem conta de acesso.")

    # Ninguem se tranca fora sozinho: sem isso da para perder a unica conta
    # que administra o painel com um clique.
    if conta == request.user:
        raise PermissionDenied("Voce nao pode desligar o proprio acesso.")

    conta.is_active = not conta.is_active
    conta.save(update_fields=["is_active"])
    return redirect("core:administracao")


@login_required
def pedaco_canais(request):
    """Os cartoes de canal, sozinhos. So banco — nao chama API nenhuma."""
    return render(request, "core/_canais_cartoes.html", {"cartoes": _cartoes_de_canal()})


@login_required
@require_POST
def atualizar_canais(request):
    """
    Busca os numeros nas APIs agora.

    Chamada quando alguem abre a tela de Canais e pelo botao "Atualizar".
    A tela nao espera por ela: a pagina ja abriu com o que estava guardado, e
    o bloco de cartoes troca sozinho quando o numero novo chegar.

    Dois freios moram em integracoes/coleta.py e valem aqui:
      - numero buscado ha menos de 5 minutos nao e buscado de novo;
      - nem o botao fura o piso de 30 segundos entre duas buscas.

    Sem eles, cada F5 viraria uma rodada de chamadas as plataformas — que
    consolidam em horas e cobram cota por chamada.

    Aviso de projeto: a busca acontece dentro da requisicao, entao ela segura
    um worker enquanto a API responde. Para cinco pessoas e tranquilo. Se um
    dia o time crescer, isto vira tarefa de fundo — e o unico lugar a mudar
    e aqui.
    """
    forcar = request.POST.get("forcar") == "1"
    try:
        resultados = coletar(forcar=forcar)
    except Exception as erro:  # noqa: BLE001 — nunca derrubar a tela por causa de API de fora
        return JsonResponse({"ok": False, "erro": str(erro), "resultados": []})

    return JsonResponse({
        "ok": True,
        "resultados": resultados,
        # A tela usa isto para so trocar o HTML quando algo realmente mudou.
        "mudou": any(r["situacao"] == "gravado" for r in resultados),
    })
