"""Regressões dos cartões e da edição, usando apenas o banco isolado de testes."""
import datetime as dt
import re
from html import unescape
from urllib.parse import urlsplit, parse_qs

from django.contrib.auth.models import Group, User
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from core.models import (Arquivo, Demanda, Influenciador, ItemAgenda, Metrica,
                         Novelinha, PerfilDiretor, Projeto, Responsavel)


@override_settings(STORAGES={
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
})
class CartoesTest(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.editor = User.objects.create_user("editor-cartoes")
        cls.editor.groups.add(Group.objects.get(name="Marketing"))
        cls.leitor = User.objects.create_user("leitor-cartoes")
        cls.leitor.groups.add(Group.objects.get(name="Diretoria"))
        cls.pessoa = Responsavel.objects.create(nome="Pessoa de teste", area="Produção")
        cls.projeto = Projeto.objects.create(nome="Projeto de teste", responsavel=cls.pessoa, status="andamento")
        cls.demanda = Demanda.objects.create(titulo="Demanda de teste", responsavel=cls.pessoa,
                                            projeto=cls.projeto, prazo=timezone.localdate())
        cls.item = ItemAgenda.objects.create(titulo="Compromisso de teste", data=timezone.localdate(),
                                            hora=dt.time(14, 30), responsavel=cls.pessoa,
                                            observacoes="Conferir os detalhes do briefing.")
        cls.metrica = Metrica.objects.create(canal="instagram", periodo=timezone.localdate().replace(day=1), leads=10)
        cls.influenciador = Influenciador.objects.create(nome="Parceiro de teste")
        cls.novelinha = Novelinha.objects.create(titulo="Episódio de teste")
        cls.perfil = PerfilDiretor.objects.create(nome="Perfil de teste")
        cls.arquivo = Arquivo.objects.create(nome="Arquivo de teste", projeto=cls.projeto)

    def test_paginas_e_links_de_edicao(self):
        self.client.force_login(self.editor)
        for nome in ["visao_geral", "agenda", "demandas", "projetos", "canais",
                     "influenciadores", "novelinhas", "perfis", "equipe", "conexoes"]:
            with self.subTest(pagina=nome):
                resposta = self.client.get(reverse("core:" + nome))
                self.assertEqual(resposta.status_code, 200)
                self.assertContains(resposta, 'class="area-trabalho"')
                self.assertContains(resposta, "css/area-trabalho.css")
                self.assertNotContains(resposta, 'data-ceu-toggle')
                links = re.findall(r'href="([^"]+/editar/[^"]*)"', resposta.content.decode())
                if nome != "conexoes":
                    self.assertTrue(links)
                for link in links:
                    self.assertEqual(self.client.get(unescape(link)).status_code, 200)

    def test_leitor_nao_recebe_atalhos_nem_pode_editar(self):
        self.client.force_login(self.leitor)
        for nome in ["visao_geral", "agenda", "demandas", "projetos", "canais",
                     "influenciadores", "novelinhas", "perfis", "equipe"]:
            resposta = self.client.get(reverse("core:" + nome))
            self.assertEqual(resposta.status_code, 200)
            self.assertNotContains(resposta, "editar-cartao")
            self.assertNotContains(resposta, "/editar/")
        for url in [reverse("core:editar_item_agenda", args=[self.item.pk]),
                    reverse("core:editar_demanda", args=[self.demanda.pk]),
                    reverse("core:editar_cadastro", args=["metrica", self.metrica.pk])]:
            self.assertEqual(self.client.get(url).status_code, 403)
            self.assertEqual(self.client.post(url, {"titulo": "Não autorizado"}).status_code, 403)

    def test_agenda_atualizada_mantem_retorno_a_semana(self):
        self.client.force_login(self.editor)
        self.item.data += dt.timedelta(weeks=2)
        self.item.save()
        resposta = self.client.get(reverse("core:pedaco_agenda"), {"semana": 2})
        self.assertContains(resposta, "Compromisso de teste")
        self.assertContains(resposta, "Pessoa de teste")
        links = re.findall(r'href="([^"]+/editar/[^"]*)"', resposta.content.decode())
        self.assertTrue(links)
        self.assertEqual(parse_qs(urlsplit(unescape(links[0])).query)["next"], ["/agenda/?semana=2"])

    def test_salvar_agenda_e_reabrir(self):
        self.client.force_login(self.editor)
        url = reverse("core:editar_item_agenda", args=[self.item.pk])
        resposta = self.client.post(url, {
            "titulo": "Título atualizado", "data": self.item.data.isoformat(),
            "hora": "16:45", "tipo": "reuniao", "canal": "interno",
            "responsavel": self.pessoa.pk, "observacoes": "Detalhes atualizados",
            "versao": self.item.atualizado_em.isoformat(), "next": "/agenda/?semana=0",
        })
        self.assertRedirects(resposta, "/agenda/?semana=0")
        self.item.refresh_from_db()
        self.assertEqual(self.item.titulo, "Título atualizado")
        self.assertEqual(self.item.hora, dt.time(16, 45))
        self.assertContains(self.client.get(reverse("core:agenda")), "Título atualizado")
        self.assertContains(self.client.get(url), "Detalhes atualizados")

    def test_salvar_cada_tipo_de_cadastro(self):
        from core.cadastros import CADASTROS
        self.client.force_login(self.editor)
        objetos = {"projeto": self.projeto, "arquivo": self.arquivo, "metrica": self.metrica,
                   "influenciador": self.influenciador, "novelinha": self.novelinha,
                   "perfil": self.perfil, "responsavel": self.pessoa}
        for tipo, objeto in objetos.items():
            with self.subTest(tipo=tipo):
                form = CADASTROS[tipo]["form"](instance=objeto)
                dados = {}
                for campo in form:
                    valor = campo.value()
                    if valor is not None:
                        dados[campo.name] = valor
                campo_editado = "titulo" if tipo == "novelinha" else "leads" if tipo == "metrica" else "nome"
                dados[campo_editado] = 42 if tipo == "metrica" else "Informação atualizada"
                dados["versao"] = objeto.atualizado_em.isoformat()
                dados["next"] = reverse(CADASTROS[tipo]["volta"])
                resposta = self.client.post(reverse("core:editar_cadastro", args=[tipo, objeto.pk]), dados)
                self.assertEqual(resposta.status_code, 302)
                objeto.refresh_from_db()
                self.assertEqual(getattr(objeto, campo_editado), dados[campo_editado])
