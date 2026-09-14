# Central de Marketing — Zen Seguros

Painel operacional do setor de marketing de uma corretora de seguros brasileira.
Substitui uma lista manuscrita de demandas e planilhas soltas.

## Contexto do negócio

O time de marketing da Zen Seguros trabalha com estas frentes, e cada uma virou
uma parte do painel:

| Frente | Onde está |
|---|---|
| 21 Live (transmissão ao vivo às 21h) | canal + item recorrente na agenda |
| Trello (quadro de demandas) | app `core`, modelo `Demanda` |
| mLabs (agendamento de posts) | `integracoes/`, alimenta `ItemAgenda` |
| Tráfego pago (Meta e Google Ads) | canal + `Metrica` |
| YouTube, Kwai, Podcast | canais + `Metrica` |
| Agenda semanal | `ItemAgenda` |
| Influenciadores | `Influenciador` |
| Novelinhas (série de vídeos curtos) | `Novelinha` |
| Perfis dos diretores | `PerfilDiretor` |

O CRM de vendas da empresa é separado, feito em Node.js. A central **não** mexe
nele. Leads entram num funil de SDR lá; a ligação entre os dois é um passo
futuro, ainda não implementado.

## Decisões já tomadas — não reabrir sem motivo

- **Django 5.2 LTS.** Escolhido pelo `/admin`, que dá as telas de cadastro de graça,
  e pelos defaults de segurança. FastAPI foi considerado e descartado: o produto é
  CRUD interno, não API pública.
- **SQLite em desenvolvimento, PostgreSQL em produção**, decidido pela variável
  `DATABASE_URL`. Vazia = SQLite.
- **Destino de produção: VPS na Hetzner, região Ashburn (us-east).** A hospedagem
  atual da empresa é HostGator compartilhada, que só oferece Python 3.6 e Django
  até 3.2 — versões sem suporte de segurança. Por isso a mudança.
- **Um nível de acesso só** por enquanto: o time de marketing. Sem perfis
  distintos de permissão.
- **Kwai e 21 Live não têm API** de criador. Esses números são lançados à mão pelo
  `/admin`. É por isso que `Metrica` tem o campo `origem`.

## Estrutura

```
config/          settings, urls, wsgi
core/            o painel: models, admin, views, templates
integracoes/     APIs externas + o comando de coleta diária
static/css/      painel.css — o visual inteiro
templates/       base.html
```

Comandos próprios:

- `python manage.py popular_inicial` — cria responsáveis, rotina semanal fixa,
  projetos e pastas padrão. Idempotente.
- `python manage.py coletar_metricas` — busca números nas APIs configuradas.
  Integração sem credencial no `.env` é pulada, não quebra as outras.

## Convenções deste projeto

- **Tudo em português**: nomes de modelo, campo, view, template e variável. O time
  que vai manter isso é brasileiro e não é de tecnologia. `Demanda`, não `Task`.
- **`verbose_name` em todos os campos**, porque é o que aparece no `/admin` para
  quem cadastra.
- **Nenhum segredo no código.** Chave, token e senha vêm do `.env` via
  `django-environ`. O `.env` não vai para o git.
- **O CSS é um arquivo só** (`static/css/painel.css`), linguagem visual escura
  inspirada no site da OpenAI: fundo preto, tipografia Inter com tracking negativo,
  botões em pílula, superfícies planas sem sombra. Cor só para estado
  (ok/atenção/crítico) e para o indicador de "ao vivo".
- **Sem framework de frontend.** Templates do Django e CSS. Se precisar de
  interatividade, prefira uma solução pequena a trazer React para cá.

## Cuidados

- Renomear campo em `models.py` gera migration que apaga e recria a coluna se não
  for orientada. Confira o arquivo em `core/migrations/` antes de rodar `migrate`.
- Em produção, `DEBUG=False` liga sozinho HTTPS obrigatório, cookies seguros, HSTS
  e anti-clickjacking. Não desative.
- O superusuário de desenvolvimento tem senha fraca, criada com bypass da
  validação. **Trocar antes de qualquer deploy** com `changepassword`.
- Dados de leads em servidor fora do Brasil são transferência internacional sob a
  LGPD. Relevante quando a central encostar no funil de vendas.
