#!/usr/bin/env bash
# Leva para a homologação uma branch do GitHub (por padrão, a que já está nela).
# Uso, como root:
#   bash /srv/central-hml/scripts/atualizar-hml.sh [branch]
# Não toca na produção: outro checkout, outro banco, outro serviço (central-hml).
set -euo pipefail

PASTA=/srv/central-hml
USUARIO=central-hml
[ "$(id -u)" = 0 ] || { echo "Rode como root (ou com sudo)."; exit 1; }
cd "$PASTA"
BRANCH="${1:-$(sudo -u "$USUARIO" git rev-parse --abbrev-ref HEAD)}"

sudo -u "$USUARIO" git fetch --prune origin
sudo -u "$USUARIO" git checkout "$BRANCH"
sudo -u "$USUARIO" git reset --hard "origin/$BRANCH"
sudo -u "$USUARIO" npm ci --omit=dev --no-audit --no-fund
sudo -u "$USUARIO" node backend/cli.js migrar
systemctl restart central-hml
sleep 2
systemctl --no-pager --lines=5 status central-hml
echo "Homologação em $(sudo -u "$USUARIO" git log -1 --format='%h %s') (branch $BRANCH)."
