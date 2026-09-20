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
- **Kwai e 21 Live não têm API** de criador. Esses números são lançados à mão.
  É por isso que `Metrica` tem o campo `origem`.

## Acesso e cadastro — decidido em 14/09/2026

Estas três decisões substituem o "um nível de acesso só" que valia antes.

**Dois grupos de usuário**, criados por data migration, não à mão:

- `Marketing` — lê e edita tudo.
- `Diretoria` — só lê. Acompanha números e agenda sem risco de apagar algo.

Superusuário conta como Marketing. A regra de "pode editar" mora num único lugar
(`core/permissoes.py`), exposta aos templates por context processor, para que
botão de editar e de excluir simplesmente não sejam renderizados para quem não
pode. Nunca esconda um botão sem também barrar a view: o template é conveniência,
a view é a segurança.

**Usuários são criados à mão pelo Guilherme** no `/admin`, e ele entrega a senha.
Sem autocadastro, sem convite por e-mail, sem OAuth. É um time pequeno e fechado;
quando isso mudar, a decisão se revisita.

**O cadastro do dia a dia acontece no próprio painel**, não no `/admin`. Cada
modelo ganha `ModelForm` e telas de criar/editar/excluir dentro do painel, com o
mesmo visual do resto. O `/admin` continua existindo como ferramenta do Guilherme
(criar usuário, corrigir dado estranho, inspecionar), mas a equipe não precisa
entrar lá.

Formulário em página própria, não em modal: sem framework de frontend, modal
exigiria JavaScript que não paga o custo. Para não perder o contexto, cada
formulário aceita `?next=` e volta para a tela de origem depois de salvar.

**Um formulário só para todo mundo.** `core/templates/core/formulario.html`
serve qualquer `ModelForm`: a view manda `form`, `titulo`, `subtitulo` e,
na edição, `objeto` + `url_excluir`. Os campos se organizam sozinhos; campo
de texto longo ocupa a linha inteira. `confirmar_exclusao.html` faz o mesmo
para excluir. Modelo novo = um `ModelForm` em `core/forms.py` e três views
curtas — nenhum template novo.

Em `core/forms.py`, nunca `fields = "__all__"`: campo de integração
(`trello_card_id`, `mlabs_post_id`) é coisa de sistema e não deve aparecer
sozinho para quem cadastra. A lista de campos é escrita à mão.

**A demanda tem arte** (`Demanda.imagem`, `ImageField`, exige Pillow). Clicar
no cartão do quadro abre `core:demanda_detalhe`, que mostra a arte grande, o
briefing e a ficha ao lado. Abrir é leitura — a Diretoria também vê. Os
uploads vão para `media/`, que **não** vai para o git, é servida pelo nginx em
produção e precisa de backup próprio: não dá para recriar a partir do código.

## Estrutura

```
config/          settings, urls, wsgi
core/            o painel: models, forms, permissoes, views, templates
integracoes/     APIs externas + o comando de coleta diária
static/css/      painel.css — o visual inteiro
templates/       base.html, registration/login.html
media/           artes enviadas pelo time (fora do git)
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
- **Visual: preto espacial, Open Sans, botões em pílula, superfícies planas sem
  sombra.** `static/css/painel.css` é o arquivo do painel; `static/css/admin-zen.css`
  tema o admin apenas redefinindo as variáveis CSS do Django — nunca reescreva o
  CSS do admin, que muda a cada versão. Cor só para estado (ok / atenção / crítico),
  para o "ao vivo" e para o azul de estrela (`--estrela`), que é brilho e foco,
  nunca texto corrido.
- **O céu de estrelas** (`static/js/estrelas.js`, canvas) tem duas intensidades,
  escolhidas pelo atributo `data-ceu` no `<body>`: `forte` no login, `discreto`
  no painel e no admin. Respeita `prefers-reduced-motion`, pausa com a aba em
  segundo plano e pode ser desligado pelo botão do topo, com a escolha guardada
  por pessoa. As superfícies continuam opacas: estrela aparece na margem e no
  vão, nunca por baixo de texto pequeno — legibilidade ganha de efeito.
- **O login é a frase, não o formulário.** "Aqui é onde as suas ideias / se
  tornam realidade" vem grande e solta sobre o céu; a caixa de entrar fica
  abaixo, pequena. Sem planeta e sem linha de horizonte.
- **A frase usa Big Shoulders Display 800, toda branca** (decidido em 15/09/2026,
  comparando treze famílias). Condensada e alta: o impacto vem do empuxo
  vertical. A profundidade vem da camada borrada atrás do texto, não de sombra.
  O login carrega duas famílias e esse é o teto — cada uma a mais é peso baixado
  em toda visita.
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
