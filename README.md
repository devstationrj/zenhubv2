# Zen Plus

O sistema interno de trabalho da Zen. Num lugar só, as equipes organizam a agenda, as demandas e os
projetos, guardam arquivos, conversam, leem os avisos da empresa e acompanham os números de marketing,
vendas e atendimento.

Tudo funciona **em tempo real**: quando alguém move um cartão, manda uma mensagem ou muda um prazo, a
tela dos outros muda na hora, sem recarregar.

- **Tecnologia:** Node.js 22.13 ou mais novo, Express e Nunjucks, com algumas telas em React.
- **Banco:** SQLite na sua máquina, PostgreSQL em produção.
- **Onde roda:** no Render, com deploy automático a cada `git push`.

---

## O que tem dentro

O menu é dividido em cinco grupos. Cada equipe vê só as abas liberadas para ela.

### Operação

| Aba | Para que serve |
|---|---|
| **Visão geral** | A página inicial, com o resumo do trabalho e dos números. |
| **Agenda** | Compromissos e entregas, em três agendas (Pessoal, Da equipe e Conjunta) e três visões (mês, semana e lista). |
| **Demandas** | Quadros no estilo kanban, de cada conta. Cartões com etiquetas, checklist, responsável, prazo, imagens, comentários e histórico. O quadro pode ser compartilhado para leitura ou edição, e aceita importação do Trello. |

### Conteúdo

| Aba | Para que serve |
|---|---|
| **Projetos** | Cada projeto tem a **esteira** (os trabalhos andando pelas etapas, com aprovação), a **pauta** (a lista) e o **fluxo** (as etapas). |
| **Arquivos** | Arquivos e links organizados em pastas. |

### Comunicação

| Aba | Para que serve |
|---|---|
| **Mural** | Os avisos da empresa. Toda conta logada vê, qualquer que seja a equipe. |
| **Chat** | Conversas entre as pessoas, com reações, anexos e o envio de demandas e quadros pela conversa. |

### Audiência

| Aba | Para que serve |
|---|---|
| **Métricas** | Os números por canal: tráfego pago (Meta Ads, Google Ads), YouTube, e o RD Station (Marketing, Comercial e Conversas). Kwai e Podcast são lançados à mão. |
| **Influenciadores** | O cadastro dos influenciadores. |
| **Corporativo** | Os perfis dos diretores. |

### Sistema

| Aba | Para que serve |
|---|---|
| **Equipe** | As pessoas, as equipes e o organograma. |
| **Administração** | Contas, pedidos de acesso, abas de cada equipe, cores e a pesquisa anônima. |
| **Conexões** | Quais integrações estão ligadas e o que falta em cada uma. |

### O que vale no sistema inteiro

- **Tempo real e presença.** Se outra pessoa abre o mesmo registro, aparece "fulano também está com esta
  tela aberta". Se duas editam e uma salva primeiro, a segunda não sobrescreve: a tela mostra o que ela
  digitou e explica o que aconteceu.
- **Notificações.** O sino no topo e, para quem aceitar, avisos do navegador mesmo com a aba fechada.
- **Botão direito do mouse.** Nos cartões, quadros, itens da agenda, trabalhos da esteira, mensagens e
  arquivos, abre um menu com as ações daquele item. Mostra só o que a pessoa pode fazer, e excluir
  sempre pede confirmação.
- **Dia e noite, computador e celular.** As telas acompanham o tema escolhido e o tamanho da tela.

---

## Quem entra e o que vê

- **Pedir acesso.** Quem não tem conta pede na tela de entrar; a Administração aprova e põe a pessoa
  numa equipe. Conta sem equipe não vê nada até entrar em uma.
- **Abas por equipe.** A Administração escolhe as abas e as fontes das Métricas de cada equipe.
- **Entrar com foto.** A tela de entrar lembra quem já entrou naquele navegador. Depois de digitar a
  senha uma vez, a pessoa entra com um clique por **24 horas**; depois a senha é pedida de novo.
  Trocar a senha cancela o atalho na hora, e **Sair desta conta**, na própria tela de entrar, tira a
  conta salva daquele navegador. Em computador compartilhado, lembre que quem abrir o
  navegador dentro desse prazo entra sem senha.
- **Pesquisa anônima.** Um botão na tela de entrar leva a uma pesquisa de clima que não pede login.
  A resposta é gravada sem nome, sem conta e sem data, e o painel de resultados (só da Administração)
  só mostra números com três respostas ou mais no mês.

---

## Rodar na sua máquina

No PowerShell, dentro da pasta do projeto:

```powershell
node --version                 # 22.13 ou mais novo
npm install

copy .env.example .env         # só na primeira vez
npm run migrar                 # cria ou atualiza as tabelas
npm run superusuario           # a primeira conta (pergunta usuário e senha)
npm run popular                # opcional: equipe, projetos, pastas e a rotina da semana

npm run dev                    # http://127.0.0.1:8000, reinicia sozinho ao salvar
```

Sem `DATABASE_URL` no `.env`, o banco é o arquivo `db.sqlite3`, criado sozinho.

### Comandos

| Comando | O que faz |
|---|---|
| `npm start` / `npm run dev` | liga o sistema (o `dev` reinicia a cada arquivo salvo) |
| `npm run migrar` | aplica as mudanças de tabela que faltam |
| `npm run superusuario` | cria uma conta de superusuário |
| `node backend/cli.js trocar-senha <usuario>` | troca a senha de uma conta |
| `npm run popular` | dados iniciais (pode repetir sem medo) |
| `npm run coletar` | busca os números nas plataformas agora |
| `npm run build` | refaz os pacotes React e o CSS do Tailwind (depois de mexer em `frontend/fonte/`) |
| `npm test` | roda todos os testes, sem internet (cerca de 2 minutos) |
| `npm run test:pg` | os mesmos testes num PostgreSQL de verdade (endereço no `.env.teste`) |
| `npm run auditar` | lint, código sem uso e a ligação entre rotas, templates e arquivos estáticos |

Os scripts `scripts/verificar-*.mjs` abrem o Chrome com dados fictícios e conferem uma tela de ponta a
ponta (por exemplo, `node scripts/verificar-menu-contexto.mjs`).

---

## Como o código está organizado

```
central-zen/
├── backend/                o servidor
│   ├── servidor.js         liga o sistema (npm start)
│   ├── cli.js              comandos de manutenção
│   ├── config.js           lê o .env
│   ├── banco/              SQLite e PostgreSQL, esquema e migrações
│   ├── dominio/            as regras: quadros, agenda, contas, permissões, pesquisa…
│   ├── integracoes/        Meta Ads, Google Ads, YouTube, RD Station, Trello e a coleta
│   └── web/                rotas, segurança, formulários, uploads
│       ├── hub.js          o tempo real e a presença
│       └── visoes/         um arquivo por assunto (demandas, agenda, chat…)
├── frontend/               o que o navegador recebe
│   ├── templates/          paginas/ (telas) e parciais/ (blocos), em Nunjucks
│   ├── fonte/              o que o `npm run build` compila: React (.jsx) e Tailwind
│   └── static/             css, js e imagens
├── test/                   os testes
├── scripts/                auditoria, conferências de tela (.mjs) e scripts de servidor (.sh)
├── docs/                   referências e revisões
└── media/                  imagens enviadas pelas pessoas (fora do git)
```

| Quero… | Abra |
|---|---|
| criar ou mudar um campo | `backend/dominio/modelos.js` e uma migração **nova** em `backend/banco/migracoes.js` |
| mudar os campos de um formulário | `backend/web/definicoes.js` |
| mudar o que aparece numa tela | `frontend/templates/paginas/` e `frontend/templates/parciais/` |
| mudar o visual | `frontend/static/css/painel.css` e `frontend/static/css/area-trabalho.css` |
| saber quem pode o quê | `backend/dominio/permissoes.js` e `backend/dominio/configuracao.js` |

A explicação completa de cada parte está em [DOCUMENTACAO.md](DOCUMENTACAO.md); o que foi feito por
último e o que ficou pendente, em [RETOMAR.md](RETOMAR.md).

---

## Integrações

Cada uma é independente: preencha as chaves no `.env` (ou em **Environment**, no Render), reinicie e ela
passa a funcionar. As que ficarem em branco são puladas. A aba **Conexões** mostra a situação de cada uma.

| Integração | O que traz | Chaves |
|---|---|---|
| Meta Ads | investimento e resultados dos anúncios | `META_ADS_TOKEN`, `META_ADS_ACCOUNT_ID` |
| Google Ads | investimento e resultados dos anúncios | `GOOGLE_ADS_CLIENT_ID`, `_CLIENT_SECRET`, `_REFRESH_TOKEN`, `_DEVELOPER_TOKEN`, `_CUSTOMER_ID` |
| YouTube | números do canal | `YOUTUBE_API_KEY`, `YOUTUBE_CHANNEL_ID` |
| RD Station Marketing | conversões e e-mails do mês | `RD_CLIENT_ID`, `RD_CLIENT_SECRET`, `RD_REFRESH_TOKEN` |
| RD Station CRM | o funil de vendas do mês | `RD_CRM_TOKEN` |
| RD Station Conversas | o atendimento: volumes e tempos | `RD_CONVERSAS_TOKEN` |
| Trello | leitura de um quadro pela API | `TRELLO_KEY`, `TRELLO_TOKEN`, `TRELLO_BOARD_ID` |
| Avisos do navegador | notificação com a aba fechada | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |

- **Do RD Station o sistema só lê contagens e tempos.** Nenhum dado de cliente é guardado.
- **Quando os números são buscados:** enquanto alguém acompanha as Métricas e uma vez por dia, às 3h.
  Um número com menos de 5 minutos não é buscado de novo. Ninguém olhando, nenhuma chamada.
- **Número lançado à mão vence a busca automática.** Para voltar ao automático, apague o lançamento.
- **Trazer um quadro do Trello** não precisa de chave: no Trello, exporte o quadro como JSON; em
  **Demandas → Trazer do Trello**, envie o arquivo, confira a prévia e confirme.
- O mLabs aparece em Conexões, mas ainda não tem integração.

---

## Publicar

### Render (onde o sistema roda hoje)

O `render.yaml` descreve tudo: o serviço web, um PostgreSQL 16 e um disco para as imagens.

1. **Cada `git push` publica uma versão nova.** As migrações são aplicadas sozinhas ao subir.
2. Antes disso, o GitHub roda a auditoria e todos os testes, no SQLite e no PostgreSQL
   (`.github/workflows/testes.yml`, aba **Actions**). Para o deploy só sair com os testes verdes, deixe
   o **Auto-Deploy** do serviço em **After CI Checks Pass** (Settings → Build & Deploy).
3. As chaves das integrações ficam em **Environment**, no serviço. Nunca no código.
4. Para criar uma conta ou trocar uma senha, use o **Shell** do serviço:
   `node backend/cli.js criar-superusuario`.

O Render não tem região no Brasil: os dados ficam nos Estados Unidos.

### Servidor próprio no Brasil (preparado, ainda não usado)

Para manter os dados no país, a pasta `scripts/` instala o sistema num servidor Ubuntu 22.04
(o plano é um VPS simples da HostGator):

1. No servidor, como root, copie e rode o instalador com o domínio: `bash instalar.sh central.suaempresa.com.br`.
   Ele instala Node 22, PostgreSQL, nginx e o firewall, cria o banco e o `.env` de produção, baixa o
   código, aplica as migrações, liga o serviço e agenda o backup diário.
2. Aponte o domínio para o IP do servidor e ligue o HTTPS: `certbot --nginx -d central.suaempresa.com.br --redirect`.
   Em produção o sistema só abre por HTTPS.
3. Crie a primeira conta: `sudo -u central node /srv/central/backend/cli.js criar-superusuario`.
4. A cada versão nova: `bash /srv/central/scripts/atualizar.sh` (faz backup, baixa, migra e reinicia).

O `backup.sh` roda todo dia e guarda 14 dias do banco e da pasta `media/` em `/var/backups/central`.
Leve essas cópias para fora do servidor: a hospedagem não faz backup.

---

## Cuidados

- O `.env` **nunca** vai para o git. O `db.sqlite3` é só para desenvolvimento.
- **Não edite uma migração que já foi aplicada.** Mudança de tabela é sempre uma migração nova.
- **Os testes precisam passar no PostgreSQL.** SQL que só existe no SQLite (como `datetime()`) passa
  no `npm test` e quebra em produção. O GitHub confere isso a cada push.
- **Um processo só.** O tempo real e a presença vivem na memória do servidor; para rodar em mais de
  um, veja a nota em `backend/web/hub.js`.
- A pasta `media/` (imagens enviadas) não se recria a partir do código: ela precisa de backup.


## Demonstração pessoal de Chamados

Consulte [docs/DEMO_CHAMADOS.md](docs/DEMO_CHAMADOS.md).
