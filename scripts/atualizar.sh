#!/usr/bin/env bash
# Leva para o servidor o que foi enviado ao GitHub. Uso, como root:
#   bash /srv/central/scripts/atualizar.sh
set -euo pipefail

PASTA=/srv/central
USUARIO=central
[ "$(id -u)" = 0 ] || { echo "Rode como root (ou com sudo)."; exit 1; }
cd "$PASTA"

# Antes de mexer, uma copia do banco: se a migracao nova der errado, ha volta.
sudo -u "$USUARIO" bash "$PASTA/scripts/backup.sh"

sudo -u "$USUARIO" git pull --ff-only
sudo -u "$USUARIO" npm ci --omit=dev --no-audit --no-fund
sudo -u "$USUARIO" node backend/cli.js migrar
systemctl restart central
sleep 2
systemctl --no-pager --lines=5 status central
