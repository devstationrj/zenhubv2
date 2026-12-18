#!/usr/bin/env bash
# A homologação no MESMO servidor da produção, num subdomínio com "hml" (18/12/2026).
#
# Uso, como root, depois do instalar.sh da produção:
#   bash instalar-hml.sh hml.central.suaempresa.com.br [branch]
#
# O que fica separado da produção (e o código confere ao subir, backend/ambiente.js):
#   endereço   https://hml.<domínio>          (a produção recusa endereço com "hml")
#   código     /srv/central-hml               (outro checkout: dá para testar outra branch)
#   banco      PostgreSQL central_hml          (usuário central_hml, senha própria)
#   arquivos   /var/lib/central-hml/media
#   serviço    central-hml (systemd), porta 8001, usuário do sistema central-hml
#   sessão     cookies do subdomínio: entrar na HML não entra na produção, e vice-versa
#
# Pode rodar de novo sem medo: o que já existe é mantido; só o que falta é feito.
set -euo pipefail

DOMINIO="${1:?Informe o endereço da homologação. Ex.: bash instalar-hml.sh hml.central.suaempresa.com.br}"
BRANCH="${2:-main}"
REPO="${REPO:-git@github.com:devstationrj/central-zen.git}"
PASTA=/srv/central-hml
USUARIO=central-hml
BANCO=central_hml
MIDIA=/var/lib/central-hml/media
PORTA=8001

passo() { printf '\n== %s\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Rode como root (ou com sudo)."; exit 1; }
# O "hml" no endereço é obrigatório: é o que separa a homologação da produção.
echo "$DOMINIO" | grep -Eiq '(^|[.-])hml([.-]|$)' || { echo "O endereço precisa ter hml (ex.: hml.central.suaempresa.com.br)."; exit 1; }
command -v node >/dev/null && command -v nginx >/dev/null && command -v psql >/dev/null \
  || { echo "Rode antes o instalar.sh da produção (ele instala Node, nginx e PostgreSQL)."; exit 1; }

passo "1/7 Usuário do sistema '$USUARIO'"
id "$USUARIO" >/dev/null 2>&1 || adduser --system --group --home "/home/$USUARIO" --shell /bin/bash "$USUARIO"
mkdir -p "$PASTA" "$MIDIA"
chown "$USUARIO:$USUARIO" "$PASTA" "$MIDIA"
chmod 750 "$MIDIA"

passo "2/7 Código (GitHub), branch $BRANCH"
if [ ! -d "$PASTA/.git" ]; then
  if [[ "$REPO" == git@* ]]; then
    CHAVE="/home/$USUARIO/.ssh/id_ed25519"
    if [ ! -f "$CHAVE" ]; then
      sudo -u "$USUARIO" mkdir -p "/home/$USUARIO/.ssh"
      sudo -u "$USUARIO" ssh-keygen -q -t ed25519 -N "" -C "central-hml@$DOMINIO" -f "$CHAVE"
    fi
    sudo -u "$USUARIO" sh -c "ssh-keyscan -t ed25519 github.com >> /home/$USUARIO/.ssh/known_hosts 2>/dev/null"
    echo
    echo "A homologação tem a sua própria chave de leitura (a da produção fica só com a produção)."
    echo "No GitHub: repositório > Settings > Deploy keys > Add deploy key."
    echo "Título: servidor central HML. NÃO marque 'Allow write access'. Cole esta chave:"
    echo
    cat "$CHAVE.pub"
    echo
    read -r -p "Depois de adicionar a chave no GitHub, aperte Enter para continuar... " _
  fi
  sudo -u "$USUARIO" git clone --branch "$BRANCH" "$REPO" "$PASTA"
else
  echo "Código já existe em $PASTA (para trocar de branch ou atualizar: scripts/atualizar-hml.sh)."
fi

passo "3/7 Banco da homologação (PostgreSQL $BANCO)"
if [ ! -f "$PASTA/.env" ]; then
  SENHA_BD="$(openssl rand -hex 24)"
  if sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$BANCO'" | grep -q 1; then
    sudo -u postgres psql -qc "ALTER ROLE $BANCO WITH LOGIN PASSWORD '$SENHA_BD'"
  else
    sudo -u postgres psql -qc "CREATE ROLE $BANCO WITH LOGIN PASSWORD '$SENHA_BD'"
  fi
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$BANCO'" | grep -q 1 \
    || sudo -u postgres createdb -O "$BANCO" "$BANCO"

  SEGREDO="$(openssl rand -base64 48 | tr -d '\n=' | tr '+/' '-_')"
  CHAVE_MFA="$(openssl rand -base64 32 | tr -d '\n=' | tr '+/' '-_')"
  umask 077
  cat > "$PASTA/.env" <<EOF
# Gerado por scripts/instalar-hml.sh em $(date -Iseconds). NUNCA vai para o git.
# Homologação: nada aqui pode apontar para a produção (o painel confere ao subir).
ZEN_AMBIENTE=hml
DEBUG=False
SECRET_KEY=$SEGREDO
ALLOWED_HOSTS=$DOMINIO
ZEN_PUBLIC_ORIGIN=https://$DOMINIO
HOST=127.0.0.1
PORT=$PORTA
DATABASE_URL=postgres://$BANCO:$SENHA_BD@127.0.0.1:5432/$BANCO
MEDIA_ROOT=$MIDIA
MFA_KEY=$CHAVE_MFA
MFA_PILOTO=1

# A coleta das integrações às 3h (Meta, YouTube, RD...) fica desligada na homologação.
# Para testá-la, cole aqui chaves DE TESTE e ligue:  ZEN_HML_COLETA=1
EOF
  umask 022
  chown "$USUARIO:$USUARIO" "$PASTA/.env"
  chmod 600 "$PASTA/.env"
  echo ".env da homologação criado (banco, chave de sessão e chave do 2FA novos)."
else
  echo ".env já existe: banco e chaves mantidos."
fi

passo "4/7 Dependências e migrações"
cd "$PASTA"
sudo -u "$USUARIO" npm ci --omit=dev --no-audit --no-fund
sudo -u "$USUARIO" node backend/cli.js migrar

passo "5/7 O serviço da homologação (systemd: central-hml)"
cat > /etc/systemd/system/central-hml.service <<EOF
[Unit]
Description=Zen Plus (homologação)
After=network.target postgresql.service
Requires=postgresql.service

[Service]
User=$USUARIO
WorkingDirectory=$PASTA
ExecStart=$(command -v node) backend/servidor.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production
LimitNOFILE=65536
# A mesma cerca da produção: só grava na pasta de arquivos da homologação.
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$MIDIA
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
RestrictRealtime=true
LockPersonality=true

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable central-hml
systemctl restart central-hml

passo "6/7 nginx: $DOMINIO -> porta $PORTA"
# Só cria na primeira vez: depois, o certbot acrescenta o HTTPS neste arquivo.
if [ ! -f /etc/nginx/sites-available/central-hml ]; then
cat > /etc/nginx/sites-available/central-hml <<EOF
server {
    listen 80;
    server_name $DOMINIO;
    client_max_body_size 90m;
    # A homologação nunca entra em buscadores (o painel também avisa no cabeçalho).
    add_header X-Robots-Tag "noindex, nofollow, noarchive" always;

    location / {
        proxy_pass http://127.0.0.1:$PORTA;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    }

    location = /contas/entrar/ {
        limit_req zone=central_entrar burst=20 nodelay;
        proxy_pass http://127.0.0.1:$PORTA;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    }

    location /eventos/ {
        proxy_pass http://127.0.0.1:$PORTA;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
EOF
fi
ln -sf /etc/nginx/sites-available/central-hml /etc/nginx/sites-enabled/central-hml
nginx -t
systemctl reload nginx

passo "7/7 Conferência"
sleep 2
systemctl --no-pager --lines=8 status central-hml || true

echo
echo "Pronto. A homologação roda separada: systemctl status central-hml"
echo
echo "Falta, nesta ordem:"
echo "  1. No DNS, apontar $DOMINIO para o IP deste servidor (registro A, como o da produção)."
echo "  2. Ligar o HTTPS:  certbot --nginx -d $DOMINIO --redirect"
echo "  3. Criar a primeira conta da homologação:"
echo "     sudo -u $USUARIO node $PASTA/backend/cli.js criar-superusuario"
echo "  4. Para testar outra branch:  bash $PASTA/scripts/atualizar-hml.sh nome-da-branch"
