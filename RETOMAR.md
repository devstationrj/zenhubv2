# Retomar daqui — Central Zen

Última sessão: 15/11/2026 (branch `separa-backend-frontend`, Render em https://central-1xxk.onrender.com).
Este arquivo é o ponto de partida da próxima conversa. Leia junto com `DOCUMENTACAO.md`
(o CLAUDE.md inclui os dois) e `docs/referencia-runrun.md` (a referência de desenho).

### Redefinição de senha pela Administração restaurada (27/11/2026, Codex)

- Pedido expresso: devolver aos administradores a permissão de mudar senhas de outras contas.
  Em **Administração → Pessoas e acessos → ⋯ → Senha**, administradores redefinem contas comuns,
  inclusive de outros administradores; só superusuário redefine outro superusuário.
- A própria conta segue `/contas/senha/`, com confirmação da senha atual. Redefinir outra conta
  encerra todas as sessões e invalida passes antigos; a auditoria registra evento e IDs, sem senha.
- A senha redefinida permite entrar normalmente, sem troca obrigatória. Quem a conhece pode
  entrar como o titular; essa possibilidade faz parte da decisão solicitada. Contas novas
  continuam com senha inicial provisória e troca obrigatória antes de acessar dados.
- Substitui o bloqueio de redefinição administrativa registrado em 25/11 abaixo.
- Validação: **65 testes SQLite** e **48 PostgreSQL simulado** passaram nas áreas de acesso,
  Administração e senhas; ESLint e auditoria de recursos/rotas passaram. A auditoria completa
  parou em dois exports sem uso de `dominio/chamados.js`, mudança alheia a esta tarefa.
  Publicação no Git autorizada em 27/11 somente para esta alteração; as demais mudanças
  do workspace ficam fora do commit.

### Privacidade do chat e dos dados pessoais (25/11/2026, Codex)

- Pedido confirmado: proteger dados pelo **ID da conta autenticada**, sem acesso administrativo
  automático a conteúdo pessoal. Revisão e limites em `docs/seguranca-dados-pessoais.md`.
- Chat/grupos/anexos/referências exigem participação ou compartilhamento, inclusive para
  superusuário. Só o criador gerencia grupo; mensagens só são apagadas pelo autor. Eventos da
  lista usam `chat:<conta>`, sem anunciar atividade privada no canal global.
- SSE revalida sessão/conta/abas/acesso antes da entrega; revogação fecha o canal sem conteúdo.
  Sino/push conferem destinatários e acesso atual. Mídia nega órfãos/pastas desconhecidas;
  mapa de imagens não revela caminhos privados. Logs usam eventos e IDs, sem nomes/conteúdo.
- O bloqueio de redefinição de senha alheia desta revisão foi substituído pela decisão de 27/11
  acima; a troca própria continua pedindo senha atual. Vínculo pessoa/conta
  não é removido/religado pela web, inclusive por formulário concorrente; agenda pessoal legada
  sem conta não é herdada por novo cadastro.
- Migração **0040_senha_inicial_provisoria**: senha inicial administrativa só permite escolher
  senha pessoal diferente ou sair, sem acessar dados; pedido de acesso continua com senha da pessoa.
- Migração **0041** materializa participantes atuais dos grupos entre equipes e preserva saídas;
  inclui `core_conversapessoa.usuario_id`, evitando herança por nova conta na mesma pessoa.
  Alterar equipe não adiciona pessoas ao histórico privado. Novos membros são incluídos pelo criador.
- **Limites:** operadores de banco/disco/backups ainda leem conteúdo; não há E2EE. Senhas antigas
  conhecidas por terceiros precisam ser trocadas pelo titular. Geral e canais de equipe continuam
  corporativos; Arquivos/Projetos corporativos mantêm o alcance administrativo existente.
- Sem commit, push ou deploy. Não foi aplicado schema em banco real. Mudanças anteriores do
  workspace (saída da conta lembrada e retirada das Áreas de trabalho) foram preservadas.
- Validação final: **727 testes na suíte completa SQLite**, build e `npm run auditar` passaram.
  **89 cenários distintos** de privacidade/identidade/chat/mídia no PostgreSQL simulado foram
  validados; o arquivo de chat foi reexecutado com 8/8 após ajustar uma limitação do pg-mem
  com `CREATE TABLE IF NOT EXISTS` ao testar idempotência. PostgreSQL real não foi exercitado
  nesta revisão; o CI existente deve verificá-lo antes do deploy.

### PARA O PRÓXIMO DEPLOY (25/11/2026, Claude): ainda fora do git

**Pronto e testado na máquina, sem commit e sem push.** O usuário pediu para juntar estas atualizações
e subir depois, de uma vez. Quando ele mandar subir: `git add -A` dos arquivos abaixo (menos `.agents/` e
`AGENTS.md`), commit, push e conferir o CI.

1. **Sair desta conta, na tela de entrar.** Com a conta salva (foto + botão Entrar), aparece embaixo o
   botão discreto **Sair desta conta**: tira a conta salva daquele navegador e o passe de 24 horas dela,
   e a tela volta a pedir usuário e senha. Usa a rota que já existia (`POST /contas/entrar/esquecer/`).
   Resolve a pendência de 17/11 ("não há botão para esquecer a conta"). Arquivos:
   `frontend/templates/paginas/entrar.html`, `frontend/static/css/painel.css`,
   `test/contas-lembradas.test.js`. Sem migração.
   - **Premissa assumida**: "sair da conta salva" = esquecer a conta naquele navegador. O "Sair" de dentro
     do sistema continua sem cancelar o passe; se for para cancelar também, é uma linha na rota `sair`.
2. **Áreas de trabalho retiradas do código**, para refazer com uma biblioteca pronta (a escolher com o
   usuário). Detalhes em DOCUMENTACAO.md, "Áreas de trabalho: retiradas em 25/11/2026".
   - **Apagados**: `backend/dominio/areas-trabalho.js`, `planilhas.js`, `xlsx.js`, `modelos-planilha.js`,
     `backend/web/visoes/areas-trabalho.js`, `frontend/static/css/areas.css`, `frontend/static/js/areas.js`,
     `paginas/area_trabalho.html`, `areas_trabalho.html`, `importar_planilha.html`,
     `parciais/_area_trabalho.html`, `_areas_trabalho.html`, `_modelos_area.html`,
     `scripts/verificar-areas-trabalho.mjs`, `test/areas-trabalho.test.js`, `test/planilhas.test.js`.
   - **Alterados**: `dominio/configuracao.js` (a aba saiu do catálogo), `web/acesso-abas.js`, `web/app.js`,
     `web/rotas.js`, `web/uploads.js`, `web/visoes/eventos.js`, `base.html`, `parciais/_navegacao.html`,
     README, DOCUMENTACAO.
   - **Premissa assumida**: as tabelas `core_areatrabalho` e `core_basearea` e as planilhas já importadas
     **ficam no banco** (sem migração). Apagar os dados é uma migração nova, só se o usuário pedir.
   - **No deploy**: `/areas-de-trabalho/` passa a responder 404 e a aba some do menu da Administração.
   - **A decidir antes de refazer**: qual biblioteca (tabela/planilha e gráficos) e se as bases antigas
     serão reaproveitadas.

### Plano de saúde fora da pesquisa anônima (24/11/2026, Claude)

- Pedido: "retire da pesquisa anônima tudo relacionado do plano de saúde". Saíram a pergunta e as
  observações (formulário e ilha React), a conquista "Bem cuidado", a pizza e a lista de observações do
  painel e a coluna `plano` do CSV. Detalhes em DOCUMENTACAO.md, "Pesquisa anônima".
- **Premissa assumida**: as respostas antigas **não foram apagadas**. As colunas `plano` e `plano_obs`
  ficam em `core_respostapesquisa` (sem migração); resposta nova grava `plano` vazio e `plano_obs` nulo.
  Apagar as colunas é uma migração nova, só se o usuário pedir.
- **Alterados**: `backend/dominio/pesquisa.js`, `backend/web/visoes/pesquisa.js`, `frontend/fonte/pesquisa.jsx`
  (+ `static/js/pesquisa-react.js`), `paginas/pesquisa.html`, `paginas/pesquisa_resultados.html`,
  `pesquisa.css`, `area-trabalho.css`, `test/pesquisa.test.js`, `scripts/verificar-pesquisa.mjs`.

### Botão direito na lista de quadros, na esteira, no chat e nos arquivos (20/11/2026, Claude)

- Pedido: "agora vamos continuar com o botão direito"; o usuário escolheu as quatro áreas de uma vez.
  Detalhes em DOCUMENTACAO.md, "Botão direito do mouse" > "Nas outras áreas". Sem migração.
- **Uma rota nova**: `cor_quadro` (`POST /demandas/<id>/cor/`, só o dono). O resto usa rotas que já existiam.
- **Arquivos novos**: `frontend/static/js/menu-areas.js` (esteira e arquivos), `frontend/static/js/menu-chat.js`,
  `test/menu-areas.test.js`. **Alterados**: `menu-quadro.js`, `menu-contexto.js` (opção com emoji),
  `painel.css`, `base.html`, `_quadros.html`, `_cartao_trabalho.html`, `_arquivos.html`, `_chat_lista.html`,
  `_chat_mensagens.html`, `backend/web/rotas.js`, `backend/web/visoes/demandas.js`,
  `backend/dominio/quadros.js`, `scripts/verificar-menu-contexto.mjs`.
- **Premissas assumidas**: "Sair do quadro" pergunta com a janela do navegador (não há página de
  confirmação para sair); no chat, botão direito com texto selecionado deixa o menu do navegador;
  "Enviar no chat" só aparece no quadro se a aba Chat está liberada para a pessoa.
- **Ficou de fora** (não pedido): botão direito no Mural, na Pauta (lista) dos projetos, nas etapas do
  fluxo e na Administração.
- O commit de 19/11 (`884da46`, login com foto + botão direito no quadro e na agenda) e o `6c04096`
  (teste sem `datetime()`, que derrubava o CI no PostgreSQL) **já estão no GitHub, com o CI verde**.

### Botão direito no quadro das Demandas (18/11/2026, Claude)

- Pedido: "agora vamos trabalhar com o botão direito". Os provedores que faltavam desde 15/11 entraram:
  cartão (abrir, nova aba, editar, concluir/reabrir, mover para cada lista, arquivar, excluir…) e coluna
  (adicionar cartão + as opções do ⋯). Detalhes em DOCUMENTACAO.md, "Botão direito do mouse". Sem migração.
- Em seguida, a pedido: **trocar a cor** (fileira de bolinhas, com as cores da paleta) e **duplicar** o
  cartão, pelo mesmo menu. Duas rotas novas, `cor_cartao` e `duplicar_cartao` (`visoes/cartoes.js`).
  Editar e apagar já estavam no menu ("Editar" e "Excluir…", que pede confirmação).
- **Vai junto no próximo deploy** (ainda fora do git): `frontend/static/js/menu-quadro.js`,
  `frontend/static/js/menu-contexto.js`, `frontend/static/css/painel.css`,
  `frontend/templates/parciais/_quadro.html`, `frontend/templates/paginas/quadro.html`,
  `frontend/templates/base.html`, `backend/web/rotas.js`, `backend/web/visoes/cartoes.js`,
  `backend/web/visoes/demandas.js`, `scripts/verificar-menu-contexto.mjs`, `test/acoes-inline.test.js`.
- **O mesmo menu na Agenda** (pedido seguinte): `menu-agenda.js`, o macro `parciais/_agenda_menu.html` nas
  três visões e as rotas `duplicar_item_agenda` e `tipo_item_agenda` (`visoes/agenda.js`). Como o item da
  agenda não tem cor própria (a cor é a do tipo), a fileira de bolinhas troca o **tipo**. Arquivos a mais
  para o deploy: `frontend/static/js/menu-agenda.js`, `frontend/templates/parciais/_agenda_menu.html`,
  `_agenda_mes.html`, `_agenda_semana.html`, `_agenda_lista.html`, `paginas/agenda.html`,
  `backend/web/visoes/agenda.js`, `test/menu-agenda.test.js`. **A confirmar com o usuário**: se ele queria
  uma cor livre por item (seria coluna nova, com migração).
- **Premissa da cópia**: leva conteúdo e checklist (desmarcado); não leva imagens, comentários, histórico
  nem responsável, e nasce aberta logo abaixo do original.
- **Premissas assumidas**: "Mover para" põe o cartão no fim da lista escolhida; excluir sempre passa pela
  confirmação; não há "Enviar no chat" no menu do cartão (continua no cartão aberto).
- **Próximos candidatos** (não pedidos): botão direito no quadro da grade de Demandas, no item da agenda
  e no trabalho da esteira.
- O usuário decidiu em 18/11/2026 **deixar o CI rodar o PostgreSQL** antes de subir (o `npm run test:pg`
  local continua recusando a senha do usuário `central`). Conferir no Render: Auto-Deploy "After CI Checks Pass".

### PARA O PRÓXIMO DEPLOY: entrar com foto e sem senha por 24 horas (17/11/2026, Claude)

**Pronto e testado no servidor local, ainda fora do git.** O usuário pediu em 18/11/2026 que fique
registrado como atualização do próximo deploy: entra junto na próxima subida, não sobe sozinho.

- **O que é**: a tela de entrar lembra, **por navegador**, quem já entrou ali. A parte branca mostra a
  foto, o nome embaixo e **um botão Entrar só** (menor, retângulo de cantos arredondados, sem contorno);
  a parte preta continua com a frase. Outras contas lembradas ficam em miniatura embaixo, para trocar.
- **Passe de 24 horas**: quem digitou a senha num navegador entra com um clique pelas 24 horas seguintes;
  depois a senha volta a ser pedida, entre o nome e o botão. Trocar a senha derruba o passe; "Sair" não.
- **Escondido a pedido**: com a pessoa escolhida somem os textos de ajuda, "Pedir acesso" e os links
  "Entrar com outra conta" e "Esquecer neste navegador". Continuam valendo sem link na tela:
  `/contas/entrar/?conta=outra` e `POST /contas/entrar/esquecer/`.
- Detalhes em DOCUMENTACAO.md, "Quem já entrou neste navegador". **Sem migração e sem variável nova.**
- **Premissas assumidas**: as 24 horas contam da última senha digitada (o clique não renova); vale para
  toda conta, inclusive superusuário; a sessão de quem não clica em Sair continua durando o de sempre.
- **No deploy**: commitar os arquivos abaixo e subir. No Render os cookies passam a se chamar
  `__Host-lembradas` e `__Host-passes` (HTTPS); ninguém aparece lembrado até entrar com a senha uma vez.
  Arquivos: `backend/dominio/contas.js`, `backend/web/rotas.js`, `backend/web/seguranca.js`,
  `backend/web/visoes/contas.js`, `frontend/fonte/login.jsx`, `frontend/static/js/login-react.js`,
  `frontend/static/css/painel.css`, `frontend/templates/paginas/entrar.html`,
  `test/contas-lembradas.test.js`, DOCUMENTACAO.md e RETOMAR.md.
- **A decidir antes ou depois de subir**: num computador compartilhado, quem senta depois entra como a
  pessoa por até 24 horas e não há botão para esquecer a conta. Opções: um link discreto "Não é você?",
  ou "Sair" passar a cancelar o passe.
- Validação: 718 testes SQLite (nove desta tela), auditoria limpa, clique real e capturas no Chrome
  headless (uma e três pessoas, passe vencido, celular). Falta `npm run test:pg` antes de subir.

### Áreas de trabalho em desenvolvimento: só a Administração vê (16/11/2026, Claude)

- Pedido: "coloque a aba em desenvolvimento, precisa de muita atenção, oculte para todos e somente para
  administradores". Feito sem migração: sem a chave `aba_areas_visivel`, a aba já nasce trancada no Render.
- Para devolver à equipe: superusuário → Administração → Abas em desenvolvimento → liberar "Áreas de trabalho".
- **A fazer antes de liberar** (o que o usuário apontou): revisar a experiência de importar e conferir a
  planilha real do Comercial; decidir se os modelos em branco ficam; edição de dados dentro do painel.

### Pesquisa anônima: todas as perguntas obrigatórias (16/11/2026, Claude)

- Pedido: "deixe todas as perguntas da pesquisa anônima obrigatórias". As perguntas abertas passaram a
  ser exigidas no servidor, no formulário sem JavaScript e na ilha React.
- Pergunta nova na última etapa: "Existe algo no setor ou na empresa que atrapalhe o seu desempenho?"
  (`obstaculos`, migração **0039_obstaculos_na_pesquisa**; a redação do pedido foi só ajustada na gramática).
  Também obrigatória; aparece nos resultados com as outras, embaralhada e sem notas ao lado.
- **Premissa assumida**: "Observações sobre o plano de saúde" continua opcional (é um campo de observação,
  não uma pergunta). Se for para exigir também, é tirar a exceção `plano_obs` em `validar` e o `opcional`
  no template e no `.jsx`.

### Áreas de trabalho: qualquer planilha, gráficos e modelos (16/11/2026, Claude)

- Print do usuário: "Cada coluna precisa de um título com até 100 caracteres" ao importar "Outubro".
  A planilha dele (`Comercial Interno - Outubro _2026.csv`) tem um título solto na primeira linha e duas
  colunas sem nome. Agora entra: a leitura arruma e a prévia avisa o que mudou. Também entra **.xlsx**
  (leitor próprio em `dominio/xlsx.js`), TSV e TXT, até 5 MB. Conferido com as duas planilhas reais da
  pasta Downloads (o CSV de outubro e `Controle_Estrategico_Gastos_Marketing.xlsx`), só leitura.
- **Sem dados de exemplo** (correção do mesmo dia): o usuário importou o CSV de um modelo, viu vendedores
  fictícios (Ana, Diego, Carla, Bruno) e pediu "somente os dados da planilha". Os modelos viraram só os
  títulos das colunas ("Baixar modelo em branco") e "Usar este modelo" foi retirado. Se alguma base
  "Modelo · …" foi criada no Render antes disso, apaga-se em Excluir esta base.
- Cinco **modelos em branco**, **tipo de gráfico** (linha, pizza, barras, só tabela),
  **gráficos prontos** por base e **Baixar CSV** de cada base. Detalhes em DOCUMENTACAO.md,
  "Qualquer planilha, gráficos e modelos". Sem migração.
- **Limites assumidos**: `.xls` antigo e `.ods` pedem "Salvar como"; de um `.xlsx` com várias abas entra a
  primeira com dados; não há edição de célula no painel (baixa-se o CSV, altera-se e importa-se).
- Validação: 19 testes da área (6 novos), suíte inteira e auditoria; `scripts/verificar-areas-trabalho.mjs`
  com 28 capturas.
- `salvar.ps1` saiu da raiz (ninguém o usava; os commits são feitos pelas sessões).

### Pastas enxutas (16/11/2026, Claude)

- Pedido: o mínimo de pastas, cada coisa no seu contexto, sem quebrar a operação. Oito pastas a menos;
  só endereço de arquivo mudou (nenhuma rota, URL, tabela ou comando). Mapa em DOCUMENTACAO.md, "Estrutura".
- `backend/tempo-real/hub.js` → `backend/web/hub.js`; `integracoes/fontes/` achatada (`fontes.js` é a
  lista); fotos da equipe ao lado do `equipe.json`; `frontend/react/` + `frontend/tailwind/` →
  `frontend/fonte/` (`tailwind.mjs`); `templates/erros/` e `templates/contas/` → `templates/paginas/`;
  `test/integracoes/` → `test/`; `docs/pesquisa-anonima/` → arquivos soltos em `docs/`.
- Segunda rodada (usuário autorizou): `.next/` e `.venv/` apagadas; `deploy/*.sh` → `scripts/`. Raiz com
  cinco pastas do projeto: `backend`, `frontend`, `test`, `scripts`, `docs` (+ `media/` e `node_modules/`).
- **Ficaram de propósito**: `static/css|js|img` (URLs públicas), `web/visoes/`, `dominio/`, `banco/`.
- **Se existir VPS já instalada**: o cron `/etc/cron.d/central-backup` aponta para `deploy/backup.sh`;
  trocar para `scripts/backup.sh`. O Render não é afetado.
- Validação: **692 testes** SQLite e auditoria limpa. Commitado junto com a lista compacta da
  Administração e com as Áreas de trabalho, a pedido do usuário.

### Lista de usuários compacta na Administração (12/11/2026, Codex)

- Referência: tabela enviada pelo usuário, com busca, situação, tamanho de página e navegação.
  Foto à esquerda do nome (ou iniciais), perfil, setor, e-mail, registro e opções compactas.
  Vários setores aparecem como primeiro setor + menu dos restantes. Sem matrícula inventada.
- Filtros GET `q`, `situacao`, `por_pagina`, `pagina`, restritos à lista Pessoas e acessos;
  padrão Todos e seis por página (também 10/20/50). Busca ignora acentos/caixa e inclui login,
  e-mail, área, perfil e equipe. Paginação após filtrar, sem repetir membros de várias equipes.
  Editar, senha, bloquear e excluir aceitam `next` seguro para manter filtros ao voltar.
- Permissões existentes preservadas, inclusive superusuário e a própria conta. Sem migração.
- Validação: **692 testes** da suíte completa aprovados; **12 testes** da lista também no
  pg-mem e auditoria limpa. `scripts/verificar-administracao.mjs` conferiu busca, filtros,
  paginação, foto à esquerda, permissões e cancelamento da exclusão em **14 capturas**,
  larguras 360/390/1024/1440 px, Dia/Noite, sem overflow da página ou erros JavaScript.

### Escrever direto, Enter em todas as ações e o gancho do botão direito (15/11/2026, Claude)

- Pedido dos usuários: "+ Adicionar cartão" já abre escrevendo, Enter salva e deixa pronto para o
  próximo. Feito para todos os formulários inline (cartão, nova lista, comentário, checklist) em
  `static/js/acoes-inline.js` (`data-envio-vivo`); detalhes em DOCUMENTACAO.md ("Escrever direto na tela").
- `static/js/menu-contexto.js` é o **gancho do botão direito**, sem ações ainda: cartão e coluna do
  quadro levam `data-menu-contexto`; sem provedor registrado o menu do navegador continua. **Próximo
  passo**: registrar os provedores (`window.ZenMenu.registrar`) com as ações do cartão e da lista.
- Limpeza de pastas: sobras do Django (`config/`, `core/`, `integracoes/`, `.venv/`) apagadas da
  máquina; `.taste-skill/`, `.impeccable/` e `claude/` no `.gitignore`; estrutura documentada.
- **16/11/2026, os outros três pedidos, autorizados pelo Guilherme e subidos direto**: quadro novo
  entra no fim (os sem posição salva ordenam por `criado_em`); demanda sem descrição não mostra o
  painel, só "+ Adicionar descrição" para quem edita; a demanda criada pelo "+ Demanda" da coluna
  não mostra o seletor de lista (campo `fixo` do motor de formulários, novo). Testes em
  `test/acoes-inline.test.js`.
- Sem migração. `npm test` inteiro + lint + auditoria antes do push.

### Sete perguntas abertas na pesquisa anônima (12/11/2026, Codex)

- Ajuste posterior: removidos os blocos **Anônima** e **Temporária** do topo a pedido do usuário,
  porque pareciam clicáveis. O formulário começa diretamente abaixo do título; CSS dos blocos retirado.
- Estrelas da pesquisa azuis, seguindo `--accent` nos dois temas (avaliações, fases e conclusão).
- Perguntas encaixadas nas três fases existentes: **Ponto de partida** (sentimento pela empresa e
  melhorias recentes), **Equipe** (ambiente de trabalho, liderança do setor e corporativa) e
  **Mensagem final** (melhorias gerais e pontos fortes a intensificar). Respostas abertas opcionais
  de até 1.500 caracteres, no React e no formulário sem JavaScript; notas e plano preservados.
- Migração **0038_percepcoes_da_pesquisa**: seis colunas de texto nulas. A pergunta de melhorias
  gerais reutiliza `comentario`, preservando o histórico. Resultados da Administração mostram relatos
  por pergunta, cada conjunto embaralhado independentemente, sem associação a notas e só após três
  respostas no mês. CSV continua sem relatos; nenhum identificador foi acrescentado.
- Validação: **23 testes** de pesquisa/banco, **10 da pesquisa no pg-mem**, **7 de React**,
  build e auditoria aprovados. `scripts/verificar-pesquisa.mjs` conferiu preenchimento/envio real,
  volta entre fases, sete textos preservados, resultados e HTML escapado em **15 capturas** de
  360/1440 px, Dia/Noite, sem overflow ou exceções JavaScript.
- **0035–0038 aplicadas no SQLite local**, com contagens anteriores preservadas e integridade OK.
  Backup consistente: `C:\Users\guilh\AppData\Local\Temp\central-zen-antes-perguntas-pesquisa-2026-11-12-a393f065-a524-40a5-8139-51f045f97849.sqlite3`.
  As migrações também são aplicadas pelo fluxo normal de inicialização.
- Commit e push autorizados pelo usuário em 12/11/2026. Conferência antes do envio: **680 testes**
  da suíte completa passaram e auditoria limpa. `npm run test:pg` foi executado, mas o PostgreSQL
  local recusou a autenticação (`auth_failed`); a verificação no PostgreSQL 16 continua no CI.

### Segurança do site (11/11/2026, Claude)

- Revisão completa (site no ar, sessão, CSRF, SQL, HTML, uploads e um subagente percorrendo todas as
  rotas). Seis correções, todas com teste; detalhes em DOCUMENTACAO.md, "Revisão de segurança de
  11/11/2026". A mais séria: **o Marketing editava, desativava e excluía colegas** pelo cadastro
  genérico de pessoas (só por URL direta; nenhuma tela levava lá). Agora só Administração.
- Mudança visível: projetos, arquivos e trabalhos não mostram mais o aviso "Fulano criou X" no canto
  da tela dos colegas (a tela continua atualizando sozinha).
- **Falta (usuário)**: confirmar num log `[acesso]` do Render que o IP é o de quem acessa.
- Sem migração.

### Revisão do projeto e CI (11/11/2026, Claude)

- Revisão com a skill `project-review` (instalada em `.claude/skills/`, fora do git). Corrigido:
  a pesquisa barrava a sexta resposta por hora do mesmo Wi-Fi (limite 5 → 60) e o teste das
  migrações não tinha a 0036/0037 (a suíte estava vermelha no git).
- **CI ligado** (`.github/workflows/testes.yml`): auditoria + testes no SQLite e a suíte inteira num
  PostgreSQL 16 de verdade a cada push. Primeira execução verde nos dois.
- **Falta (usuário)**: no Render, Settings → Auto-Deploy → "After CI Checks Pass", para não publicar
  com teste quebrado; conferir os backups do banco e do disco no painel.
- Ainda abertos da revisão: juntar o branch no `master`, limpar este arquivo, decidir hospedagem/LGPD.
- Próximo pedido: **segurança do site**.

### Pesquisa anônima no login (10/11/2026, Claude)

- **11/11/2026**: **Ocultar/Mostrar pesquisa** na Administração (e no painel de resultados); oculta, o
  botão some do login e `/pesquisa/` não grava. Sem migração (chave em `core_configuracao`). Subido direto.
- **11/11/2026**: plano de saúde só com "Quero participar" / "Não quero participar" + observações
  (migração **0037**); fases em esteira (não pula para a frente); XP e nível retirados. Subido direto.

- Botão **Pesquisa anônima** no canto superior direito do login e do pedido de acesso → `/pesquisa/`,
  pública, em jeito de jogo (ilha React `pesquisa.jsx`). Resultados em `/pesquisa/resultados/`, só
  Administração, com link no topo das Métricas. Detalhes em DOCUMENTACAO.md ("Pesquisa anônima").
- **Decisão tomada sem perguntar** (pedido de rapidez): o painel é uma página própria ligada às Métricas,
  não mais uma opção do seletor `?fonte=`.
- Migração **0036_pesquisa_anonima** (`core_respostapesquisa`, sem nada que identifique); roda sozinha ao subir.
- Testes: `test/pesquisa.test.js` (5, também no pg-mem). Sem commit/push.

### Correção: Evento é tipo da demanda (10/11/2026, Codex)

- Usuário esclareceu que **Evento deve ser um tipo da demanda**, disponível ao modificar o
  cartão. Campo **Tipo da demanda** na criação/edição, com Geral, Gravação, Live, Publicação,
  Reunião, Edição, Entrega e Evento; o valor aparece na ficha e no card do quadro.
- Migração **0035_tipo_da_demanda** acrescenta `core_cartao.tipo_demanda`, padrão `geral`.
  `core_cartao.tipo` continua sendo demanda/anotação/separador, preservando prazo, prioridade,
  conclusão, contagens e permissões. Formulários antigos sem o campo preservam a classificação.
- Nenhum filtro Evento foi adicionado aos dashboards.

### Áreas de trabalho, Evento, cores e vídeos (10/11/2026, Codex)

- Usuário confirmou **CSV exportado do Excel/Google Planilhas**. Nova aba **Áreas de trabalho**,
  por equipe, com criar/editar/excluir, prévia e confirmação do CSV e dashboards com filtros,
  soma/contagem/média, agrupamento e gráficos interativos existentes. Cada importação é uma base
  separada, sem sobrescrever dados anteriores; conteúdo repetido não duplica. CSV até 2 MB,
  10.000 linhas, 50 colunas, com tratamento de aspas, acentos e quebras Windows.
- Migração **0034_areas_de_trabalho**, sem alterar dados antigos. Aplica na inicialização normal.
  **Aplicada no SQLite local**, com contagens das oito tabelas principais preservadas,
  `integrity_check = ok` e `foreign_key_check` vazio. Backup consistente em
  `C:\Users\guilh\AppData\Local\Temp\central-zen-antes-areas-2026-11-10-fd0d9643-1615-4226-874b-dad928a382eb.sqlite3`.
  Implementação em `dominio/areas-trabalho.js`, `dominio/planilhas.js`, visão/templates próprios.
  Administração vê tudo; membros só sua equipe; Diretoria só lê. Abas e SSE protegidos.
- **Evento** no tipo da Agenda (o seletor do print); cor das **Demandas** disponível no formulário
  e visível no card e na ficha. Corrigido carregamento da paleta nos formulários de Demandas.
- Galerias de demandas e agenda aceitam MP4/MOV/WebM até **40 MB**, em fluxo, até dez anexos mistos.
  Player, download, validação de formato, remoção e permissões; somente imagens viram capa.
- `construir.mjs` organizado: compila antes de publicar, arquivos substituídos por rename;
  sintaxe inválida preserva bundles anteriores. Gráficos protegidos contra dados vazios e textos
  grandes, layout por largura do cartão, gradientes únicos e suporte a decimais.
- Alterações prévias dos gráficos preservadas. Sem commit/push/deploy nesta rodada.
- Validação: suíte completa com **650 testes SQLite**, mais um novo teste de SSE/exclusões
  executado depois (**651 casos distintos**); **41 casos em PostgreSQL simulado (pg-mem)**.
  Build em dia; auditoria limpa (100 módulos, 92 templates, 38 assets). No Windows, Knip
  precisou de `KNIP_DISABLE_RAW_TRANSFER=1`: o modo experimental tentava reservar 6 GiB.
  Esbuild e Chrome precisaram rodar fora do sandbox por restrições de leitura/CDP.
- QA real em `node scripts/verificar-areas-trabalho.mjs`: **22 capturas**, 360/390/1440 nos
  dois temas, CSV e confirmação pela interface, somas decimais, filtros, legenda e teclado,
  exclusão por outra sessão, cores, Evento e upload/reprodução de WebM real. Capturas em
  `C:\Users\guilh\AppData\Local\Temp\central-areas-visual-pmq6ik\imagens`.
  Sem exceções JavaScript ou overflow horizontal da página. Nenhuma planilha real importada.

### Gráficos interativos nas Métricas: montanha e pizza em React (10/11/2026, Claude)

- Pedido: "atualizar os dashboards para ficarem interativos (os de integração primeiro)", com montanha e
  pizza, pegando ideias de um `StatsCard` em React com framer-motion (cartão que sobe no hover, ícone,
  variação). Depois: **dashboards personalizados por setor** (próximo passo, ainda não começado).
- Nova ilha `frontend/fonte/graficos.jsx` → `static/js/graficos-react.js` (no `PACOTES` do
  `construir.mjs`). Sem framer-motion: o movimento é CSS + `requestAnimationFrame`, para não pesar.
  Gráfico novo: `pizza()` em `backend/web/graficos.js` e o macro `parciais/_pizza.html`. Detalhes em
  DOCUMENTACAO.md ("Os gráficos são interativos, em React"). Sem migração.
- Pizzas aplicadas: CRM (origem, valor vendido por atendente), Conversas (por canal, origem dos contatos
  novos) e Anúncios (investimento e leads por plataforma no mês). "Por assunto" do Conversas continua em
  barras (muitas categorias, nomes longos).
- O antigo `frontend/static/js/graficos.js` foi apagado (a ilha React faz o que ele fazia).
- **Pendente**: conferir no navegador com dados reais (a conferência foi com dados de exemplo) e rodar
  o `npm test` inteiro na máquina do Guilherme (no ambiente do Claude o esbuild instalado é o do Windows,
  então só o `test/react.test.js` "pacote em dia" não roda lá; os testes de Métricas, Visão geral,
  canais, Conversas, CRM e alcance passaram).
  O pacote foi gerado fora da máquina com as mesmas versões do `package-lock` (React 19.3.0, esbuild
  0.28.2); se `test/react.test.js` acusar pacote velho, `npm run build` resolve.
- Nada foi commitado: o push no `separa-backend-frontend` tira o Render do ar por 1–2 min.

### A equipe Marketing edita o Mural (10/11/2026, Claude)

- Pedido: "libera a edição do mural para toda equipe do marketing". Caixa **esta equipe edita o Mural**
  no formulário da equipe (migração **0033_equipe_edita_mural**, `core_equipe.edita_mural`), que já
  marca a equipe Marketing. Os membros publicam, editam, excluem e fixam qualquer aviso.
- **Premissas assumidas**: "edição" inclui mexer nos avisos dos outros e fixar (tudo o que quem
  administra faz no Mural); vale para qualquer membro da equipe, seja qual for o nível da conta.
- Aplicada no SQLite local (lá não há equipe Marketing; backup em
  `central-zen-backups/db-antes-equipe-edita-mural-*.sqlite3`). No Render roda sozinha ao subir e
  marca a Marketing de lá.

### O nome passa a ser Zen Plus (09/11/2026, Claude)

- Todo texto que se lê diz **Zen Plus** (no masculino: "no Zen Plus"). Ficaram com o nome antigo as
  chaves internas (`central-zen:*` no navegador, `window.centralZenSom`), a pasta, o endereço do
  Render e os dados do banco (um projeto "Central Zen" já criado se renomeia na tela).
- Um **servidor MCP** (assistentes de IA, feito com as skills de MCP baixadas) chegou a ser construído
  e foi **descartado pelo usuário**: não faz sentido no sistema. Nada dele foi para o git; a migração
  `0033_chaves_mcp` foi desfeita no SQLite local (backup em
  `central-zen-backups/db-antes-descartar-mcp-*.sqlite3`). O número 0033 ficou com a equipe que edita o Mural.

### Todas as métricas do RD Conversas (06/11/2026, Claude)

- Pedido: "pode ligar, quero todas as métricas". Ligado localmente (o `node --watch` recarregou o `.env`
  ao salvar o módulo). A API de análise tem só quatro endpoints, já lidos; o resto veio do relatório v4
  (linha por conversa, só somada): bloco **O mês em detalhes** nas Métricas — abertas/encerradas,
  transferidas, mensagens, só chatbot, recusadas, por canal e por assunto (tabulação). Atendentes com
  espera média. Uma busca completa leva ~35 s na primeira vez (fichas + páginas), depois o cache de 5 min.
- **Falta no Render**: `RD_CONVERSAS_TOKEN` em Environment.
- A tela continuava "ainda não ligada" no local: `process.loadEnvFile` não sobrescreve variável que já
  existe, e o filho do `node --watch` herdava do pai um `RD_CONVERSAS_TOKEN` vazio. `carregarEnv`
  (`config.js`) agora preenche as variáveis **vazias** com o `.env` (as com valor ficam).

### Chave do RD Conversas (06/11/2026, Claude)

- O usuário mandou a chave do RD Conversas: gravada em `RD_CONVERSAS_TOKEN` no `.env` local (fora do
  git). **Falta**: reiniciar o `npm run dev` para carregá-la e colar a mesma variável em Environment no
  Render. Conferida contra a API: totais, setores e atendentes do mês chegam.
- Corrigido: `/v2/employees` responde array com `_id`, e o código esperava `{ employees: [{ id }] }` —
  as tabelas por setor e por atendente vinham vazias. Sem migração.

### Instruções das abas em pílulas (06/11/2026, Claude)

- Pedido: todas as instruções das abas minimalistas e chamativas ("está quebrado demais", print da
  Administração). Estilo único "A DICA" no `painel.css` (pílula + bolinha de destaque, tokens
  `--pilula-*`) para subtítulo de seção, `.org-dica`, `.tip`, `.hint` e `.ajuda`; textos encurtados em
  Administração, Métricas, Arquivos, Projetos, Conexões, Notificações, Abas por equipe, Equipe, funil e
  novo grupo. Sem migração.
- De passagem: `scripts/verificar-organograma.mjs` passou a subir com `equipeAutomatica: false` (a
  equipe automática dos testes fazia o QA contar 4 equipes em vez de 3).

### Equipe sem líder (06/11/2026, Claude)

- Pedido: a equipe "Fundadores" sem líder, sem a vaga "Sem líder" no cartão. Caixa **esta equipe não
  tem líder** no formulário da equipe (migração **0032_equipe_sem_lider**, `core_equipe.sem_lider`);
  marcada, descarta o líder e esconde a vaga no organograma e em Minha equipe. Para aplicar em
  Fundadores: Administração → Editar a equipe → marcar a caixa → salvar.
- Aplicada no SQLite local (backup em `central-zen-backups/db-antes-equipe-sem-lider-*.sqlite3`);
  no Render roda sozinha ao subir.

### Arquivar conversa no chat (06/11/2026, Claude)

- O usuário não conseguia "arquivar as mensagens": a seção Arquivados só listava grupos encerrados, e
  o menu ⋯ não tinha a ação. Agora **Arquivar conversa** / **Desarquivar** no menu ⋯ (lista e
  conversa aberta), por conta (`core_conversamembro.arquivada_em`, migração **0031_chat_arquivadas**,
  rota `POST /chat/<id>/arquivar/`). Mensagem nova não desarquiva; conta ao lado do link Arquivados.
- Aplicada no SQLite local (o `npm run dev` aplicou ao reiniciar; backup em
  `central-zen-backups/db-antes-chat-arquivadas-*.sqlite3`). No Render roda sozinha ao subir.
- Subido direto ao git, junto com o que estava pendente da rodada de 05/11 (seletor de cor, conta sem
  equipe, excluir pessoa), a pedido do usuário.

### Seletor de cor, conta sem equipe fechada e excluir pessoa (05/11/2026, Claude)

- **Seletor de cor da Central** (`static/js/seletor-cor.js`, no lugar do `paleta.js`): o painel no
  jeito do "Editar cores" do Windows (mapa, régua de brilho, prévia, hex + RGB, cores básicas e as
  cores da paleta como personalizadas). Abre embaixo da bolinha **Outra cor** em todo campo de cor, e
  é o campo `hex` do cadastro de cor (não se digita mais o código). Sem JavaScript continua o seletor
  nativo / o campo de texto.
- **Conta sem equipe não vê nada** (nem o Mural): `abasDaConta` → `semEquipe`, `fontesDaConta` →
  vazio; a raiz cai no perfil, com o aviso. Administração e superusuário não dependem de equipe.
  **Premissa assumida**: o Mural também fecha (o pedido foi "acesso nenhum").
- **Excluir pessoa e conta** na Administração (`excluirPessoaEConta`, rota
  `/administracao/<pessoa>/excluir/`): leva quadros da conta, mensagens, foto e vínculos; o resto
  fica sem autor. Bloquear continua sendo o certo para quem só saiu.
- O usuário pediu para subir direto ao git nesta rodada ("confio em vc"). Sem migração.

### Painel de cores com bolinhas (05/11/2026, Claude)

- Pedido: escolher a cor de forma prática, com a bolinha. Todo campo de cor virou um painel de
  bolinhas (fixas + paleta) com a bolinha **Outra cor**, que abre o seletor nativo; a cor escolhida
  vira cor da paleta ao salvar (`garantirCor`), sem duplicar. Sem migração.

### Projetos e arquivos sempre de uma equipe; arquivo de verdade anexado (05/11/2026, Claude)

- Pedido: tudo em Projetos e Arquivos é de uma equipe (quem não tem equipe só a Administração vê);
  o que já existia vai para o Marketing (arquivos e o projeto Zen Cast; os outros projetos ficam
  sem equipe para cada setor assumir); a aba Arquivos anexa o arquivo de verdade (PDF, Excel,
  PowerPoint…), não só o link.
- Migração **0030_arquivos_anexados**: `core_arquivo.arquivo`, `arquivo_nome`, `arquivo_tamanho`
  e a atribuição ao Marketing (`atribuirAoMarketing`, só se existir a equipe "Marketing" — no
  banco local não existe, então nada muda lá; no Render existe). Backup local em
  `central-zen-backups/db-antes-arquivos-anexados-*.sqlite3`.
- Regra: `filtroDeEquipe` sem equipe → `1=0` (nada) e nulo só para quem administra; `exigirEquipe`
  vale para todo mundo. Download em `/arquivos/<id>/baixar/`. Detalhes em DOCUMENTACAO.md.
- **Havia outra sessão editando o repositório ao mesmo tempo** (um erro de sintaxe em
  `migracoes.js` corrigido aqui; `paleta.js` reorganizado; `package-lock.json` com versões
  novas, deixado fora do commit).
- Validação: suíte SQLite inteira, pg-mem nos testes novos, auditoria limpa.

### Alcance por equipe, hierarquia do organograma e paleta de cores (04/11/2026, Claude)

- Pedidos: cada equipe só vê o que é dela em **Projetos, Arquivos e Métricas**; a **hierarquia** das
  equipes no organograma, editável para quem administra e visível para todos; uma **paleta de cores**
  própria (hexadecimal) para usar nas coisas que têm cor. Só Administração move pessoas e equipes.
- Migração **0029_alcance_por_equipe**: `core_projeto.equipe_id`, `core_arquivo.equipe_id`,
  `core_equipe.pai_id`/`posicao`, `core_equipefonte` (fontes de Métricas por equipe) e `core_cor`.
  **Aplicada no SQLite local** (o `npm run dev` a aplicou ao reiniciar, antes de o DDL estar
  completo; os três pedaços que faltavam — `pai_id`, `posicao` e `core_cor` — foram aplicados à mão
  com as mesmas instruções; integridade OK; cópia em
  `C:UsersguilhDocumentscentral-zen-backupsdb-apos-alcance-equipe-2026-11-04T18-04-05.sqlite3`).
  No Render roda sozinha ao subir, já completa. Projetos e arquivos existentes ficam **sem equipe = toda a
  empresa**: é preciso editar cada um e escolher a equipe dona.
- Regras: projeto com equipe só para os membros (esteira, pauta, etapas, trabalhos, chat, Visão
  geral); arquivo segue o projeto, ou a própria equipe sem projeto; quem administra vê tudo; quem não
  administra e está numa equipe precisa escolher a equipe ao criar. Métricas: fontes por equipe em
  Administração → Abas por equipe (sem personalização = todas). Detalhes em DOCUMENTACAO.md.
- Validação: **583 testes SQLite** (suíte inteira), auditoria limpa, QA
  `node scripts/verificar-organograma.mjs` com 18 capturas (arraste de pessoas, hierarquia, paleta).
- **Pendente de aprovação do usuário antes do commit.**

### Equipe: toda a empresa e organograma arrastável (04/11/2026, Claude)

- Pedido: o organograma da Administração visível para toda a empresa na tela Equipe (uma visão
  da empresa e a "Minha equipe" como estava), editável arrastando pessoas, ou clonando quando a
  pessoa é de duas equipes.
- `/equipe/?ver=empresa` para qualquer conta (sem botões de administrar); `parciais/_organograma.html`
  é o macro compartilhado com a Administração. Arraste só para quem administra
  (`static/js/organograma.js`): menu **Mover / Manter nas duas** ao soltar em outra equipe; "Sem
  equipe" tira da equipe; líder que sai deixa de liderar. Rota `POST /equipe/mover/`
  (`moverPessoa` em `dominio/equipes.js`, 409 se desatualizado). Sem migração.
- **Premissa assumida**: quem arrasta é quem administra (o mesmo que edita equipes); líderes de
  setor não arrastam. Se o usuário quiser liberar ao líder da equipe, é uma regra a mais na rota.
- Validação: **570 testes SQLite** (suíte inteira), os 12 novos também em pg-mem, auditoria limpa,
  `node scripts/verificar-organograma.mjs` com arraste real (12 capturas, dois temas, celular).
- **Pendente de aprovação do usuário antes do commit.**

### Mural: o portal da empresa inteira (03/11/2026, Claude) — primeira versão, refeita duas vezes

- Pedido final: o Mural é da empresa inteira, **sem escolher equipe**; no estilo do portal do g1,
  com o enquadramento do desenho do usuário (retângulo grande à esquerda e três à direita) e o
  carrossel **em cima**, passando todos os avisos (ajuste pedido depois da primeira tela); publica quem faz parte do Corporativo; aparece para todos.
  As duas tentativas anteriores (carrossel de slides; mosaico com texto sobre a foto) foram
  recusadas e substituídas. Animações em **React** (`frontend/fonte/mural.jsx`).
- **Divisão automática** (sem "tipo" no formulário): fixado (ou o mais novo) = destaque; os três
  seguintes = importantes; a esteira passa todos. Cada linha do texto vira uma chamada com bolinha.
  Ações ficam na folha do aviso (`/mural/<id>/`).
- **Premissa assumida** (confirmar): "faz parte do Corporativo" = quem vê a aba Corporativo
  (`perfis`) pela configuração das equipes, mais Administração e superusuário.
- Migração **0027_mural_carrossel** (`core_aviso.capa`), aplicada no SQLite local com backup em
  `C:\Users\guilh\Documents\central-zen-backups\db-antes-mural-carrossel-2026-11-03T15-57-33.sqlite3`
  (integridade OK; os 3 avisos locais, dois deles de equipe, agora aparecem para todos).
  **No Render**: roda sozinha ao subir; `static/js/mural-react.js` vai no git.
- O Mural saiu de `ABAS_OCULTAVEIS` (`ABAS_DE_TODOS` em `configuracao.js`); a raiz com tudo
  bloqueado cai nele. Bloco CSS "MURAL" em `area-trabalho.css`.
- Testes atualizados pela regra nova: mural, equipes, notificacoes, visao, visao-pessoal,
  abas-equipes, banco; `react.test.js` confere o pacote novo. Suíte SQLite inteira e pg-mem nos
  arquivos alterados; auditoria limpa. QA `node scripts/verificar-mural.mjs`: **13 capturas**.
- Também nesta sessão: `backend/integracoes/trello-arquivos.js` reorganizado (sem mudança de
  comportamento) depois de uma cópia duplicada de `idTrello` quebrar o módulo.
- **Pendente de aprovação do usuário antes do commit** (regra: mostrar o que mudou antes do git).
- **Ajustar o enquadramento das imagens** (pedido no meio da rodada): migração
  **0028_ajuste_de_imagem** (`core_ajusteimagem`, por caminho do arquivo), tela
  `/imagens/ajustar/` com arraste, régua de zoom e três prévias; link "ajustar o enquadramento" em
  todo formulário com imagem própria e "Ajustar a capa" na folha do aviso; `enquadramento.js`
  aplica em toda tela pelo `data-ajustes` do body (com clip-path para o zoom não vazar). Aplicada
  no SQLite local (o `npm run dev` aplicou ao reiniciar; backup em
  `C:\Users\guilh\Documents\central-zen-backups\db-antes-ajuste-imagem-2026-11-03T18-44-17.sqlite3`).
  Fora desta versão: galerias dos cartões/agenda e a capa do quadro.
- Validação final da rodada: **558 testes SQLite** (suíte sozinha), pg-mem nos arquivos
  alterados, auditoria limpa, QA do Mural com **17 capturas** (inclui a tela de ajuste).
- Ideias para a versão 2: um "tipo" opcional (atenção / importante) para forçar a posição, campo de
  chamada próprio, vídeo na capa, reações/comentários no aviso, avisar no sino quando sai um
  destaque, o destaque na Visão geral; levar o enquadramento às galerias e à capa do quadro.

### Demandas no sino, avisos no celular e prazos na agenda (26/10/2026, Claude)

- Sino: `demanda` (criar, comentar, concluir/reabrir, mudar prazo → dono + responsável + quem
  comentou; atribuir → só o novo responsável). Mover e outras edições não avisam.
- **Web Push** (`web-push` em produção, migração **0026_push_e_demandas_no_sino**): botão
  "📱 Avisar neste aparelho" na gaveta do sino, `/sw.js`, `core_pushinscricao`. Todo aviso do
  sino e toda mensagem do chat vão ao celular com a Central fechada; aberta e visível, não.
- Agenda: demandas com prazo no mês/semana/lista, só leitura, abrem o cartão; fora no modo equipe.
- **Concluir → Feito**: botão no topo do cartão; concluir leva a demanda ao topo da lista "Feito"
  (ou a última lista) do quadro (`alternarConcluida`, `{ mover }`); reabrir não move; quem recebeu
  o cartão pelo chat conclui no lugar.
- **iPhone** (26/10, à noite): o site ganhou `manifest.webmanifest` (rota `/manifest.webmanifest`),
  ícones quadrados (`img/icone-180/192/512.png`) e as metas `apple-mobile-web-app-*` no `base.html`
  — sem isso, "Adicionar à Tela de Início" criava só um atalho do Safari, e a Apple não entrega
  push nesse modo. O pedido de permissão passou a ser a PRIMEIRA coisa do toque (o iOS descarta
  o pedido se vier depois de uma espera), e a falha aparece escrita embaixo do botão.
  Quem já tinha adicionado o atalho precisa removê-lo e adicionar de novo.
- **Chaves VAPID**: geradas e coladas no `.env` local (fora do git). **No Render falta**: rodar
  `node backend/cli.js gerar-chaves-push` (ou copiar as do `.env`), colar `VAPID_PUBLIC_KEY`,
  `VAPID_PRIVATE_KEY` e `VAPID_SUBJECT` em Environment e reiniciar; a migração roda sozinha.
- Backup local: `C:\Users\guilh\Documents\central-zen-backups\db-antes-push-*.sqlite3`.
- **555 testes SQLite**; os 6 novos também em pg-mem; auditoria limpa (o auditor passou a seguir
  `sendFile(path.join(pastaEstatica, ...))`).

### Chat no jeito do WhatsApp (26/10/2026, Claude)

- Referência: `WilliamDosSantos/App-de-Chat-com-React.js` (clone de WhatsApp com Firebase). Só a
  mecânica foi aproveitada; Firebase/Google e os componentes React não servem (LGPD, permissões).
- Lista só com conversas começadas: **Fixadas** + **Conversas**, mais recente primeiro; mensagem nova
  sobe, pisca e rola ao topo; etiqueta **nova** para quem nunca abriu; toast + som em qualquer conversa
  (`chat:<conta>`, `data-vivo-ouvir`). Busca abre o diretório escondido: "marketing" acha a equipe e
  cada pessoa dela. Menu ⋯: fixar/desafixar, ver perfil, apagar/limpar. Perfil da pessoa em
  `/chat/pessoas/<conta>/` com foto ampliável. Fundo azul da conversa nos dois temas.
- Migração **0025_chat_fixadas** (`core_conversamembro.fixada_em`), aplicada no SQLite local.
  Backup: `C:\Users\guilh\Documents\central-zen-backups\db-antes-chat-fixadas-*.sqlite3`.
  **No Render**: rodar `node backend/cli.js migrar` (ou deixar o `iniciar.js` aplicar ao subir).
- Corrigido de passagem: `vivo:depois` não borbulha (o ouvinte da busca ficava no `aside` e nunca
  disparava; agora fica no bloco vivo) e `split(/s+/)` em `tempo-real.js`.
- **549 testes SQLite passaram**; auditoria limpa; QA `scripts/verificar-chat-whatsapp.mjs` com
  **14 capturas** (1440/390, dia/noite), sem overflow nem erros de JavaScript.
- **Pendente de aprovação do usuário antes do commit** (regra: mostrar o que mudou antes do git).
  `AGENTS.md` já estava fora do git antes desta rodada.

### Marca apenas Central Zen (23/10/2026, Codex)

- Login HTML e React, pedido de acesso e rodapés mostram apenas **Central Zen** como
  marca. Removido o subtítulo que associava o produto ao departamento Marketing.
- README, contexto da documentação, metadados do pacote, descrição do serviço de
  instalação e comentários dos assets adotam o mesmo nome. Exemplo de cargo do
  perfil também ficou independente da equipe Marketing.
- A carga inicial passa a criar o projeto “Central Zen”; reutiliza o projeto com
  nome legado se já existir, sem duplicar ou alterar seus dados e arquivos.
- Nomes de equipes existentes, grupo interno `Marketing` (nível Editor) e integração
  RD Station Marketing permanecem: são dados/permissões/produto externo, não a marca.
- Build e auditoria passaram; **79 testes selecionados passaram** (acesso, pedidos,
  perfil, telas e builds React/Tailwind). Carga inicial conferida em SQLite e pg-mem:
  novo nome, repetição sem duplicatas e conservação dos dados/vínculos do nome legado.
- QA em Chrome isolado: **oito capturas**, entrada e pedido de acesso em 1440/390,
  dois temas, React carregado, estrelas mantidas e nenhum overflow/erro JavaScript.
  Capturas: `%TEMP%\central-marca-visual-OsSPFV\imagens`.

### Auditoria de uso do código, com prioridade no backend (23/10/2026, Codex)

- Relatório completo em `docs/auditoria-codigo.md`. Grafo real: 90 módulos do backend,
  86 no servidor e 46 no CLI; nenhum arquivo de backend órfão. Conferidos também
  build, ferramentas, testes, 80 templates e 26 arquivos estáticos.
- Retiradas seis funções mortas: `mencionadosEm`, `contaParaAcesso`, `lerConfiguracao`,
  `projetosEArquivos`, `consultas.equipe` e `limparVelhas`. 51 exports sem consumidor
  externo removidos (45 declarações continuam internas, cinco eram funções mortas,
  uma reexportação redundante); três imports sem uso também saíram.
- Removidos `_pessoa_cartao.html` e CSS exclusivo da tela antiga; organograma atual
  e biografia preservados. Comentários e documentação atualizados. Sem migração,
  mudança de permissões ou remoção dos redirecionamentos antigos.
- `npm run auditar` roda ESLint + Knip + `scripts/auditar-recursos.mjs`: imports,
  exports, dependências, grafo do servidor/CLI, templates, assets e nomes de rotas
  literais. Configurações `eslint.config.js` e `knip.config.js`; ferramentas só em dev.
- Encontrado e corrigido acúmulo de uploads dos testes em `media/`: `subir()` agora
  cria pasta temporária por app, limpa somente essa pasta e preserva overrides.
  Duas suítes finais não acrescentaram arquivos na mídia real (71 antes/depois).
- **546 testes SQLite passaram; 545 pg-mem passaram e um rollback foi pulado** por
  limitação conhecida do simulador. Auditoria passou; testes existentes conferem os
  builds. Verificações negativas do auditor e isolamento/limpeza de uploads passaram.
- Leitura do SQLite local identificou `chat/2026/10/exemplo.pdf` sem arquivo e 63
  arquivos sem correspondência nas colunas de mídia. Nada foi apagado do banco/mídias;
  restaurar PDF exige original/backup. `.venv/` e `.next/` não são usados, mas ficaram.
- `npm audit --omit=dev`: zero avisos; versões de produção preservadas. Auditoria
  completa: quatro avisos altos na cadeia de build Tailwind/watcher/micromatch/braces,
  sem correção compatível indicada nesta consulta; não aplicar `--force` sem rever.

### Definir líderes dos setores como administrador (22/10/2026, Codex)

- Pedido confirmado: atribuir uma pessoa como líder de cada setor. Na Administração,
  clicar no bloco do líder/“Sem líder” abre o campo **líder do setor** da equipe; escolher
  e salvar. Administradores e superusuários também podem liderar; entram como membros
  automaticamente, sem alterar o nível de acesso das contas.
- Causa reproduzida por teste antes da correção: a edição passava `lider`, mas o formulário
  recupera a relação em `lider_id`. O seletor abria vazio e salvar outra informação apagava
  a liderança. Corrigido em `visoes/administracao.js`.
- Retirado o checkbox antigo dos formulários de pessoa, que não definia o líder dos setores.
  Cadastro unificado orienta para Administração → Equipes. A marca histórica da pessoa é
  preservada; a fonte atual continua `core_equipe.lider_id`. Sem migração ou alteração de
  líderes reais durante a implementação.
- **546 testes SQLite passaram**, sem falhas ou testes pulados. Recorte de Equipes, Equipe,
  Administração e Abas por equipe: **53 testes passaram em PostgreSQL simulado (pg-mem)**.
  Cobrem seleção persistida, salvar sem remover líder, inclusão de superusuário, membro
  automático, permissões, CSRF, escolha inválida e líder atual inativo.
- Chrome isolado: atalho do organograma, troca pelo formulário real, reabertura e novo
  salvamento, líder exibido na equipe. QA existente de fotos/permissões preservado;
  **32 capturas** nos dois temas e cinco combinações de tamanho/tema, sem overflow ou
  exceções JavaScript. Script: `scripts/verificar-abas-equipes.mjs`; capturas em
  `%TEMP%\central-abas-visual-vXgRrv\imagens`.

### Melhor visualização de influenciadores (22/10/2026, Codex)

- Retrato inteiro ao lado da identidade, sem a faixa horizontal que cortava o rosto.
  Clicar amplia na galeria existente; sem foto há iniciais. Nome, handle, rede e status
  agrupados; seguidores/entregas destacados com separador brasileiro; datas em linhas.
- Observações completas expansíveis sem abrir edição. Edição pelo botão explícito;
  Diretoria vê fotos/observações sem ganhar edição. Contagem de parceiros e rodapés alinhados.
- Mudanças em `_lista.html`, CSS e carregamento de `previa.js` na aba. Dados e formulários
  preservados, sem migração; Corporativo mantém seu visual.
- **32 testes passaram** (telas e capas). QA dedicado em
  `scripts/verificar-influenciadores.mjs`: retratos, perfil sem foto, nomes longos, contagem
  grande, editor/leitor, observações, ampliação no celular e após atualização por SSE.
- QA final: **13 capturas** nos dois temas e tamanhos 1440/390/360/844, sem overflow de
  página ou exceções JavaScript. Capturas: `%TEMP%\central-influ-visual-egRDOf\imagens`.

### Administrar fotos de perfil dos usuários (22/10/2026, Codex)

- Administração → Pessoas e acessos → **Foto** abre `/administracao/:pk/foto/`, módulo
  `backend/web/visoes/foto-pessoa.js`. Prévia, troca e remoção da mesma foto usada no perfil,
  chat e organogramas, com versão mobile e dois temas. Aceita PNG/JPEG/GIF/WebP até 8 MB.
- Somente Administração; `podeMexerNaConta` protege superusuários. Altera só foto e versão,
  preservando conta, nível e demais dados. Pessoas sem conta também recebem foto.
- CSRF, validação do conteúdo, versão otimista/409, limpeza do upload provisório em falha
  ou conflito, remoção da foto anterior após sucesso e atualização dos componentes por SSE.
  Não precisa de migração; nenhum perfil real foi alterado durante a implementação.
- **31 testes SQLite e 31 pg-mem passaram**, incluindo sete testes dedicados de foto,
  além de Administração e perfil próprio. Upload/troca/remoção, limites, permissões, CSRF,
  edição simultânea e conservação de dados/arquivos conferidos.
- Chrome isolado: envio real pela Administração, prévia e imagem no perfil de outra conta;
  **29 capturas** em cinco tamanhos/temas, sem overflow ou exceções JS, no script
  `scripts/verificar-abas-equipes.mjs`. Capturas: `%TEMP%\central-abas-visual-5VXOrx\imagens`.

### Erro ao abrir o chat do Marketing (22/10/2026, Codex)

- Reproduzido o 500 com uma conversa de equipe que já tinha mensagem. `mensagens` chama
  `mencionaveisDaConversa`, que usava `contasDaEquipe` sem importar. Conversas vazias não
  alcançavam esse trecho, por isso o problema passava despercebido.
- Corrigida a importação em `backend/dominio/chat.js`. Mensagens e permissões preservadas;
  sem migração ou edição do histórico. Teste novo falhou com 500 antes e passou após corrigir.
- Regressão cobre página inteira, blocos de mensagens/lista, membro, administrador, menções
  restritas à equipe e 404 para pessoa externa. **55 testes SQLite e 6 pg-mem passaram**
  nas áreas de chat, grupos, compartilhamento, demandas recebidas e notificações.

### Formatação dos cartões do organograma (22/10/2026, Codex)

- Corrigido rodapé da Administração que ultrapassava os cartões: Abas da equipe em uma
  linha e Editar/Excluir em duas colunas abaixo, antes/depois da montagem React. Texto longo
  quebra dentro do cartão; botões no celular têm pelo menos 44 px de altura.
- Equipe vazia sem líder não mostra mais “Só o líder por enquanto.”.
- Verificação de Equipes e Abas por equipe: **22 testes passaram**. QA visual ampliado no
  script existente `scripts/verificar-abas-equipes.mjs`, conferindo contenção dos botões,
  altura, equipes vazias e versões desktop/mobile nos dois temas.
- QA final passou com **22 capturas**, incluindo cinco do organograma da Administração,
  nos tamanhos 1440/390/360/844 e temas dia/noite. Imagens em
  `%TEMP%\central-abas-visual-y13XJq\imagens`. Sem overflow de página ou exceções JS.

### Agenda pessoal, da equipe e conjunta (22/10/2026, Codex)

- Pedido confirmado: o mesmo compromisso conjunto aparece para uma ou mais equipes escolhidas.
  Três modos separados de Mês/Semana/Lista, filtros na URL, seletor de equipe atribuída e
  seleção múltipla na conjunta. Escolher calendário não amplia o acesso a itens internos.
- Migração **0024_agenda_conjunta** cria `core_agendaequipe`, sem alterar eventos existentes.
  Evento e equipes são gravados na mesma transação; não há cópias por equipe. Criação sem modo
  começa pessoal; `todos` permanece para legado. Criador é preservado ao editar.
- Formulário escolhe equipes, prefaz seleção conforme modo e mostra só os campos pertinentes;
  etiquetas identificam compartilhamentos. Filtros/retorno acompanham navegação e SSE.
- Mídias da agenda e SSE individual respeitam alcance; retirada limpa títulos antigos do sino,
  revoga imagens e recarrega sessões abertas. Sino avisa união das equipes mais criador,
  exclui autor e não duplica. SSE global não transporta títulos.
- Encontrado e corrigido: multipart perdia contexto do autor ao concluir leitura. Agora
  `AsyncResource.bind` preserva notificações/histórico também nos formulários do navegador.
  Caixas múltiplas deixaram de ter labels aninhados, corrigindo clique em equipes.
- QA dedicado: `scripts/verificar-agenda-conjunta.mjs`, Chrome isolado e contas fictícias,
  cria/edita pelo formulário real, chega à outra equipe via SSE, filtra com mouse e revoga
  detalhe já aberto. Desktop 1440, celulares 390/360, dois temas; **24 capturas** sem overflow
  ou exceções JS. Imagens: `%TEMP%\central-agenda-visual-ra27ie\imagens`.
- Validação de PostgreSQL usa pg-mem; teste de rollback é exclusivo do SQLite porque o
  simulador não desfaz transações. Nenhuma validação alegada em PostgreSQL real/produção.
- Suíte final: **536 testes SQLite passaram**; no recorte PostgreSQL simulado, **48 passaram**
  e **1 foi pulado** (rollback). Dez testes dedicados em `test/agenda-conjunta.test.js`.
- Migração 0024 aplicada localmente, integridade OK e contagens preservadas: 5 contas,
  5 pessoas, 2 equipes, 6 vínculos, 1 quadro, 6 cartões, 11 mensagens e 15 eventos de agenda.
  Backup: `C:\Users\guilh\Documents\central-zen-backups\db-antes-agenda-conjunta-2026-10-22T18-42-14-056Z.sqlite3`.

## Estado: as três etapas do operacional novo estão prontas

Tudo testado (suíte inteira passa no SQLite; os arquivos novos passam no pg-mem), commitado e no git.
**Commits não levam Co-Authored-By** — regra do usuário.

**Etapa 1** — Equipes + organograma, abas em desenvolvimento (`ABAS_OCULTAVEIS`, 404 para quem não
vê), Projetos com cara própria + aba Arquivos, marca "Central Zen" (logo só "Zen"), barra lateral à
esquerda e recolhível.

**Etapa 2** — Agenda em calendário (mês, semana, lista; migração 0011) com itens de todos, de uma
equipe ou pessoais; Visão geral já filtrada por conta.

**Etapa 3** (esta sessão):
- **Esteira, Pauta e Zen Fluxo** (migração 0012): etapas (seis iniciais, com equipe que recebe) e
  trabalhos; kanban com arrastar, lista, fluxo das etapas; aprovação; filtros; **permissão por
  equipe** (`podeMexerNoTrabalho`). `dominio/esteira.js`, `visoes/esteira.js`.
- **Mural** (migração 0013): avisos para toda a empresa ou para uma equipe, fixados no topo.
  `dominio/mural.js`, `visoes/mural.js`.
- **Chat** (migração 0013): conversa geral, por equipe e a dois, em tempo real pelo hub
  (`conversa:<id>` + `chat`), não lidas, `static/js/chat.js`. `dominio/chat.js`, `visoes/chat.js`.
- **Visão geral pessoal**: urgência, uso recente e preferência da conta ordenam as seções (`data-ordem`);
  o perfil desempata. Migração `0019_visao_pessoal`.
- A tela "em construção" não existe mais: todas as abas têm tela. Quem as vê continua sendo
  decidido em Administração → "Abas em desenvolvimento" (hoje escondidas de todos, menos do
  superusuário).
- **Chat rico** (migração 0014): figurinhas, emojis, anexos (foto 8 MB, vídeo 40 MB, arquivo 20 MB,
  em fluxo para o disco), demandas e trabalhos compartilhados como cartão, reações, apagar;
  duas telas no celular; Enter envia.
- **Balão do chat e sino no topo** de toda tela, com gavetas vivas e contadores; página
  `/notificacoes/`. Pedido mais recente: **somente alterações da agenda compartilhada**, mais
  **um resumo de mensagens não lidas no chat**. Mensagens/menções não geram linhas individuais.
- Referências visuais pedidas (morrow.to e cody.chop-chop.org/chat) **não abriram** daqui
  (sem resposta / DNS); o visual seguiu o do painel. Se o usuário mandar prints, ajustar.

## Último commit desta rodada

`b2b38d7` — Chat animado (depois: chat rico, sino, menções, som, "digitando"). Suíte: 410 testes
passando no SQLite; os arquivos novos (`chat-rico`, `notificacoes`, `chat`, `banco`) passam no
pg-mem. Migrações até `0014`.

## O que o usuário ainda precisa fazer (fora do código)

1. **Liberar as abas** para a equipe quando quiser: Administração → Abas em desenvolvimento
   (Esteira, Pauta, Zen Fluxo, Mural, Chat; Conexões e Corporativo seguem a critério dele).
2. **Render**: colar as variáveis de integração (chaves no `.env` local; `RD_CONVERSAS_TOKEN`), e no
   Shell: `node backend/cli.js migrar` (sobe 0011 a 0014) e `node backend/cli.js importar-equipe`;
   depois criar as equipes na Administração e pôr a equipe que recebe em cada etapa (Zen Fluxo).
3. **Memória e disco do Render** (o usuário pediu aviso): Starter = 512 MB de RAM, disco de 1 GB.
   Subir de plano (Standard 2 GB, disco 5–10 GB) se aparecer "out of memory" nos logs, memória
   acima de ~400 MB, ou disco acima de ~800 MB. Vídeos maiores que 40 MB só depois disso
   (`LIMITES_DO_CHAT` em `web/uploads.js`). Detalhes em DOCUMENTACAO.md, "Cuidados".
4. Senha do superusuário de desenvolvimento é local e fraca: trocar antes de qualquer deploy.

## Feito depois (mesma sessão)

- **Menção com @** (seletor no campo, texto marcado, notificação até na geral).
- **Som e aviso do navegador** (gaveta do sino: 🔔 Som / 🖥 Avisos do navegador).
- Lista do chat com presença (ponto verde) e data da última mensagem; topo com membros/online.
- **Visual do chat com as referências** (morrow.to, cody.chop-chop.org/chat): continuam sem abrir
  daqui (rede e busca não acham). Pedir prints ao usuário; o visual atual segue o painel.

- **"Fulano está digitando…"** (`hub.sinalizar`, evento SSE próprio `digitando`). Com isso o usuário
  deu a **primeira versão do chat por fechada**.

- **Chat animado**: chegada de mensagem, reação que pula e emoji que voa, barra rápida em cascata,
  figurinha pulando, seletores brotando, avião no enviar, sino balançando e contador pulsando.
  Sem referências externas (continuam inacessíveis); padrão iMessage/Slack/WhatsApp.
- Houve uma segunda sessão editando o mesmo diretório durante esta rodada (ela deixou
  `mencionaveisDaConversa`, `soEmojis` e as mensagens só de emoji em tamanho grande, já
  commitados e testados). **O usuário a parou**; a partir daqui só uma sessão mexe no código.

- **Lista no jeito do WhatsApp** (migração 0015): mais recente primeiro, abas Tudo / Pessoas /
  Grupos, apagar/limpar conversa só para mim (a outra parte mantém tudo), toque duplo = ❤️,
  pílula "Novas mensagens". Render: rodar `migrar` de novo (sobe 0015).

- **Barras de rolagem** finas nos dois temas (WebKit + Firefox sob `@supports`); a barra horizontal
  da lista do chat era o `translateX` do hover (corrigido na causa).
- **`ligar-conta`** no CLI (unifica a pessoa duplicada da conta, sem desligar a conta) e
  `criar-superusuario --pessoa`. Em produção: `node backend/cli.js ligar-conta guilherme "Guilherme"`.
- Os dois itens foram conferidos pelo usuário e estão no git.

- **Chat da empresa inteira** (migração 0016, `dominio/grupos.js`): etapa 1 (o modelo: tipo
  `grupo`, membros por pessoa, grupos entre equipes que acompanham a equipe, encerrar/temporário,
  arquivados) e etapa 2 (a tela: lista única em seções Equipes / Grupos / Pessoas por equipe com busca
  e "+ Novo grupo", folha de novo grupo, cabeçalho com online / visto às / N pessoas · M online /
  encerra em, menu ⋯ com membros, adicionar/remover, renomear, encerrar, sair; Arquivados). Prints
  do desktop e do celular conferidos. Ver DOCUMENTACAO.md, "O chat é da empresa inteira".

- **Capas e sons** (migração 0017): capa no influenciador; a capa do projeto e do arquivo passou a
  ser aceita pelo upload (antes o campo `capa` era descartado); três sons distintos (mensagem,
  notificação, enviada).
- **Contas** (pedido de 22/10/2026): uma conta só, `guilherme`, superusuário (desenvolvedor e
  administrador), ligada à pessoa "Guilherme" que está na equipe de Marketing. Para isso a regra
  mudou: **o superusuário agora pode estar numa equipe** (`pessoasElegiveis` em `dominio/equipes.js`).
  No local já está feito (a conta "Guilherme" virou "guilherme"; senha igual). CLI novo:
  `transferir-conta <de> <para>` (junta duas contas, apaga a primeira) e `renomear-conta`.
  **No Render ainda falta rodar** (Shell do serviço):
  `node backend/cli.js migrar`; se lá existirem as duas contas ("Gui" e "Guilherme"/"guilherme"),
  `node backend/cli.js transferir-conta <a que sai> <a que fica>` — a que fica é a ligada à pessoa
  da equipe de Marketing; depois `node backend/cli.js renomear-conta <a que fica> guilherme` se o
  login não for esse; por fim `node backend/cli.js ligar-conta guilherme "Guilherme"` se ainda houver
  pessoa duplicada. Conferir em Administração → organograma e Equipe.

## Próximos passos prováveis

### Painel e organograma por equipe (22/10/2026, Codex)

- Pedido confirmado: **Equipe mostra o organograma da própria equipe**, com líder específico,
  membros, cor/descrição, fotos, bio e presença. Se várias, há seletor; equipe alheia por query
  retorna 404. Sem vínculo, orienta atribuir pela Administração. Empresa inteira fica no admin.
- Migração **0023_abas_por_equipe**, tabela `core_equipeaba`: superusuário configura as 13 abas
  em Administração → Abas por equipe, incluindo Corporativo. Páginas agrupadas como o menu,
  POST com CSRF/versão, conflito 409 e restaurar padrão sem excluir dados.
- Sem personalização, preserva o padrão atual. Várias equipes usam união de permissões.
  Sem equipe segue padrão global. Não concede edição/Administração/convites privados.
  Superusuário conserva tudo, conta sempre acessa perfil/senha/saída. Raiz bloqueada redireciona
  à primeira seção permitida ou perfil. Padrão global de abas em desenvolvimento continua
  disponível, com texto atualizado para distinguir das regras explícitas por equipe.
- Bloqueio central de rotas/ações/uploads/aliases/mídias; Visão geral, sino, seletor e referências
  do chat ocultam dados proibidos. SSE filtra módulos; mudança de abas ou membros sinaliza
  `permissoes`, fecha conexões antigas e recarrega menus sem deslogar. Arquivos, convites e
  trabalho são mantidos. Controles por equipe são exclusivos do superusuário.
- QA: `node scripts/verificar-abas-equipes.mjs` usa duas sessões reais no Chrome isolado:
  salvar, revogar página já aberta, atualizar menu, escolher equipe pelo celular, restaurar
  padrão e 17 capturas em cinco tamanhos/temas, sem vazamento entre organogramas ou erros JS.
- Migração 0023 aplicada no SQLite local com integridade OK; contagens de contas, pessoas,
  equipes, vínculos, quadros, cartões e mensagens preservadas. Backup:
  `C:\Users\guilh\Documents\central-zen-backups\db-antes-abas-equipes-2026-10-22T18-24-41-719Z.sqlite3`.
- Validação: **526 testes SQLite**, **37 PostgreSQL simulado**, **17 capturas** de QA dedicado.

### Fotos, capas e mídias do Trello (22/10/2026, Codex)

- Importar JSON com uploads agora encaminha à transferência dos arquivos. O quadro mantém
  atalho **Fotos e mídias do Trello**, inclusive para completar importações antigas.
- Migração **0022_midias_trello** acrescenta identificação, capa, arquivo, tipo, tamanho,
  estado/erro e reserva de tentativa em `core_cartaolink`; o JSON original continua intacto.
- Dono usa sua chave/token de leitura, sem persistência de credenciais digitadas. Só
  superusuário pode optar pela conexão configurada no servidor. Fila pelo navegador, um
  arquivo por POST com CSRF, pausa/retomada, sem repetir os prontos ou removidos.
- Cópias em `media/trello/`, em fluxo, limite de 250 MB/arquivo e reserva de disco. API
  canônica pelos IDs, redirects restritos, header OAuth só no host inicial, erros sem segredos.
  Links externos não são baixados. 401/403/429 param a fila com orientação.
- Fotos entram na galeria e capa original sem sobrescrever a capa da Central. Vídeos com
  player e documentos com download/remoção. Contadores e limpeza de exclusões os incluem.
  Acesso direto às mídias respeita quadro, lista ou cartão compartilhado no chat.
- QA dedicado: `node scripts/verificar-trello-midias.mjs`, com banco temporário e arquivos
  fictícios. Testa pausa/retomada, falha de autorização, capa carregada, credenciais apagadas
  ao recarregar e 16 capturas em cinco tamanhos/temas. Nenhum JSON real foi fornecido nesta
  rodada; a transferência dos arquivos reais exige o JSON e autorização no Trello.
- Migração 0022 aplicada no SQLite local; integridade OK e contagens preservadas. Backup:
  `C:\Users\guilh\Documents\central-zen-backups\db-antes-midias-trello-2026-10-22T18-00-37-677Z.sqlite3`.
  Não havia quadro importado/anexo Trello nem chave/token configurados no ambiente local.
- Validação final: **510 testes SQLite**, **71 testes de integração no PostgreSQL simulado**
  (mais a repetição final dos 16 de mídias após os ajustes), e QA visual com **16 capturas**.

### Kanbans/colunas dentro dos quadros (22/10/2026, Codex)

- Usuário reforçou que quer mover os kanbans internos. O cabeçalho já arrastava por mouse;
  agora cada coluna tem alça de pontos visível e atalho de chat junto do título para o dono.
- Alça também arrasta por toque, sem bloquear a rolagem nativa no resto do quadro.
  Perda da captura implícita da alça ao transferir para o quadro não cancela o gesto;
  perda da captura do próprio quadro e TouchCancel continuam cancelando normalmente.
- Clique/Enter na alça abre o menu nativo de alternativas de movimento, com aria-controls e
  aria-expanded sincronizados. Leitores e listas isoladas recebidas não ganham alça.
- Sem migração ou mudança de permissões. Persistência/SSE/conflitos usam as rotas existentes.
- QA passou por mouse e toque reais no Chrome: salvar ordem, rolagem nas bordas, cancelar,
  deslizar pelo fundo, abrir menu pelo teclado e abrir o envio da lista sem iniciar arraste.
  **52 testes** de Listas/Quadros/Demandas/Compartilhamento e **29 capturas** em cinco tamanhos
  nos dois temas passaram, sem erros de JavaScript ou overflow horizontal da página.

### Ordem dos quadros e três níveis de compartilhamento no chat (22/10/2026, Codex)

- Usuário confirmou: ordenar os quadros na tela Demandas e compartilhar **quadro completo,
  lista/coluna e cartão**. Ordem é pessoal, em Meus quadros e Compartilhados comigo.
- `quadros-ordem.js`: mouse na grade, cancelamentos, persistência e SSE da própria conta.
  Menu ⋯ permite antes/depois por teclado/toque/sem JS. Limpar busca antes de arrastar.
- Migração **0021_organizacao_dos_quadros** cria `core_quadroordem` e `core_listamembro`.
  Backend valida snapshot e grupo da ordem; não aceita quadro alheio ou ordem antiga.
- Seletor do chat inclui quadros/listas do dono, cartões (todos os tipos/concluídos) e trabalhos.
  Enviar no chat fica no quadro e no menu da lista. Leitura/edição e pessoa nas novas telas.
- Quadro/lista enviados em conversa individual geram convite e mensagem na mesma transação.
  Só dono concede esses escopos; reenviar leitura não reduz edição. Grupos enviam links para
  quem já acessa. Apagar mensagem preserva convites de quadro/lista; acesso de cartão mantém
  o modelo anterior, vinculado às mensagens. A interface explica as diferenças.
- Lista recebida aparece em Demandas e abre sozinha, sem revelar outras colunas, pessoas,
  descrição ou capa privadas do quadro. Edição fica nos cartões da lista; não move colunas.
  Dono gerencia convites na tela Enviar lista no chat e destinatário pode sair. Retirar um
  convite preserva outros acessos legítimos. SSE `lista:<id>` protegido e sem frases privadas.
- Exclusões e transferência de conta contemplam as duas tabelas. Seletor do chat ajustado
  para não cortar no celular horizontal; falha no envio preserva a mensagem digitada.
- Migração aplicada no SQLite local, com integridade OK e contagens dos dados preservadas.
  Backup: `C:\Users\guilh\Documents\central-zen-backups\db-antes-organizacao-2026-10-22T17-31-19-024Z.sqlite3`.
  A inicialização também aplica a migração em produção (`backend/iniciar.js`).
- Validação: **494 testes SQLite**, **51 PostgreSQL simulado** e **119 capturas** de desktop
  e mobile. Gestos reais incluem ordem pessoal persistida, menu/clique/cancelamento, envio
  dos três níveis pelo seletor, criação na lista recebida e popup horizontal sem sobreposição.

### Arrastar listas/colunas nas Demandas (22/10/2026, Codex)

- Resposta do usuário **“2 e 3”**: mover listas/colunas e puxar o fundo para navegar.
  Navegação já existia; o cabeçalho agora move a coluna inteira, com vaga e rolagem nas bordas.
- `demandas.js` separa os gestos. Esc, foco/captura, botão solto e soltar fora cancelam.
  Toque mantém rolagem nativa e menus esquerda/direita; leitores só navegam pelo fundo.
- `moverLista` mantém o menu e aceita posição via `antes` + ordem anterior das listas visíveis.
  Validação na transação, bloqueio por quadro e resposta 409 para conflito/destino inválido.
  Arquivadas ocultas conservam seus lugares; cartões não mudam. Sem migração de schema.
- SSE fica segurado até salvar, atualiza os outros participantes e reconcilia a posição.
  Falhas devolvem a coluna com aviso. Arraste de cartão não começa em bloco já segurado.
- Testes dedicados cobrem persistência, acesso, CSRF, conflito, campos inválidos, arquivadas e SSE.
- Validação: **479 testes SQLite** e **32 PostgreSQL simulado** passaram. QA completo gerou
  **100 capturas**, com desktop/mobile nos dois temas; testes reais no Chrome incluem ordem
  persistida, SSE, cancelamentos, falha de rede, gravação pendente e rolagem pela borda até o fim.
  `node scripts/verificar-operacional.mjs --gestos` permite repetir os gestos com menos capturas.

### Arrastar com o mouse nas Demandas (22/10/2026, Codex)

- Arraste dos cartões captura o ponteiro e funciona pelo título. Esc, perda de foco/captura ou
  retornar sem o botão apertado cancelam o movimento; clique simples abre o detalhe. Gatilho pendente é
  limpo e referência removida pelo SSE não inicia arraste em elemento desconectado.
- Fundo do quadro pode ser puxado para navegar lateralmente, inclusive por quem só lê.
  `data-navegar-quadro` + `demandas.js` não enviam alterações; cartões e controles são excluídos
  do gesto. Touch mantém a rolagem nativa e os cartões por pressão. Dica visível para mouse.
- QA exercita o arraste pelo título, cancelamento por Esc/foco/botão, navegação pelo fundo sem
  alterar o banco e clique simples após os gestos. Sem alteração de schema ou permissões.
- Validação: **43 testes de Quadros, Demandas e Esteira** passaram, além de **99 capturas** e
  dos gestos reais no Chrome. Sem erros de JavaScript ou overflow horizontal de página.

### Compartilhar quadro com a equipe atribuída (22/10/2026, Codex)

- Em **Compartilhar quadro → Compartilhar com minha equipe**, o dono escolhe uma das equipes
  vinculadas à própria conta e a permissão (leitura/edição). Uma equipe única vem selecionada.
- Ação inclui todos os membros atuais com pessoa/conta ativas, excluindo dono e pessoas sem
  conta. Preserva editores e convites fora da equipe; repetir não duplica. Cada acesso continua
  ajustável/removível individualmente. Novos integrantes entram ao repetir o compartilhamento;
  não há vínculo automático com futuras mudanças de equipe.
- `quadros.equipesParaCompartilhar` e `gravar.compartilharComEquipe` validam a equipe da conta e
  o dono no servidor/transação; conta externa, equipe forjada, papel inválido e falta de CSRF
  são recusados. Nem superusuário entra em quadro alheio. Sem migração de banco.
- SSE atualiza os quadros dos destinatários; nenhum novo tipo de notificação no sino.
- Regressão: **471 testes SQLite**, incluindo seis novos casos em `test/quadro-equipe.test.js`,
  e **30 testes PostgreSQL simulado** passaram. QA com **99 capturas** inclui formulário nos dois
  temas e cinco tamanhos, além do envio real, conferindo a abertura pelo destinatário.

### Botões e estrelas do login (22/10/2026, Codex)

- Removido o quadrado branco com seta dos botões primários. “Nova demanda” mantém o ícone
  de adicionar e espaçamento uniforme; “Entrar” e “Pedir acesso” têm rótulo centralizado e
  altura mínima de 44px. Links, formulários e estados do React continuam iguais.
- Login e pedido de acesso têm `.pagina-acesso`: o céu fica visível **nos dois temas**, sobre
  `--ceu-fundo: #101114`, inclusive para quem tinha o antigo `central-zen:ceu=off`. O formulário
  continua seguindo Dia/Noite. A área logada mantém o fundo sólido.
- Movimento reduzido mantém as estrelas paradas; segundo plano pausa a animação. QA em
  `scripts/verificar-operacional.mjs` confere renderização real do canvas nos dois temas,
  desktop/celular, preferência antiga desligada e estabilidade com movimento reduzido.
- Validação: **41 testes de acesso/componentes** passaram e **94 capturas** no QA visual,
  sem erros de JavaScript ou overflow horizontal. Sem alteração de banco ou permissões.

### Notificações da agenda e temas (22/10/2026, Codex)

- Sino e página mostram somente criação/edição, reagendamento e exclusão da agenda compartilhada.
  Itens de equipe avisam seus membros; itens de todos avisam as demais contas ativas; pessoais
  não notificam. Autor excluído, falhas/conflitos sem aviso e exclusão com link para a agenda.
- A geração saiu das telas para `servicos.js` + `notificarAgenda`; restringir o alcance retira
  títulos dos avisos de quem perdeu acesso. A retirada é avisada sem expor o novo conteúdo.
- Chat no sino é **uma linha com o total não lido**, sem nomes, prévias ou anexos. Contagem usa
  o mesmo acesso e as mesmas marcas de leitura do chat, sem criar conversas. Ler em outra aba
  atualiza sino e balão por SSE; marcar avisos como lidos preserva as mensagens não lidas.
- Removida a geração de notificações individuais de mensagens, menções, trabalhos/aprovação,
  mural, comentários e atribuições. Linhas antigas desses tipos preservadas no banco, fora
  da leitura/abertura/contador. Não há migração de banco nesta rodada.
- Temas conforme as referências: **Noite `#202020`**, **Dia `#efeeeb`**; folha/topo/menu acompanham
  o fundo e cartões mantêm superfícies distintas. Estrelas só no login. Um botão de **sol/lua**
  alterna o tema no topo, com rótulo acessível e escolha persistida. Valores Auto antigos ainda
  são lidos, mas o botão salva a escolha explícita.
- Regressão: **465 testes SQLite** e **22 testes PostgreSQL simulado** passaram; build atualizado.
  QA com **86 capturas** (16 telas × 5 tamanhos/temas, 5 gavetas e personalização) confere fundos,
  botão pelo teclado, persistência, gaveta no celular e atualização por SSE. Exercita também
  chegada de mensagens/agenda, ler todos os avisos e leitura do chat em outra aba.

### Esteiras dentro dos Projetos (22/10/2026, Codex)

- Pedido final: retirar a Esteira independente. Menu agora entra por **Projetos**; cada card abre
  `/projetos/:id/`, com **Esteira / Pauta / Etapas** próprias. As antigas listas redirecionam.
- Migração **0020_esteiras_por_projeto**: `core_etapa.projeto_id`, unicidade por projeto e índices;
  preserva ids/conteúdo dos trabalhos antigos e remapeia etapas. Trabalhos sem projeto passam
  para **Operação geral**. Modelos antigos sem projeto não são mostrados na interface.
- Projeto novo recebe seis etapas na transação de criação. Arraste e formulários recusam etapas
  de outro projeto; edição por equipe e leitura da Diretoria preservadas. Etapas continuam sendo
  administradas por Administração. A exclusão de projeto confirma o efeito sobre sua esteira.
- Lista de projetos mostra quantidade de trabalhos e progresso pelas entregas; a Visão geral e
  os atalhos passam por Projetos. Removidas as três páginas independentes e suas flags no menu.
- Testes novos em `test/projetos-esteira.test.js`: isolamento, migração com dados, permissões,
  arraste entre projetos recusado, nomes por projeto, ordem/exclusão locais e referências SQLite.
- Validação: **462 testes SQLite**, **22 testes PostgreSQL simulado** e **76 capturas** (15 telas ×
  5 tamanhos/temas, mais personalização). QA exercita também arraste e recebimento por SSE no projeto.
- **0020 aplicada no SQLite local**, após cópia consistente em
  `%TEMP%/central-zen-antes-projetos-1792684408681.sqlite3`. Contas, quadros, listas, cartões e
  trabalhos preservados; todos os campos dos trabalhos, exceto os vínculos remapeados, conferidos
  por id. `foreign_key_check` sem erros e trabalhos com etapa/projeto correspondentes.

### Visão geral pessoal e identidade dos cartões (22/10/2026, Codex)

- Ajuste posterior de fluidez: hover de 100 ms sem animação de sombra; deslocamento 160 ms,
  entrada 120 ms e encaixe 140 ms, controlados por variáveis em `painel.css`. `quadro.js` cancela
  o movimento anterior de cada cartão e mede os destinos em lote. Fantasma sem transições CSS.
  Verificado no navegador: movimentos rápidos sem animações sobrepostas, arraste persistido,
  Esteira no celular e redução de movimento. Os 37 testes de Quadros, Esteira e Tailwind passaram.

- Migração **0019_visao_pessoal**: prioridade da inicial e contadores agregados por conta/área.
  Sem URLs/títulos; no máximo um incremento por meia hora. Acessos antigos perdem peso em 30 dias.
- Inicial com saudação, agenda, atalhos relevantes e ordem por preferência/urgência/uso recente;
  o perfil desempata. **Personalizar** salva a prioridade na conta. Blocos vazios saem de **Seu dia**,
  disponíveis no seletor; conta nova recebe orientação para criar um quadro.
- `static/css/identidade.css` é a camada comum para cartões, painéis, indicadores e estados em
  todo o sistema. `static/css/visao.css` compõe a inicial, após o Tailwind. Cores dos quadros
  acompanham os cartões no resumo. Demandas recebidas continuam aparecendo pelo chat/SSE.
- Testes em `test/visao-pessoal.test.js`: isolamento, urgência/frequência, limitação de visitas,
  preferência com CSRF e abas permitidas. A transferência de contas preserva a preferência.
- Migrações **0018 e 0019 aplicadas no SQLite local** com cópia consistente antes da alteração,
  em `%TEMP%/central-zen-antes-visao-1792680294998.sqlite3`; contagens de contas, quadros, listas e
  cartões conferidas antes e depois. Nenhuma alteração em banco de produção.
- QA: `node scripts/verificar-operacional.mjs` cobre 13 telas × 5 tamanhos/temas, mais o formulário
  de personalização no celular; verifica seletor, persistência, SSE, busca e arraste.
- Validação: **456 testes SQLite**, **34 testes distintos no PostgreSQL simulado** nas áreas
  envolvidas, e **66 capturas**. O PostgreSQL real continua dependendo de corrigir a autenticação
  local já registrada na rodada anterior; não foram alteradas credenciais. A ordem das seções
  também está no HTML, para teclado/leitor de tela, e não apenas no CSS.

### Reformulação de Demandas e perfil (22/10/2026, Codex)

- Referências: prints do Trello fornecidos pelo usuário e estudo do repositório `kanbn/kan`.
  Implementação própria na arquitetura atual, sem adicionar Next.js ou outra plataforma.
- Migração **0018_demandas_completas**: quadros com capa/cor/descrição; listas coloridas e
  arquiváveis; separadores; etiquetas, responsável, checklist, comentários, histórico e
  arquivamento nos cartões. As exclusões limpam as novas tabelas e os uploads correspondentes.
- Kanban com texto de descrição, etiquetas e contadores; criação curta na lista; filtros pela
  URL; largura/altura úteis da folha, rolagem interna e arraste com rolagem de lista na borda.
- Chat permite compartilhar a demanda com **leitura ou edição do cartão**, em ambas as telas.
  Receber edição não abre o quadro, não permite mudar de lista nem arquivar/excluir globalmente.
  Mensagens antigas permanecem de leitura. Dados e notificações continuam por SSE.
- **Meu perfil**: foto com prévia, nome, área, biografia, e-mail; senha/login nas ações próprias.
  Usa a pessoa já vinculada, protege campos de administração e conflitos de versão.
- Importador **Demandas → Trazer do Trello**: JSON por quadro, prévia, confirmação transacional,
  token por conta, prevenção de duplicados e original preservado para download do dono. Importa
  listas/cartões/descrições/etiquetas/prazos/checklists/comentários/atividades/arquivados e registra
  membros/campos personalizados. **Anexos ficam como links HTTPS; binários ainda não são copiados.**
- **Migração dos dados reais pendente dos arquivos JSON do usuário**. API sem TRELLO_KEY/TOKEN
  no ambiente local; não foram inventados dados nem criados acessos de equipe automaticamente.
- Validação: **452 testes no SQLite**, **46 testes nas áreas alteradas em pg-mem**. PostgreSQL
  real continua impedido pela autenticação local já registrada anteriormente.
- `scripts/verificar-operacional.mjs`: QA visual reproduzível com banco temporário e Chrome
  headless; 25 capturas (1680/1440/390/360/844, claro/escuro e celular na horizontal), busca, arraste real e recebimento por
  SSE. Sem overflow horizontal de página e sem exceções JavaScript. Capturas ficam em `%TEMP%`.
- Nenhuma alteração no banco de produção; a migração é aplicada pelo fluxo normal ao iniciar.

### Correções do chat (22/10/2026, Codex)

- Chat ampliado para toda a folha, sem largura máxima nem a caixa interna com altura fixa.
  A lista e as mensagens têm rolagem própria; campo de envio sempre visível. Conferido em seis
  tamanhos no Chrome headless, de celular a monitor de 2560px, sem overflow da página.
- Demandas enviadas em **conversas individuais** aparecem automaticamente em Demandas →
  **Recebidas pelo chat**, com leitura do cartão original e sem abrir o quadro inteiro. Permissões
  já existentes do quadro são mantidas. Também entram na Visão geral, sem duplicar reenvios.
- Vínculo calculado pela mensagem (`dominio/demandas-chat.js`), sem migração ou cópia: vale para
  envios antigos. Limpar a conversa para si preserva a demanda; apagar a última mensagem de
  compartilhamento retira o acesso. Geral/equipes/grupos mantêm a regra anterior.
- Atualização por SSE ao receber, alterar e excluir cartão/lista/quadro; sinais do destinatário
  não revelam títulos privados. Oito testes novos em `test/demandas-chat.test.js`.
- Suíte SQLite: **438 testes passaram**; PostgreSQL simulado: **43 testes passaram** nas áreas
  alteradas. Recebimento automático também conferido no navegador com Demandas já aberta.
  PostgreSQL real: configuração local recusou a
  autenticação; não houve alteração de credenciais nem de banco de produção.

### Evoluções anteriores

- Receber prints das referências (morrow.to, cody.chop-chop.org/chat) e ajustar o desenho do chat.
- Responder a uma mensagem (citação) e fixar mensagem na conversa.
- Liberar as abas novas para a equipe e acompanhar o uso real no Render (memória e disco).

## Ideias para depois (não pedidas, só anotadas)

- Imagens nos trabalhos da esteira (reaproveitar `visoes/imagens.js`, como a agenda).
- Comentários no trabalho (hoje a conversa é no Chat da equipe).
- Visão geral: blocos arrastáveis/escondíveis por pessoa (o "dashboard" do Runrun).

## Como conferir rápido

```
npm test                       # suíte inteira (SQLite)
TESTE_BANCO=pg npm test        # pg-mem
npm run dev                    # http://127.0.0.1:8000 (usuário guilherme, banco db.sqlite3 local)
```
O `db.sqlite3` local já tem trabalhos, avisos e mensagens de exemplo (semeados à mão nesta sessão).
Fotos de tela: havia um `fotos.mjs` no scratchpad (Chrome headless por CDP, porta 8010);
se sumiu, refazer: sobe `iniciar()` com DEBUG, cria sessão com `contas.criarSessao`, põe o
cookie `sessao` e captura com `Page.captureScreenshot`.
