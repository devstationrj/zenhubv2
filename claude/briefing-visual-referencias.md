# Briefing visual: profundidade (21/10/2026)

Pedido do Guilherme, depois de olhar cinco sites de referência no navegador.
O que ele destacou foi a **profundidade** do Halcyon e do Mapa do Astro:
fundo escuro com atmosfera, camadas, tipografia grande, um acento quente.
Este arquivo resume o que cada referência tem de aproveitável, o que fica de
fora, e a direção para a Central de Marketing.

O visual de hoje ("editorial sereno", `painel.css`) é claro, de papel quente.
Ele não é jogado fora: vira o tema **Dia**. A direção nova entra como tema
**Noite**, e o padrão passa a ser Noite. A ideia do Halcyon de mudar o
visual pela hora do dia vale aqui: **Auto** escolhe Dia até as 18h e Noite
depois, e a pessoa pode fixar um dos dois (guardado no navegador, como já
se faz com o céu de estrelas em `static/js/estrelas.js`).

## As referências, medidas no navegador

### Mapa do Astro (mapadoastro.com.br) — a profundidade que ele mais gostou

- Fundo quase preto: `#040405`. Nada de cinza-chumbo: é noite.
- Céu de estrelas em canvas atrás de tudo; planetas em 3D entram pelas
  bordas da tela enquanto se rola. Os painéis são bordas finas
  (branco a 5-6%) sobre o preto, sem preenchimento.
- Título em **serifa**, enorme (o "ASTRO" tem ~240px), peso 500; a palavra
  importante do título em **âmbar** `#e8a25c` ("é **único**").
- Texto em sans (Montserrat), creme `#efe8dc`, nunca branco puro.
- Botão principal: âmbar sólido, texto escuro, caixa alta com tracking,
  cantos retos. Botão secundário: só contorno.
- Rótulos pequenos em mono ("12 min de leitura · 3 min de áudio").
- A frase de abertura é um fato ("Recrie o céu no momento em que você
  nasceu"), não uma saudação.

### Halcyon (halcyon.co.nz) — a outra profundidade

- Foto em tela cheia, escura, com a luz da cena fazendo o fundo; o texto
  senta por cima.
- Título gigante em grotesca (Monument Grotesk, 152px, peso 500) sobre a foto.
- **Modo por hora do dia**: Auto / Morning / Day / Evening / Night / Off, num
  painel pequeno no canto. A página inteira muda de luz. É a ideia que vira
  Dia / Noite / Auto na central.
- Rótulos e controles em **semi-mono** caixa alta pequena ("VIEW ALL M-TYPE
  SERIES", "LUMENS 900LM"). Botões retangulares, cantos retos, pretos ou
  só contorno.
- Fichas de produto: foto em fundo cinza `#eee`, nome em negrito, specs em
  mono. Nada de sombra; a separação é por tom e por linha de 1px `#e6e6e6`.

### ITSUA (itsua.com) — a ordem

- Página branca com **linhas verticais de grade** visíveis o tempo todo
  (colunas marcadas por hairlines `#d9dadd`), e cada seção separada por
  linhas, não por cartões.
- Seções numeradas em mono pequeno: "§ 01 — START HERE", "/start", "/work",
  "/reviews". Navegação também numerada: "[ 00 ] INDEX", "[ 01 ] WORK".
- Space Grotesk 120px, peso 500, tracking -4%. Rótulos em Berkeley Mono.
- Cada número grande tem a própria cor: azul `#2f4cff`, verde `#047857`,
  laranja `#b45309`, roxo `#a21caf`. Os destaques no texto são pílulas
  pastel (`#e6f7f1`, `#fff2e5`, `#eef1ff`) com a tinta forte da mesma cor.
- Cantos retos em tudo (`border-radius: 0`).

### Legency Media (legencymedia.com) — o acento elétrico

- Fundo `#f2f2f2`, azul elétrico `#0004f6` só nos botões e numa palavra do
  título. Cartão preto `#000` com os números grandes ao lado do título.
- Esfera em **halftone** (pontos azuis que se adensam) como imagem de
  fundo; seção escura com `radial-gradient` azul → quase preto.
- Botão principal: retângulo azul + um quadrado ao lado com seta "↘".
- PP Frama (87px, 500), rolagem suave (Lenis). Vidro: `backdrop-filter:
  blur(16px)` na barra de topo.

### Teamgate (teamgate.com) — o que **não** entra

Site de marketing de CRM: Poppins, laranja `#ffaa00`, cartões com sombra,
mascote, gradiente no botão. É o visual genérico de SaaS que o Guilherme
pediu para evitar. O que serve dali é só a régua de **estatísticas grandes
em linha** ("1 in 2 / 58% / 8x / 70%") e a ideia de marcar uma palavra do
título com uma faixa de cor atrás.

## A direção: "céu de trabalho"

Uma central escura, com o céu de estrelas que o login já tem atrás da área
de trabalho (hoje `data-ceu="discreto"` existe mas quase não aparece), os
painéis como bordas finas e vidro sobre a noite, títulos em serifa grande
com uma palavra em âmbar, rótulos em mono, e o azul da Zen só na ação.

### Tokens do tema Noite (proposta; ajustar no inspetor)

```
--ground:   #07090f    o céu (um fio de azul no preto do Astro)
--surface:  rgba(255,255,255,.035)   painel: vidro leve, com backdrop-filter: blur(14px)
--surface-2:rgba(255,255,255,.06)    campo, trilho, cabeçalho de tabela
--surface-3:rgba(255,255,255,.09)    item ativo do menu, botão secundário
--white:    #0d1118    o "cartão branco" dos gráficos vira o painel mais sólido
--line:     rgba(255,255,255,.08)    a única linha fina (as bordas dos painéis do Astro)
--line-strong: rgba(255,255,255,.18) contorno de campo e de controle
--ink:      #efe8dc    creme do Astro; nunca #fff em texto corrido
--ink-2:    #cfc9bd
--muted:    #9a958a    (≥ 4.5:1 sobre --ground)
--faint:    #7d786e
--accent:   #4f7cf5    o azul da Zen, aberto um passo para ler sobre o escuro
--accent-2: #6b92ff    hover
--accent-soft: rgba(79,124,245,.16)
--quente:   #e8a25c    o âmbar: UMA palavra do título, o número que pede atenção, o ponto "ao vivo"
--ok:  #5fbf86 / --warn: #e0a84a / --crit: #ef6a5e   (pílulas: tinta clara sobre a mesma cor a 14%)
--r: 6px  --r-sm: 4px  --r-xs: 2px  --r-pill: 999px   (cantos quase retos; pílula só em status)
--sombra-2: 0 24px 60px rgba(0,0,0,.55)   só o que flutua
--display: var(--serif)   Instrument Serif nos h1 (já carregada), 40-56px, peso 400
--mono: "JetBrains Mono", ui-monospace...   rótulos de seção, specs, horas, números pequenos
```

Orçamento de cor: âmbar em menos de 2% da tela; azul só em botão
principal, foco e linha de gráfico. Tudo o mais é tom sobre tom.

### O que muda em cada peça

- **Fundo**: o canvas `#ceu` passa a existir em toda tela logada, no modo
  `discreto` mas visível (estrelas pequenas, 30-40% de opacidade, lentas),
  mais um `radial-gradient` bem suave no canto superior esquerdo (azul da
  Zen a 6% → transparente), no jeito da seção escura do Legency.
- **Barra lateral**: senta no céu, sem fundo próprio; só uma hairline à
  direita. Os grupos ("Operação", "Conteúdo"...) ganham numeração em mono:
  `01 Operação`. Item ativo: `--surface-3` com cantos de 4px.
- **Título da página**: Instrument Serif 44-52px; a frase do dia continua
  embaixo em sans, e a **palavra-chave dela** (o número de prazos vencidos,
  por exemplo) vai em âmbar. Nada de saudação, nada de emoji.
- **Seções**: cabeçalho com numeração em mono (`§ 01 — Demandas`), o resumo
  ao lado em `--muted`, o link "abrir os quadros →" à direita. Separadas por
  hairline, não por caixa.
- **KPIs**: números em sans 32-36px peso 400 (regra do editorial sereno
  mantida), rótulo em mono 11px caixa alta com tracking 0.08em. O número
  crítico em âmbar ou `--crit`, nunca os outros.
- **Painéis e listas**: borda `--line` + `--surface`, blur. Sem sombra em
  repouso. Hover: a borda sobe para `--line-strong`.
- **Gráficos**: linha no azul com um brilho (`filter: drop-shadow(0 0 6px
  rgba(79,124,245,.45))`), área com gradiente azul 18% → 0. Grade em
  `--line`. Valores em mono.
- **Botões**: cantos 6px, altura 38px. Principal: azul sólido, texto branco.
  Secundário: contorno `--line-strong`, fundo transparente. O botão "Nova
  demanda" pode ganhar o quadrado com seta do Legency (opcional, se couber
  no React de `frontend/react/acoes.jsx`).
- **Pílulas de status**: cor a 14% + tinta clara da mesma cor + borda 1px da
  cor a 30%. Radius 999.
- **Quadros (Trello)**: as colunas são `--surface-2` com borda; os cartões
  `--surface` com blur; arrastar levanta com `--sombra-2`.
- **Login**: já é a referência. Ajustar a família da frase para a mesma
  serifa do painel (hoje é Big Shoulders Display) para o login e o painel
  serem a mesma casa; o eco borrado (`data-eco`) fica.
- **Seletor Dia / Noite / Auto**: um controle pequeno no rodapé da barra
  lateral (perto de "Sair"), três segmentos em mono. Guarda em
  `localStorage` (`central-zen:tema`), aplica `data-tema` no `<html>` antes
  do CSS pintar (script inline no `<head>` de `base.html`, para não piscar).
  Auto: Dia das 6h às 18h, Noite fora disso; recalcula a cada minuto.

### O que fica como está

- O tema Dia inteiro (`painel.css` de hoje) vira o bloco
  `:root[data-tema="dia"]`. Os tokens de Noite entram em `:root` (padrão) e
  o `color-scheme` acompanha.
- Famílias: Instrument Sans e Instrument Serif já carregadas; só entra uma
  mono (JetBrains Mono, pesos 400 e 500) no `<link>` de `base.html`.
- A estrutura das telas, os parciais, o React dos botões, o Tailwind só na
  Visão geral (prefixo `tw:`, `npm run build` gera `visao-tailwind.css`, e
  `test/tailwind.test.js` acusa arquivo velho).
- Backend intocado.

## Como medir

1. Antes de mexer: `git status` mostra o "editorial sereno" ainda sem
   commit. Fazer o commit primeiro ("Tema Dia: editorial sereno") para a
   comparação valer.
2. Subir a amostra (`claude/amostra-visual.local.md` explica a conta e a
   porta) e tirar os prints de antes.
3. Aplicar os tokens de Noite e o seletor; rodar `npm run build` e
   `npm test`.
4. Prints de depois, nas três larguras. Conferir contraste (`--muted`
   sobre `--ground` ≥ 4.5:1), o céu parado com `prefers-reduced-motion`,
   e que nada pisca ao carregar com Noite fixado.
5. Olhar as duas referências de novo ao lado dos prints: o Astro para o
   fundo e o título, o Halcyon para os rótulos em mono e os controles.

## Rodada 2 (21/10/2026, à noite): Legency, Trafft e Vexel, com o taste-skill

Depois da primeira rodada o Guilherme pediu que a central parecesse mais com o
Legency e mandou mais duas referências fortes: o Vexel (tranquil-495tmg.peachworlds.com,
escuro, vidro e pontos azuis brilhantes, DM Sans) e o Trafft (trafft.com, claro, azul
`#0056e5` sobre branco, tinta azul-marinho, cartões brancos). Desta vez o trabalho passou
pelo taste-skill (`references/app-screens.md`, regras de tela de app):

- Estilo escolhido: **achromatic-ledger** (seed 1797845310, folha em
  `.taste-skill/direction.json`; a folha anterior, editorial-greeting, ficou em
  `.taste-skill/direction-editorial-greeting.json`). Motivo: a central é uma tela de
  trabalho lida todo dia; o cromo sem cor deixa o azul só na ação e no dado, e o cartão
  preto do Legency vira a "cara" (os KPIs).
- Mantido da marca (`--keep palette,type`): o azul elétrico do Legency `#0004f6` no lugar
  do primário quase-preto do estilo, e a DM Sans (a face do Vexel, parente da PP Frama do
  Legency) como a única família. Os dois são desvios declarados do estilo.
- O que saiu, por regra de app: vidro, brilho na linha do gráfico, degradê no fundo,
  rótulos em mono e em caixa alta espaçada, numeração de seção (§ 01), título de 48px
  em serifa, âmbar (o inspetor leu creme + âmbar como "paleta de assistente").
- O que entrou: fundo `#f2f2f2`, cartões brancos com borda `#e6e6e6` e sem sombra, cantos
  8/6/4, o cartão preto com os números grandes, o botão azul com o quadrado da seta,
  o secundário branco com contorno, títulos 28/18/16 em peso 600, pílulas pálidas com
  tinta escura, seletor de frentes rolando de lado no celular.
- Tema Noite refeito no mesmo desenho: preto neutro, superfícies opacas, o cartão de
  números invertido (branco), o céu de estrelas atrás (referência Vexel, sem o brilho).

Medições (`inspect.mjs --app`, Visão geral, 1440/768/390):

| | antes (Noite da rodada 1) | depois (Dia) |
|---|---|---|
| FAIL | 3 (rótulos miúdos em caixa alta, botão com brilho, paleta creme+âmbar) | 0 |
| WARN | 4 | 1 (4 de 10 blocos no primeiro ecrã; defendido: o seletor filtra a página por frente) |
| lint | 5 FAIL | 0 FAIL (o degradê do login marcado `taste-skill-ignore`: o login é página, não app) |

Prints: `.taste-skill/legency-before/` e `.taste-skill/legency-after/`.

## Rodada 3 (21/10/2026): o esqueleto e as abas

Pedido: reformular o esqueleto e o lugar das abas, pelas referências e pelo skill. O
taste-skill (`references/app-screens.md` §3) tem cinco esqueletos medidos em 23 telas:
plano aberto (o que a central tinha), moldura e folha (8 de 23), T com réguas, trilho de
ícones e sem barra lateral. As referências: Legency e Trafft são sites, com navegação no
topo; o Vexel mostra o próprio app com barra lateral rotulada e barra do topo.

Escolha: **moldura e folha** (`framed-sheet`, variante 1). Motivos:
- é o que mais se aproxima do Legency: branco sobre `#f2f2f2`, sem sombra;
- é o esqueleto mais comum do estudo, e o skill só recomenda navegação no topo para
  cinco destinos ou menos; a central tem dez, em quatro grupos;
- a barra do topo ganha um papel real (a trilha, a ação principal, o tema), e a folha dá
  à tela um recorte que o plano aberto não tinha.

O que mudou (`base.html`, `_navegacao.html`, `painel.css`, `area-trabalho.css`):
- barra lateral de 228px na cor do fundo, sem linha à direita, marca com 48px de altura;
- barra do topo de 48px na mesma cor, sem linha: trilha à esquerda, "Somente leitura",
  a ação principal e o seletor Auto/Dia/Noite à direita (saiu do pé da barra lateral);
- a folha: `main.folha`, branca, borda `#e6e6e6`, cantos 16px, 8px de folga à direita e
  embaixo; o título dentro dela a 24px;
- no celular a moldura some, a folha vira a tela, a barra do topo fica com a ação e o tema.

Inspetor (`inspect.mjs --app`, Visão geral): **0 FAIL, 0 WARN** nas três larguras. A folha de
direção (`.taste-skill/direction.json`) registra o esqueleto novo; o anterior (plano aberto)
ficou como alternativa.

## Rodada 4 (21/10/2026): o login

O login entrou na mesma casa: a folha branca sobre o fundo, dividida em dois. À esquerda
o cartão preto com a marca, a frase "Da ideia ao resultado, tudo em um só lugar." (DM Sans
600, 40px, duas linhas) e uma frase de apoio; à direita a caixa de entrar com os campos e
o botão azul com o quadrado da seta. Segue os dois temas (carrega `tema.js`): no Noite o
cartão inverte para branco e o céu de estrelas fica atrás, denso. Saíram o degradê, o
vidro, o brilho da frase, a Big Shoulders Display e a Rubik (regras de página do
taste-skill). Lint: 0 FAIL. Inspetor: só o aviso do título a 40px, defendido porque o
login é página, não tela de app. Prints em `.taste-skill/login-after/`.
