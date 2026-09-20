"""
Modelos da central.

Cada classe aqui vira uma tabela no banco e uma tela pronta no /admin.
Mexeu em campo? Rode: python manage.py makemigrations && python manage.py migrate
"""

from django.db import models
from django.utils import timezone


class Canal(models.TextChoices):
    INSTAGRAM = "instagram", "Instagram"
    KWAI = "kwai", "Kwai"
    YOUTUBE = "youtube", "YouTube"
    LIVE_21 = "21live", "21 Live"
    PODCAST = "podcast", "Podcast"
    TRAFEGO = "trafego", "Trafego pago"
    TIKTOK = "tiktok", "TikTok"
    WHATSAPP = "whatsapp", "WhatsApp"
    NOVELINHAS = "novelinhas", "Novelinhas"
    INTERNO = "interno", "Interno"


class Prioridade(models.TextChoices):
    ALTA = "alta", "Alta"
    MEDIA = "media", "Media"
    BAIXA = "baixa", "Baixa"


class Responsavel(models.Model):
    """Quem toca as demandas. Separado em tabela para nao repetir nome solto."""

    nome = models.CharField("nome", max_length=80, unique=True)
    area = models.CharField("area", max_length=60, blank=True)
    ativo = models.BooleanField("ativo", default=True)

    class Meta:
        verbose_name = "responsavel"
        verbose_name_plural = "responsaveis"
        ordering = ["nome"]

    def __str__(self):
        return self.nome


class Projeto(models.Model):
    class Status(models.TextChoices):
        PLANEJAMENTO = "planejamento", "Planejamento"
        ANDAMENTO = "andamento", "Em andamento"
        PAUSADO = "pausado", "Pausado"
        CONCLUIDO = "concluido", "Concluido"

    nome = models.CharField("nome", max_length=140)
    status = models.CharField("status", max_length=20, choices=Status, default=Status.PLANEJAMENTO)
    responsavel = models.ForeignKey(
        Responsavel, on_delete=models.SET_NULL, null=True, blank=True, verbose_name="responsavel"
    )
    prazo = models.DateField("prazo", null=True, blank=True)
    progresso = models.PositiveSmallIntegerField("progresso (%)", default=0)
    pasta = models.URLField("link da pasta", blank=True)
    descricao = models.TextField("descricao", blank=True)
    criado_em = models.DateTimeField("criado em", auto_now_add=True)

    class Meta:
        verbose_name = "projeto"
        verbose_name_plural = "projetos"
        ordering = ["-status", "prazo"]

    def __str__(self):
        return self.nome


class Demanda(models.Model):
    """Um cartao do quadro."""

    class Etapa(models.TextChoices):
        BACKLOG = "backlog", "Backlog"
        PRODUCAO = "producao", "Producao"
        APROVACAO = "aprovacao", "Aprovacao"
        AGENDADO = "agendado", "Agendado"
        PUBLICADO = "publicado", "Publicado"

    titulo = models.CharField("titulo", max_length=200)
    canal = models.CharField("canal", max_length=20, choices=Canal, blank=True)
    etapa = models.CharField("etapa", max_length=20, choices=Etapa, default=Etapa.BACKLOG)
    responsavel = models.ForeignKey(
        Responsavel, on_delete=models.SET_NULL, null=True, blank=True, verbose_name="responsavel"
    )
    projeto = models.ForeignKey(
        Projeto, on_delete=models.SET_NULL, null=True, blank=True, related_name="demandas",
        verbose_name="projeto",
    )
    prioridade = models.CharField("prioridade", max_length=10, choices=Prioridade, default=Prioridade.MEDIA)
    prazo = models.DateField("prazo", null=True, blank=True)
    observacoes = models.TextField("observacoes", blank=True)
    imagem = models.ImageField(
        "arte", upload_to="demandas/%Y/%m", blank=True,
        help_text="A peca pronta ou a referencia. Aparece na tela da demanda.",
    )
    trello_card_id = models.CharField("id do card no Trello", max_length=40, blank=True, db_index=True)
    criado_em = models.DateTimeField("criado em", auto_now_add=True)
    atualizado_em = models.DateTimeField("atualizado em", auto_now=True)

    class Meta:
        verbose_name = "demanda"
        verbose_name_plural = "demandas"
        ordering = ["prazo", "-prioridade"]

    def __str__(self):
        return self.titulo

    @property
    def dias_ate_prazo(self):
        """Negativo = atrasada. None = sem prazo."""
        if not self.prazo:
            return None
        return (self.prazo - timezone.localdate()).days

    @property
    def atrasada(self):
        d = self.dias_ate_prazo
        return d is not None and d < 0 and self.etapa != self.Etapa.PUBLICADO


class ItemAgenda(models.Model):
    class Tipo(models.TextChoices):
        GRAVACAO = "gravacao", "Gravacao"
        LIVE = "live", "Live"
        PUBLICACAO = "publicacao", "Publicacao"
        REUNIAO = "reuniao", "Reuniao"
        EDICAO = "edicao", "Edicao"
        ENTREGA = "entrega", "Entrega"

    titulo = models.CharField("titulo", max_length=200)
    data = models.DateField("data")
    hora = models.TimeField("hora", null=True, blank=True)
    tipo = models.CharField("tipo", max_length=20, choices=Tipo, default=Tipo.PUBLICACAO)
    canal = models.CharField("canal", max_length=20, choices=Canal, blank=True)
    responsavel = models.ForeignKey(
        Responsavel, on_delete=models.SET_NULL, null=True, blank=True, verbose_name="responsavel"
    )
    observacoes = models.TextField("observacoes", blank=True)
    mlabs_post_id = models.CharField("id do post no mLabs", max_length=40, blank=True)

    class Meta:
        verbose_name = "item da agenda"
        verbose_name_plural = "agenda"
        ordering = ["data", "hora"]

    def __str__(self):
        return f"{self.data:%d/%m} — {self.titulo}"


class Metrica(models.Model):
    """Um lancamento por canal e por periodo (mes)."""

    canal = models.CharField("canal", max_length=20, choices=Canal)
    periodo = models.DateField("periodo", help_text="Use sempre o dia 1 do mes.")
    investimento = models.DecimalField("investimento (R$)", max_digits=10, decimal_places=2, default=0)
    alcance = models.PositiveIntegerField("alcance", default=0)
    leads = models.PositiveIntegerField("leads", default=0)
    conversas = models.PositiveIntegerField("conversas", default=0)
    origem = models.CharField(
        "origem", max_length=20, default="manual",
        help_text="manual, meta_ads, youtube... preenchido pela rotina de coleta.",
    )
    observacoes = models.TextField("observacoes", blank=True)

    class Meta:
        verbose_name = "metrica"
        verbose_name_plural = "metricas"
        ordering = ["-periodo", "canal"]
        constraints = [
            models.UniqueConstraint(fields=["canal", "periodo"], name="metrica_unica_por_canal_periodo")
        ]

    def __str__(self):
        return f"{self.get_canal_display()} — {self.periodo:%m/%Y}"

    @property
    def custo_por_lead(self):
        if not self.leads:
            return None
        return self.investimento / self.leads


class Influenciador(models.Model):
    class Status(models.TextChoices):
        PROSPECCAO = "prospeccao", "Prospeccao"
        NEGOCIACAO = "negociacao", "Negociacao"
        ATIVO = "ativo", "Ativo"
        PAUSADO = "pausado", "Pausado"
        ENCERRADO = "encerrado", "Encerrado"

    nome = models.CharField("nome", max_length=120)
    rede = models.CharField("rede principal", max_length=20, choices=Canal, blank=True)
    handle = models.CharField("@", max_length=80, blank=True)
    seguidores = models.PositiveIntegerField("seguidores", default=0)
    status = models.CharField("status", max_length=20, choices=Status, default=Status.PROSPECCAO)
    contrato_ate = models.DateField("contrato ate", null=True, blank=True)
    entregas_mes = models.PositiveSmallIntegerField("entregas por mes", default=0)
    proxima_entrega = models.DateField("proxima entrega", null=True, blank=True)
    observacoes = models.TextField("observacoes", blank=True)

    class Meta:
        verbose_name = "influenciador"
        verbose_name_plural = "influenciadores"
        ordering = ["status", "nome"]

    def __str__(self):
        return self.nome


class Novelinha(models.Model):
    class Status(models.TextChoices):
        ROTEIRO = "roteiro", "Roteiro"
        GRAVACAO = "gravacao", "Gravacao"
        EDICAO = "edicao", "Edicao"
        APROVACAO = "aprovacao", "Aprovacao"
        PUBLICADO = "publicado", "Publicado"

    titulo = models.CharField("titulo", max_length=160)
    episodio = models.PositiveSmallIntegerField("episodio no", null=True, blank=True)
    status = models.CharField("status", max_length=20, choices=Status, default=Status.ROTEIRO)
    canal = models.CharField("canal", max_length=20, choices=Canal, blank=True)
    responsavel = models.ForeignKey(
        Responsavel, on_delete=models.SET_NULL, null=True, blank=True, verbose_name="responsavel"
    )
    publicacao = models.DateField("publicacao", null=True, blank=True)
    sinopse = models.TextField("sinopse", blank=True)

    class Meta:
        verbose_name = "novelinha"
        verbose_name_plural = "novelinhas"
        ordering = ["episodio"]

    def __str__(self):
        return f"Ep. {self.episodio or '?'} — {self.titulo}"


class PerfilDiretor(models.Model):
    nome = models.CharField("nome", max_length=120)
    cargo = models.CharField("cargo", max_length=80, blank=True)
    rede = models.CharField("rede", max_length=20, choices=Canal, blank=True)
    handle = models.CharField("@", max_length=80, blank=True)
    meta_semanal = models.PositiveSmallIntegerField("meta por semana", default=0)
    posts_semana = models.PositiveSmallIntegerField("publicados nesta semana", default=0)
    ultimo_post = models.DateField("ultimo post", null=True, blank=True)
    observacoes = models.TextField("pauta / observacoes", blank=True)

    class Meta:
        verbose_name = "perfil de diretor"
        verbose_name_plural = "perfis dos diretores"
        ordering = ["nome"]

    def __str__(self):
        return self.nome

    @property
    def aderencia(self):
        """Quanto da meta semanal foi cumprido, em %. None quando nao ha meta."""
        if not self.meta_semanal:
            return None
        return round(self.posts_semana / self.meta_semanal * 100)


class Arquivo(models.Model):
    class Tipo(models.TextChoices):
        PASTA = "pasta", "Pasta"
        DOCUMENTO = "documento", "Documento"
        PLANILHA = "planilha", "Planilha"
        ARTE = "arte", "Arte"
        VIDEO = "video", "Video"
        ROTEIRO = "roteiro", "Roteiro"
        CONTRATO = "contrato", "Contrato"
        RELATORIO = "relatorio", "Relatorio"

    nome = models.CharField("nome", max_length=160)
    tipo = models.CharField("tipo", max_length=20, choices=Tipo, default=Tipo.PASTA)
    projeto = models.ForeignKey(
        Projeto, on_delete=models.SET_NULL, null=True, blank=True, related_name="arquivos",
        verbose_name="projeto",
    )
    url = models.URLField("link", blank=True)
    observacoes = models.TextField("observacoes", blank=True)

    class Meta:
        verbose_name = "arquivo"
        verbose_name_plural = "arquivos e pastas"
        ordering = ["tipo", "nome"]

    def __str__(self):
        return self.nome
