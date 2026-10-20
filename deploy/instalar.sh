#!/usr/bin/env bash
# Prepara um VPS Ubuntu 22.04 limpo (HostGator "VPS simples") para a Central.
#
# Uso, como root, no servidor:
#   bash instalar.sh central.suaempresa.com.br
#
# Pode rodar de novo sem medo: o que ja existe (usuario, banco, .env, codigo)
# e mantido. So o que falta e feito.
set -euo pipefail

DOMINIO="${1:?Informe o dominio. Ex.: bash instalar.sh central.zenseguros.com.br}"
REPO="${REPO:-git@github.com:pooscam/central-zen.git}"
PASTA=/srv/central
USUARIO=central
BACKUPS=/var/backups/central

passo() { printf '\n== %s\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Rode como root (ou com sudo)."; exit 1; }
. /etc/os-release
[ "$ID" = ubuntu ] || { echo "Este script e para Ubuntu (achei: $ID)."; exit 1; }

passo "1/9 Pacotes do sistema"
apt-get update
apt-get install -y ca-certificates curl gnupg git openssl nginx postgresql postgresql-contrib ufw certbot python3-certbot-nginx unattended-upgrades
# Correcoes de seguranca do Ubuntu entram sozinhas: ninguem vai lembrar de rodar apt no servidor.
dpkg-reconfigure -f noninteractive unattended-upgrades

passo "2/9 Node.js 22"
node_ok() { command -v node >/dev/null && node -e 'const [a,b]=process.versions.node.split(".").map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)'; }
if ! node_ok; then
  # Metodo oficial do NodeSource (o mesmo do guia da HostGator), fixado na versao 22.
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node_ok || { echo "O Node instalado e antigo demais: $(node -v). A Central precisa de 22.13 ou mais novo."; exit 1; }
echo "Node $(node -v)"

passo "3/9 Usuario do sistema '$USUARIO'"
id "$USUARIO" >/dev/null 2>&1 || adduser --system --group --home "/home/$USUARIO" --shell /bin/bash "$USUARIO"
mkdir -p "$PASTA" "$BACKUPS"
chown "$USUARIO:$USUARIO" "$PASTA" "$BACKUPS"
chmod 750 "$BACKUPS"

passo "4/9 Codigo (GitHub)"
if [ ! -d "$PASTA/.git" ]; then
  CHAVE="/home/$USUARIO/.ssh/id_ed25519"
  if [ ! -f "$CHAVE" ]; then
    sudo -u "$USUARIO" mkdir -p "/home/$USUARIO/.ssh"
    sudo -u "$USUARIO" ssh-keygen -q -t ed25519 -N "" -C "central@$DOMINIO" -f "$CHAVE"
  fi
  sudo -u "$USUARIO" sh -c "ssh-keyscan -t ed25519 github.com >> /home/$USUARIO/.ssh/known_hosts 2>/dev/null"
  echo
  echo "O repositorio e privado: o servidor precisa de uma chave de leitura."
  echo "No GitHub: repositorio > Settings > Deploy keys > Add deploy key."
  echo "Titulo: servidor central. NAO marque 'Allow write access'. Cole esta chave:"
  echo
  cat "$CHAVE.pub"
  echo
  read -r -p "Depois de adicionar a chave no GitHub, aperte Enter para continuar... " _
  sudo -u "$USUARIO" git clone "$REPO" "$PASTA"
else
  echo "Codigo ja existe em $PASTA (para atualizar, use deploy/atualizar.sh)."
fi

passo "5/9 Banco de dados (PostgreSQL)"
if [ ! -f "$PASTA/.env" ]; then
  SENHA_BD="$(openssl rand -hex 24)"
  if sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$USUARIO'" | grep -q 1; then
    sudo -u postgres psql -qc "ALTER ROLE $USUARIO WITH LOGIN PASSWORD '$SENHA_BD'"
  else
    sudo -u postgres psql -qc "CREATE ROLE $USUARIO WITH LOGIN PASSWORD '$SENHA_BD'"
  fi
  sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$USUARIO'" | grep -q 1 \
    || sudo -u postgres createdb -O "$USUARIO" "$USUARIO"

  # Chave de sessao nova e unica deste servidor (o painel recusa subir com chave curta).
  SEGREDO="$(openssl rand -base64 48 | tr -d '\n=' | tr '+/' '-_')"
  umask 077
  cat > "$PASTA/.env" <<EOF
# Gerado por deploy/instalar.sh em $(date -Iseconds). NUNCA vai para o git.
DEBUG=False
SECRET_KEY=$SEGREDO
ALLOWED_HOSTS=$DOMINIO
HOST=127.0.0.1
PORT=8000
DATABASE_URL=postgres://$USUARIO:$SENHA_BD@127.0.0.1:5432/$USUARIO

# Chaves das integracoes (Meta, YouTube, Google Ads...) entram aqui quando existirem.
# Modelo completo em .env.example.
EOF
  umask 022
  chown "$USUARIO:$USUARIO" "$PASTA/.env"
  chmod 600 "$PASTA/.env"
  echo ".env criado com senha do banco e chave de sessao novas."
else
  echo ".env ja existe: banco e chaves mantidos."
fi

passo "6/9 Dependencias e migracoes"
cd "$PASTA"
sudo -u "$USUARIO" npm ci --omit=dev --no-audit --no-fund
sudo -u "$USUARIO" mkdir -p "$PASTA/media"
sudo -u "$USUARIO" node backend/cli.js migrar

passo "7/9 O painel como servico (systemd)"
cat > /etc/systemd/system/central.service <<EOF
[Unit]
Description=Central de Marketing
After=network.target postgresql.service
Requires=postgresql.service

[Service]
User=$USUARIO
WorkingDirectory=$PASTA
ExecStart=$(command -v node) backend/servidor.js
Restart=always
RestartSec=3
Environment=NODE_ENV=production
# Cada conexao de tempo real e um arquivo aberto; o padrao (1024) ficaria curto.
LimitNOFILE=65536

# Cerca do processo: se o painel for invadido, o estrago fica dentro dela.
# O disco inteiro e so leitura, menos a pasta das artes (a unica em que ele grava).
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$PASTA/media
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
systemctl enable central
systemctl restart central

passo "8/9 nginx e firewall"
# Vale para todos os sites deste nginx (pode ser reescrito a cada rodada):
# a versao do nginx sai dos cabecalhos, e a tela de entrar ganha um freio por
# endereco ANTES de chegar ao Node (o painel tem o seu proprio, por conta).
cat > /etc/nginx/conf.d/central-protecoes.conf <<EOF
server_tokens off;
limit_req_zone \$binary_remote_addr zone=central_entrar:10m rate=30r/m;
limit_req_status 429;
EOF

# So cria na primeira vez: depois, o certbot acrescenta o HTTPS neste arquivo,
# e reescreve-lo apagaria o certificado.
if [ ! -f /etc/nginx/sites-available/central ]; then
cat > /etc/nginx/sites-available/central <<EOF
server {
    listen 80;
    server_name $DOMINIO;

    # Ate 10 imagens de 8 MB por envio (o padrao do nginx, 1 MB, recusaria).
    client_max_body_size 90m;

    location / {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    }

    # A tela de entrar: no maximo 30 pedidos por minuto de cada endereco (gente
    # digitando nunca chega perto; quem testa senhas em massa chega).
    location = /contas/entrar/ {
        limit_req zone=central_entrar burst=20 nodelay;
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
    }

    # Tempo real: sem isto o nginx segura os avisos e a tela so atualiza de minuto em minuto.
    location /eventos/ {
        proxy_pass http://127.0.0.1:8000;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
EOF
fi
ln -sf /etc/nginx/sites-available/central /etc/nginx/sites-enabled/central
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

# Libera as portas do SSH em uso ANTES de ligar o firewall: fechar a porta do
# SSH trancaria voce fora do servidor.
PORTAS_SSH="$(ss -Htlnp | awk '/sshd/ {n=split($4,a,":"); print a[n]}' | sort -u)"
[ -n "$PORTAS_SSH" ] || PORTAS_SSH=22
for porta in $PORTAS_SSH; do
  ufw allow "$porta/tcp" >/dev/null
done
echo "SSH liberado na(s) porta(s): $PORTAS_SSH"
ufw allow 'Nginx Full' >/dev/null
ufw --force enable

passo "9/9 Backup diario do banco e das imagens"
cat > /etc/cron.d/central-backup <<EOF
# Todo dia as 02:30: copia do banco e da pasta media/ em $BACKUPS (14 dias).
30 2 * * * $USUARIO bash $PASTA/deploy/backup.sh >> $BACKUPS/backup.log 2>&1
EOF

echo
echo "Pronto. O painel esta rodando: systemctl status central"
echo
echo "Falta, nesta ordem:"
echo "  1. Apontar o dominio $DOMINIO para o IP deste servidor (registro A no DNS)."
echo "  2. Ligar o HTTPS:  certbot --nginx -d $DOMINIO --redirect"
echo "     (o painel so abre por HTTPS: sem o certificado, ele nao carrega)"
echo "  3. Criar a primeira conta:"
echo "     sudo -u $USUARIO node $PASTA/backend/cli.js criar-superusuario"
echo "  4. (opcional) Estrutura inicial (equipe, rotina da agenda, projetos):"
echo "     sudo -u $USUARIO node $PASTA/backend/cli.js popular-inicial"
echo "  5. Levar os backups de $BACKUPS para FORA deste servidor."
