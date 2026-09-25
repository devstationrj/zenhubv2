# Central de Marketing — Zen Seguros

Painel operacional do setor de marketing de uma corretora de seguros brasileira.
Substitui uma lista manuscrita de demandas e planilhas soltas.

## Contexto do negócio

O time de marketing da Zen Seguros trabalha com estas frentes, e cada uma virou
uma parte do painel:

| Frente | Onde está |
|---|---|
| 21 Live (transmissão ao vivo às 21h) | canal + item recorrente na agenda |
| Trello (quadro de demandas) | `src/integracoes/trello.js` busca os cards; ainda não viram `demanda` |
| mLabs (agendamento de posts) | catálogo em `src/integracoes/registro.js`; ainda sem código |
| Tráfego pago (Meta e Google Ads) | canal + `metrica`, busca em `src/integracoes/fontes/` |
| YouTube, Kwai, Podcast | canais + `metrica` |
| Agenda semanal | `itemagenda` |
| Influenciadores | `influenciador` |
| Novelinhas (série de vídeos curtos) | `novelinha` |
| Perfis dos diretores | `perfil` |

O CRM de vendas da empresa é separado, também em Node.js. A central **não** mexe
nele. Leads entram num funil de SDR lá; a ligação entre os dois é um passo
futuro, ainda não implementado.

## Decisões já tomadas — não reabrir sem motivo

- **Node.js (>= 22.13) com Express e Nunjucks. Sem Django.** Decidido em
  25/09/2026, por causa do tempo real: o painel antigo perguntava ao servidor a
  cada 12 segundos o que tinha mudado, e a presença ("fulano está editando")
  dependia de "bater ponto". Agora o servidor empurra a mudança na hora, por
  Server-Sent Events. O `/admin` do Django deixou de existir: tudo que ele fazia
  tem tela própria (Administração, cadastros) ou comando (`cli.js`).
- **SQLite em desenvolvimento, PostgreSQL em produção**, decidido pela variável
  `DATABASE_URL`. Vazia = SQLite (`db.sqlite3`). As tabelas mantêm os nomes de antes
  (`core_demanda`, `auth_user`...): um `db.sqlite3` criado pelo Django é adotado pelo
  `node cli.js migrar` sem perder nada, e as contas antigas continuam entrando (o hash
  PBKDF2 do Django é reconhecido).
- **Destino de produção: VPS na Hetzner, região Ashburn (us-east).** A hospedagem
  atual da empresa é HostGator compartilhada, que não roda Node atual. Por isso a mudança.
- **Um processo só.** A lista de "quem está com qual tela aberta" e as conexões de
  tempo real vivem na memória do processo. Para dois ou mais processos, o passo seguinte
  é propagar `hub.publicar` entre eles (LISTEN/NOTIFY do PostgreSQL); a interface do
  `Hub` não muda. Enquanto for um servidor pequeno, não precisa.
- **Kwai e 21 Live não têm API** de criador. Esses números são lançados à mão.
  É por isso que `metrica` tem o campo `origem`. E um lançamento feito (ou corrigido)
  à mão vira `origem = manual` e **a coleta automática nunca o sobrescreve**.
- **A busca nas APIs roda dentro do servidor**, sozinha: enquanto alguém acompanha os
  Canais (a cada minuto ela confere, e só vai às plataformas se o número tem mais de
  5 minutos) e às 3h da manhã (fechamento do dia). Nunca antes de 30 segundos da
  busca anterior, nem pelo botão "Atualizar agora". Ninguém olhando = nenhuma chamada.

## Acesso e cadastro

**Três níveis**, que são grupos (`auth_group`) criados pela migração, não à mão:

- `Administracao` — faz o trabalho **e** gerencia quem entra: cria conta, troca senha,
  bloqueia acesso.
- `Marketing` — lê e edita o trabalho do dia (demandas, agenda, projetos, métricas).
  Não mexe em conta de ninguém.
- `Diretoria` — só lê. Acompanha números e agenda sem risco de apagar algo.

Superusuário passa por tudo e é a conta de socorro. **Só superusuário mexe na conta de
outro superusuário**: sem isso, um administrador comum trocaria a senha da conta de
socorro e viraria dono de tudo (havia essa brecha no painel antigo).

A regra de "pode editar" mora num único lugar (`src/dominio/permissoes.js`). Botão de
editar e de excluir não é renderizado para quem não pode — **mas nunca esconda um botão
sem também barrar a rota**: o template é conveniência, a rota é a segurança
(`exigirEdicao` / `exigirAdministracao` em `src/web/seguranca.js`).

**Usuários são criados por quem administra**, na tela Administração; a primeira conta
sai de `node cli.js criar-superusuario`. Sem autocadastro, sem convite por e-mail, sem
OAuth. É um time pequeno e fechado; quando isso mudar, a decisão se revisita.

**O cadastro do dia a dia acontece no próprio painel.** Formulário em página própria,
não em modal, e cada um aceita `?next=` e volta para a tela de origem depois de salvar
(só endereço deste site: `caminhoSeguro` em `src/web/rotas.js`).

**Um formulário só para todo mundo.** `templates/paginas/formulario.html` serve
qualquer cadastro: o motor (`src/web/formulario.js`) monta os campos a partir do
descritor do modelo (`src/dominio/modelos.js`) e da definição (`src/web/definicoes.js`).
Modelo novo = uma entrada em `modelos.js`, uma em `definicoes.js` e uma em
`cadastros.js` — nenhuma rota nem template novo. A lista de campos de cada formulário
é escrita à mão: campo de integração (`trello_card_id`, `mlabs_post_id`, `origem`) é
coisa de sistema e não aparece sozinho para quem cadastra.

**Trava de edição.** O formulário carrega a "versão" (o `atualizado_em`) que a pessoa
viu; gravar é um `UPDATE ... WHERE atualizado_em = <versão>` — uma instrução só. Se
outra pessoa gravou no meio, nada muda e a tela mostra o que foi digitado junto com o
aviso.

**A demanda tem arte** (`imagem`). Clicar no cartão abre `demanda_detalhe`: arte grande,
briefing, conversa e ficha. Abrir é leitura — a Diretoria também vê. O upload aceita
PNG/JPEG/GIF/WebP, conferido pelos primeiros bytes (SVG fica de fora de propósito), até
8 MB. Vai para `media/`, que **não** vai para o git e precisa de backup próprio: não dá
para recriar a partir do código. Quem serve é o próprio servidor, só para quem está
logado — não há link público para as artes.

## Estrutura

```
servidor.js             liga o painel (npm start)
cli.js                  comandos de manutenção (migrar, popular-inicial, criar-superusuario...)
src/
  config.js             lê o .env; recusa subir em produção com SECRET_KEY de exemplo
  iniciar.js            liga banco, tempo real, coleta e web (os testes usam a mesma função)
  banco/                SQLite (node:sqlite) e PostgreSQL (pg), esquema, migrações, semente
  dominio/              modelos, validação, repositório, consultas, contas, senhas, permissões
  integracoes/          fontes (Meta, Google Ads, YouTube), Trello, serviço de coleta, agendador
  tempo-real/hub.js     o canal de eventos e a presença
  web/                  app Express, segurança, formulários, uploads, rotas nomeadas
    visoes/             uma rota por assunto (demandas, agenda, administração...)
templates/              base, páginas, blocos (parciais) e erros — Nunjucks
static/                 css, js e imagens
test/                   node:test; `npm test`
media/                  artes enviadas pelo time (fora do git)
```

Comandos: `npm start`, `npm run dev` (reinicia sozinho), `npm test`, `npm run migrar`,
`npm run popular`, `npm run superusuario`, `npm run coletar`.

## Como o tempo real funciona

Cada tela abre uma conexão (`/eventos/?assuntos=agenda,visao`) e o servidor a mantém
aberta. Toda gravação passa por `src/dominio/servicos.js`, que grava e **só então**
avisa quem acompanha aquele assunto — nenhuma rota precisa lembrar de avisar. A tela,
ao ser avisada, pede de novo a própria URL com `?parcial=<bloco>` e troca só aquele
pedaço de HTML (por isso o bloco sempre reflete os filtros da URL). Qualquer página
aceita `?parcial=`; blocos são declarados em `paginaOuBloco` (`src/web/visoes/comum.js`).

Presença ("fulano também está com esta tela aberta") sai da própria conexão: fechou a
aba, caiu a internet, desligou o PC, e a pessoa some do aviso na hora. Só quem pode
editar consta. No nginx, a rota `/eventos/` precisa de `proxy_buffering off` e
`proxy_read_timeout` alto (o servidor já manda `X-Accel-Buffering: no`).

## Convenções deste projeto

- **Tudo em português**: nomes de modelo, campo, rota, template e variável. O time que
  vai manter isso é brasileiro e não é de tecnologia. `demanda`, não `task`.
- **Nenhum segredo no código.** Chave, token e senha vêm do `.env`. O `.env` não vai
  para o git. Mensagem de erro nunca leva URL nem segredo: as chaves de Meta, YouTube e
  Trello vão na URL da API, por isso `src/integracoes/http.js` nunca a põe em mensagem.
- **Nenhum script nem manipulador inline.** A política de segurança (CSP) só aceita
  JavaScript vindo de arquivo. Comportamento de tela vai em `static/js/` com atributos
  `data-*` (ex.: `data-auto-enviar`), não em `onclick=`.
- **Ordenar pelo significado, nunca pelo texto**: prioridade alta → média → baixa, e
  não "media, baixa, alta". Datas vazias vão para o fim.
- **Visual: preto espacial, Rubik, botões em pílula.** `static/css/painel.css` e
  `static/css/area-trabalho.css` são o visual. Cor só para estado (ok / atenção /
  crítico), para o "ao vivo" e para o azul de estrela (`--estrela`), que é brilho e foco,
  nunca texto corrido. A área de trabalho (telas logadas) usa cartões brancos sobre
  azul-noite, com contorno azul nos painéis escuros.
- **O céu de estrelas** (`static/js/estrelas.js`, canvas) só aparece no login, em
  intensidade forte. Respeita `prefers-reduced-motion` e pausa com a aba em segundo plano.
- **O login é a frase, não o formulário.** "Aqui é onde as suas ideias / se tornam
  realidade" vem grande e solta sobre o céu; a caixa de entrar fica abaixo, pequena. Sem
  planeta e sem linha de horizonte. A frase usa Big Shoulders Display 800, toda branca;
  o login carrega duas famílias de fonte e esse é o teto.
- **Sem framework de frontend.** Templates e CSS; JavaScript só onde paga o custo.

## Cuidados

- **Migrações** ficam em `src/banco/migracoes.js`. Nunca edite uma que já rodou em algum
  lugar: acrescente uma nova no fim da lista.
- Em produção (`DEBUG=False`) o servidor liga sozinho HTTPS obrigatório (atrás do nginx,
  com `X-Forwarded-Proto`), cookie `__Host-sessao` seguro, HSTS e anti-clickjacking, e
  **não sobe** com `SECRET_KEY` vazia, curta ou de exemplo. Não desative.
- **Senha de superusuário de desenvolvimento** é fraca e existe no `db.sqlite3` local:
  trocar antes de qualquer deploy (`node cli.js trocar-senha <usuario>`).
- **Testes de PostgreSQL** rodam contra o `pg-mem` (`TESTE_BANCO=pg`), que é um
  simulador: ele não tem o escape de `LIKE`, não desfaz `ROLLBACK` e perde microssegundos.
  O que ele não consegue conferir está marcado nos testes. Antes do primeiro deploy,
  rode a suíte de telas num PostgreSQL de verdade.
- Dados de leads em servidor fora do Brasil são transferência internacional sob a
  LGPD. Relevante quando a central encostar no funil de vendas.
