# Central de Marketing — Zen Seguros

Painel operacional do marketing: agenda semanal, quadro de demandas, projetos e
arquivos, métricas por canal, influenciadores, novelinhas e perfis dos diretores.

**Django 5.2 LTS + SQLite em desenvolvimento, PostgreSQL em produção.**

---

## Rodar na sua máquina

No PowerShell, dentro da pasta do projeto:

```powershell
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt

copy .env.example .env
# abra o .env e troque a SECRET_KEY (o comando abaixo gera uma)
python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"

python manage.py makemigrations
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

Abre em `http://127.0.0.1:8000` — vai pedir login. O cadastro de tudo fica em
`http://127.0.0.1:8000/admin`.

> Se o PowerShell reclamar ao ativar o ambiente, rode uma vez:
> `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

---

## Como o projeto está organizado

```
central-zen/
├── config/               configuração do Django
│   ├── settings.py       ← tudo que muda entre sua máquina e o servidor vem do .env
│   └── urls.py           rotas de nível mais alto
├── core/                 o painel em si
│   ├── models.py         ← as tabelas. Mexeu aqui? makemigrations + migrate
│   ├── admin.py          as telas de cadastro (de graça, a partir dos models)
│   ├── views.py          o que cada tela busca no banco
│   ├── urls.py           os endereços de cada tela
│   └── templates/core/   o HTML de cada tela
├── integracoes/          as APIs externas
│   ├── meta_ads.py       investimento, alcance e leads
│   ├── youtube.py        views e inscritos
│   ├── trello.py         espelho dos cards
│   └── management/commands/coletar_metricas.py   ← a rotina diária
├── static/css/painel.css o visual inteiro
├── templates/base.html   o esqueleto de todas as páginas
└── .env                  suas chaves. NUNCA vai para o git.
```

### Os três arquivos que você mais vai abrir

| Quero… | Abra |
|---|---|
| criar ou mudar um campo | `core/models.py`, depois `makemigrations` + `migrate` |
| mudar o visual | `static/css/painel.css` |
| mudar o que aparece numa tela | `core/templates/core/<tela>.html` |

---

## Ligar as integrações

Cada uma é independente: preencha as chaves no `.env` e ela passa a funcionar.
As que estiverem em branco são simplesmente puladas.

| Integração | O que preencher no `.env` | Onde pegar |
|---|---|---|
| Meta Ads | `META_ADS_TOKEN`, `META_ADS_ACCOUNT_ID` | Business Manager → Configurações → Usuários do sistema |
| YouTube | `YOUTUBE_API_KEY`, `YOUTUBE_CHANNEL_ID` | Google Cloud Console, com a YouTube Data API v3 habilitada |
| Trello | `TRELLO_KEY`, `TRELLO_TOKEN`, `TRELLO_BOARD_ID` | https://trello.com/power-ups/admin |

Testar a coleta a qualquer momento:

```powershell
python manage.py coletar_metricas
```

O Kwai não tem API de criador — esses números continuam sendo lançados à mão
pelo `/admin`, e é por isso que `Metrica` tem o campo `origem`.

---

## Subir no servidor (Hetzner, Ashburn)

Resumo do caminho. Cada passo vira um comando quando chegar a hora:

1. Servidor CX23 com Ubuntu LTS, na região `ash` (menor latência para o Brasil).
2. Firewall liberando só 22, 80 e 443; login por chave SSH, senha desabilitada.
3. PostgreSQL e nginx instalados; o Django roda atrás do Gunicorn.
4. Certificado SSL pelo Let's Encrypt (`certbot`), com renovação automática.
5. No `.env` de produção: `DEBUG=False`, `SECRET_KEY` nova, `ALLOWED_HOSTS` com o
   domínio, e `DATABASE_URL` apontando para o PostgreSQL.
6. `python manage.py collectstatic` e `migrate` a cada deploy.
7. A coleta diária no cron: `0 3 * * * cd /srv/central && .venv/bin/python manage.py coletar_metricas`
8. Backup do banco diário com `pg_dump`, guardado fora do servidor.

**Com `DEBUG=False` o `settings.py` já liga sozinho** HTTPS obrigatório, cookies
seguros, HSTS e proteção contra clickjacking. Não precisa lembrar de nada disso —
mas também não adianta subir com `DEBUG=True`.

---

## Avisos que valem dinheiro

- O `.env` **nunca** entra no git. O `.gitignore` já cuida disso, mas confira antes do primeiro commit.
- `db.sqlite3` é só para desenvolvimento. Em produção, PostgreSQL.
- Renomear um campo em `models.py` gera uma migration que **apaga e recria** a coluna se você não orientar o Django. Renomeando, confira o arquivo gerado em `core/migrations/` antes de rodar `migrate`.
- Dados pessoais de leads em servidor fora do Brasil é transferência internacional: a LGPD permite, mas exige base legal e cláusulas com o provedor.
