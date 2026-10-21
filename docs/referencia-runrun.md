# Referência: Runrun.it — o que copiar, o que adaptar

Estudo feito em 21/10/2026 a partir do site, da central de ajuda e de 15 capturas de tela
do produto (guardadas fora do git, em `.claude/notas/referencias/runrun/`). Serve de base
para a reformulação do operacional da Central (Esteira, Pauta, Quadro, Zen Fluxo, Mural,
Equipes, Chat).

## 1. Como o Runrun.it é organizado

**Navegação de primeiro nível** (barra do topo, azul-marinho `#1d3b5a`, 48px):
`Quadros · Empresa · Equipes · Eu · Mural`, a busca global no meio, à direita os ícones
(ajuda, histórico, notificações, configurações), o botão **Nova tarefa** (azul `#1d7cd4`, com
seta de opções) e o avatar da conta. Cinco destinos só. Tudo o mais é segundo nível.

**Segundo nível dentro de um quadro** (barra branca, 44px): nome do quadro com seta
(troca de quadro + "Novo quadro"), e as **visões do mesmo quadro** como abas:
`Kanban · Lista · Gantt · Calendário · Formulários · Dashboard · Anexos`. À direita:
`Automações (n)`, `Campos`, o olho ("Personalizar cards") e a engrenagem (configurações).

**Barra lateral do quadro** (esquerda, recolhível): filtros. Subtarefas, filtros salvos,
filtros ativos e filtros avançados (título, ID, clientes, grupos, projetos, equipes, tipos,
tags, pontos, alocados, criado por).

Ideia central: **um objeto (o quadro) com várias visões**, não uma tela por visão. É o que
a Central precisa para Esteira, Pauta, Quadro e Fluxo: são visões de uma mesma coleção de
cartões, não quatro cadastros.

## 2. O quadro (Kanban)

- Fundo da área: branco. Cada **etapa** é uma coluna de fundo cinza-azulado claro
  (`#eef2f6`), cantos de 6px, 280px de largura, com cabeçalho: nome, "i" de descrição,
  "…" de ações, e uma linha de contadores (tarefas, horas, pontos, alertas).
- Etapas **abertas** são cinza-claras; etapas **entregues** (fim do fluxo) são um cinza
  um passo mais escuro (`#dfe6ee`) e os cartões nelas ficam apagados.
- No rodapé de cada etapa: `+ Adicionar tarefa`. Na última posição: `Criar nova etapa`.
- Cartões brancos, sombra leve, 8px de folga. Anatomia, de cima para baixo:
  1. **Barrinhas de cor** no topo (tags/tipo: 3 a 4 traços finos coloridos).
  2. Selos retangulares pequenos em caixa alta (cliente, projeto, tipo, pontos), cada
     um com fundo pastel e texto escuro.
  3. `#id` cinza + **título** em negrito.
  4. Linha de pessoas: avatares redondos de 24px (iniciais coloridas), e à direita a data
     (`27 set`, vermelha se atrasada) e a **bandeira** (vermelha = urgente).
  5. Rodapé: play + cronômetro (`▶ 04:19:43`), subtarefas (`↳ 0/2`).
  6. **Linha de progresso** na borda inferior (vermelha = atrasada, laranja = em risco,
     verde = em dia).
- Estado de aprovação como faixa no topo do cartão: `REPROVADO` (vermelho),
  `APROVADO` (verde), `PENDENTE` (cinza).
- Cartão atrasado: fundo rosa-claro inteiro (visto no Mural).
- Subtarefa: seta `↳` antes do título.

## 3. Calendário do quadro

- Barra: `Hoje`, `<` `>`, o período (`16 Jun 2025 – 22 Jun 2025`), e à direita o seletor
  **Dia · Semana · Mês · Agenda** (a "Agenda" é lista cronológica).
- Semana: colunas por dia, faixa de "dia inteiro" no topo com barras coloridas que
  atravessam os dias (cor = tipo da tarefa), grade de horas embaixo, linha vermelha na
  hora atual, dia de hoje com fundo azul bem claro e a etiqueta "Quarta" em azul.
- Só entra no calendário quem tem data de início ou de entrega.

## 4. Projetos

- Tela de projetos: lista **agrupada por cliente** (acordeão), cada projeto com uma
  barra tripla: verde (entregue), amarelo (em desenvolvimento), vermelho (na fila).
- Página do projeto: título grande, trilha `Clientes > Projeto`, abas
  `Descrição · Estatísticas · Tarefas · Anexos`, e à direita os botões de **chat do
  projeto**, ajuda e "…". Estatísticas: início/prazo, custo/orçamento, barras de
  tarefas e horas com porcentagem, gráfico burnup, "Envolvidos" com os avatares.
- Chat do projeto tem dois espaços: "Membros do projeto" e "Convidados".
- "Lista rápida de projetos" no dashboard: nome, atividade por dia (mini-barras),
  horas, % de horas e tarefas, data de entrega. Vermelho = atrasado, laranja = atraso
  estimado, cinza = sem tarefas.

## 5. Equipes e permissões

- Equipe = área/setor (Atendimento, Marketing, Suporte). **Uma pessoa pode estar em
  várias equipes.** Cada equipe tem **um líder** e membros. Quem está na equipe vê as
  tarefas de todos da equipe.
- Quatro tipos de usuário: **Admin** (tudo, inclusive "Administrar" no menu), **Gestor**
  (vê todas as equipes e relatórios), **Líder de equipe** (só a própria equipe),
  **Colaborador** (só as próprias tarefas e as dos colegas de equipe).
- Em cada quadro, o participante é **Editor**, **Membro** ou **Membro restrito**
  (só nas tarefas em que está envolvido). Pode-se adicionar **usuários ou equipes
  inteiras** ao quadro.
- Mural: Admin e Gestor veem todas as equipes; Líder e Colaborador só as suas.

## 6. Mural

Espaço de comunicação: para toda a empresa ou para uma equipe. É o que mais se
aproxima do "chat" pedido; o Runrun.it não tem chat 1:1, só comentários na tarefa, chat
do projeto e o Mural.

## 7. Visual (medido nas capturas)

| Peça | Runrun.it |
|---|---|
| Barra do topo | azul-marinho `#1d3b5a`, texto branco, item ativo com sublinhado azul |
| Ação principal | azul `#1d7cd4`, retangular, cantos 4px, texto branco em negrito |
| Fundo da tela | branco; colunas em `#eef2f6`; entregues em `#dfe6ee` |
| Cartão | branco, cantos 4px, sombra `0 1px 2px rgba(0,0,0,.12)` |
| Selos | pastel (azul-claro, rosa, lilás, verde-claro, laranja-claro) com texto escuro, caixa alta 10px |
| Avatares | círculos 24px, cor sólida por pessoa, iniciais brancas |
| Alertas | vermelho `#e5382e` (atraso, urgente, reprovado); verde `#2bb673` (aprovado, em dia); laranja (risco) |
| Fonte | grotesca (Inter/Open Sans), 13–14px no corpo, títulos 20–24px |
| Modal | branco, cabeçalho com título e "×", lista à esquerda e conteúdo à direita, botões `Cancelar` (claro) e `Salvar` (azul) à direita |

## 8. Tradução para a Central

| Pedido do Guilherme | Como fica, tomando o Runrun.it de referência |
|---|---|
| **Esteira** | o quadro Kanban com etapas (abertas e entregues), contadores no cabeçalho e cartão com barrinhas de cor, selos, avatares, prazo, bandeira e linha de progresso |
| **Pauta** | a visão **Lista** do mesmo quadro (tabela com colunas: título, etapa, responsáveis, prazo, prioridade) |
| **Quadro** | o quadro pessoal de hoje (Demandas), que vira um quadro como os outros, só que privado |
| **Zen Fluxo** | a visão de etapas em sequência (o "fluxo de trabalho" do Runrun: etapas interligadas, quem recebe em cada passo) |
| **Mural** | o Mural: avisos para toda a empresa ou para uma equipe |
| **Chat** | além do Mural, conversa por equipe, entre equipes e 1:1, em tempo real (o Hub de eventos já existe) |
| **Agenda com calendário** | a visão **Calendário** (Dia · Semana · Mês · Agenda), cartão pessoal ou compartilhado com uma equipe |
| **Projetos e arquivos separados** | tela de Projetos com capa/imagem por cartão, cor, borda e fonte do título personalizáveis; Arquivos em tela própria, estilo Drive |
| **Equipes** | cadastro de equipe com líder e membros; pessoa em várias equipes; equipe inteira pode entrar num quadro; diagrama na Administração |
| **Permissões** | manter os três grupos e acrescentar o papel por quadro (Editor / Membro / Restrito) e o líder por equipe |
| **Visão geral** | o Dashboard: blocos arrastáveis, cada pessoa com o seu, respeitando o que ela pode ver |

## 9. O que **não** copiar

- Cronômetro e custo por hora: a Central não controla horas trabalhadas.
- Clientes como agrupador: a Zen é a única "cliente"; o agrupador é a **equipe**.
- Automações e formulários externos: etapa 3 ou depois.
- A barra do topo como navegação principal: a Central já decidiu barra lateral
  (dez destinos). Copiar a **barra de visões do quadro** (segundo nível), não a do topo.
