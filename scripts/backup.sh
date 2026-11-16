#!/usr/bin/env bash
# Copia do banco e da pasta media/ (as artes dos cartoes e da agenda, que nao da para
# recriar a partir do codigo). Guarda 14 dias em /var/backups/central.
#
# Roda sozinho todo dia (cron instalado por instalar.sh) e antes de cada
# atualizar.sh. Esta copia fica NO MESMO servidor: leve-a para fora dele.
set -euo pipefail

PASTA=/srv/central
DESTINO=/var/backups/central
DIAS=14
AGORA="$(date +%Y-%m-%d_%H%M)"

DATABASE_URL="$(grep -E '^DATABASE_URL=' "$PASTA/.env" | cut -d= -f2-)"
[ -n "$DATABASE_URL" ] || { echo "DATABASE_URL vazia em $PASTA/.env"; exit 1; }

umask 077
pg_dump --no-owner "$DATABASE_URL" | gzip > "$DESTINO/banco-$AGORA.sql.gz"
if [ -d "$PASTA/media" ]; then
  tar -czf "$DESTINO/media-$AGORA.tar.gz" -C "$PASTA" media
fi

find "$DESTINO" -name 'banco-*.sql.gz' -mtime +"$DIAS" -delete
find "$DESTINO" -name 'media-*.tar.gz' -mtime +"$DIAS" -delete
echo "$(date -Iseconds) backup ok: banco-$AGORA.sql.gz"
