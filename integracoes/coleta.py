"""
A coleta, num lugar so.

Duas coisas precisam buscar numero nas APIs: o comando diario e a tela de
Canais, que atualiza quando alguem abre. Se cada uma tivesse a sua copia da
logica, uma correcao feita num lado esqueceria o outro — e o sintoma seria o
pior possivel: numeros diferentes dependendo de por onde vieram.

Entao o que sabe buscar mora aqui. O comando e a view so chamam.
"""

import datetime as dt

from django.utils import timezone

from core.models import Canal, Metrica
from integracoes import google_ads, meta_ads, youtube

#: Quanto tempo um numero recem-buscado e considerado fresco.
#
# Cinco minutos e um meio-termo deliberado: a tela parece viva para quem abre
# e fecha, e ninguem queima cota de API atualizando o que nao mudou. As
# plataformas consolidam em horas, entao buscar mais que isso devolveria o
# mesmo numero.
VALIDADE_MINUTOS = 5

#: Piso absoluto entre duas buscas, mesmo quando alguem aperta "atualizar".
#
# Existe para o botao nao virar uma forma de chamar a API vinte vezes por
# minuto — por impaciencia ou por engano.
PISO_SEGUNDOS = 30


def _coletas(hoje):
    """Quem coleta o que. O inicio do mes e o recorte, porque Metrica e mensal."""
    inicio = hoje.replace(day=1)
    return {
        "meta_ads": ("Meta Ads", Canal.TRAFEGO, lambda: meta_ads.buscar_insights(inicio, hoje)),
        "youtube": ("YouTube", Canal.YOUTUBE, youtube.estatisticas_do_canal),
        "google_ads": ("Google Ads", Canal.GOOGLE_ADS, lambda: google_ads.buscar_insights(inicio, hoje)),
    }


def esta_fresca(canal, minutos=VALIDADE_MINUTOS):
    """A linha deste mes foi buscada ha pouco?"""
    periodo = timezone.localdate().replace(day=1)
    corte = timezone.now() - dt.timedelta(minutes=minutos)
    return Metrica.objects.filter(
        canal=canal, periodo=periodo, atualizado_em__gte=corte
    ).exclude(origem="manual").exists()


def coletar(chaves=None, forcar=False):
    """
    Busca nas APIs e grava. Devolve uma lista do que aconteceu com cada uma.

    Cada resultado e um dicionario com `chave`, `nome` e `situacao`:

      gravado      veio numero novo e foi para o banco
      fresca       ja tinha sido buscada ha pouco, nao vale repetir
      sem_chave    falta credencial no .env — nao e erro, e so nao configurada
      vazia        a API respondeu, mas nao havia dado no periodo
      falhou       a API deu erro (o motivo vem em `erro`)

    Uma integracao que falha nunca derruba as outras: cada uma e tentada
    separadamente. Sem isso, o Google fora do ar deixaria o Meta sem coletar.
    """
    hoje = timezone.localdate()
    periodo = hoje.replace(day=1)
    todas = _coletas(hoje)
    escolhidas = chaves or list(todas)

    resultados = []
    for chave in escolhidas:
        if chave not in todas:
            continue
        nome, canal, buscar = todas[chave]

        minutos = (PISO_SEGUNDOS / 60) if forcar else VALIDADE_MINUTOS
        if esta_fresca(canal, minutos):
            resultados.append({"chave": chave, "nome": nome, "situacao": "fresca"})
            continue

        try:
            dados = buscar()
        except Exception as erro:  # noqa: BLE001 — uma falha nao pode derrubar as outras
            resultados.append({"chave": chave, "nome": nome, "situacao": "falhou", "erro": str(erro)})
            continue

        if dados is None:
            # Sem credencial e sem dado no periodo dao ambos None no contrato
            # atual. Separar os dois exigiria mudar todos os modulos; por ora
            # olhamos o registro para saber se a chave existe.
            from integracoes.registro import INTEGRACOES, estado

            ficha = next((i for i in INTEGRACOES if i["chave"] == chave), None)
            situacao = "vazia" if ficha and estado(ficha)[0] == "configurada" else "sem_chave"
            resultados.append({"chave": chave, "nome": nome, "situacao": situacao})
            continue

        Metrica.objects.update_or_create(
            canal=canal,
            periodo=periodo,
            defaults={
                "investimento": dados.get("investimento", 0),
                "alcance": dados.get("alcance", 0),
                "leads": dados.get("leads", 0),
                "origem": chave,
            },
        )
        resultados.append({"chave": chave, "nome": nome, "situacao": "gravado"})

    return resultados
