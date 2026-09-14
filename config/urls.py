from django.contrib import admin
from django.urls import include, path

admin.site.site_header = "Central de Marketing — Zen Seguros"
admin.site.site_title = "Central de Marketing"
admin.site.index_title = "Administracao"

urlpatterns = [
    path("admin/", admin.site.urls),
    path("", include("core.urls")),
]
