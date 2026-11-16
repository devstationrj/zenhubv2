#!/usr/bin/env bash
# Roda a suite inteira contra o PostgreSQL de verdade do servidor, num banco
# de teste separado (o banco do painel nao e tocado). Uso, como root:
#   bash /srv/central/scripts/testar-postgres.sh
#
# Faca uma vez antes de liberar o painel para a equipe: o simulador usado no
# dia a dia (pg-mem) nao confere tudo (ver DOCUMENTACAO.md, "Cuidados").
set -euo pipefail

PASTA=/srv/central
USUARIO=central
BANCO=central_teste
COPIA="$(mktemp -d /tmp/central-teste-XXXX)"
[ "$(id -u)" = 0 ] || { echo "Rode como root (ou com sudo)."; exit 1; }

limpar() {
  # O banco antes do usuario: o PostgreSQL nao apaga usuario dono de banco.
  sudo -u postgres dropdb --if-exists "$BANCO" >/dev/null 2>&1 || true
  sudo -u postgres psql -qc "DROP ROLE IF EXISTS $BANCO" >/dev/null 2>&1 || true
  rm -rf "$COPIA"
}
trap limpar EXIT

SENHA="$(openssl rand -hex 16)"
sudo -u postgres dropdb --if-exists "$BANCO"
sudo -u postgres psql -qc "DROP ROLE IF EXISTS $BANCO"
sudo -u postgres psql -qc "CREATE ROLE $BANCO WITH LOGIN PASSWORD '$SENHA'"
sudo -u postgres createdb -O "$BANCO" "$BANCO"

# Uma copia do codigo com as dependencias de teste, fora da pasta do painel.
# O git roda como o dono da pasta: como root, ele recusaria ("dubious ownership").
chown "$USUARIO:$USUARIO" "$COPIA"
sudo -u "$USUARIO" git -C "$PASTA" archive HEAD | sudo -u "$USUARIO" tar -x -C "$COPIA"
cd "$COPIA"
sudo -u "$USUARIO" npm ci --no-audit --no-fund
sudo -u "$USUARIO" env TESTE_BANCO=pg-real \
  TESTE_DATABASE_URL="postgres://$BANCO:$SENHA@127.0.0.1:5432/$BANCO" npm test
