from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

admin.site.site_header = "Central de Marketing — Zen Seguros"
admin.site.site_title = "Central de Marketing"
admin.site.index_title = "Administracao"

urlpatterns = [
    path("admin/", admin.site.urls),
    # Login e logout do painel. Traz as rotas prontas do Django com os
    # nomes "login" e "logout", que os templates usam. A tela em si e a
    # nossa: templates/registration/login.html.
    path("contas/", include("django.contrib.auth.urls")),
    path("", include("core.urls")),
]

# So em desenvolvimento: o runserver entrega as artes enviadas. No servidor
# quem faz isso e o nginx — esta linha nao roda com DEBUG=False.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
