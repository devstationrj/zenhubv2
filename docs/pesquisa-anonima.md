# Pesquisa anônima na tela de login (repasse para o Claude Code)

Repositório: `C:\Users\guilh\Documents\central-zen`. Data: 10/11/2026.
Leia antes `DOCUMENTACAO.md` e `RETOMAR.md` (o `CLAUDE.md` inclui os dois).

## O pedido

> "Adicione na Central Zen um botão no canto direito superior da tela de login para realizar a
> pesquisa anônima."

Um botão **"Pesquisa anônima"** no canto superior direito da **tela de entrar**
(`frontend/templates/paginas/entrar.html`). Ele abre a pesquisa de satisfação gamificada (o "Pulso da
equipe") **sem login**: quem responde não entra com conta nenhuma, e é isso que garante o anonimato.
O resultado aparece num painel **dentro** do Zen Plus, só para quem administra.

## Por que dentro do Zen Plus, e não um link para o protótipo

O protótipo está publicado como artifact do Claude
(`https://claude.ai/artifact/NHHSZ5ALayaWXyRU9JBqUz`). Ele **não serve** para a equipe: para responder,
cada pessoa precisa de conta no claude.ai, na organização certa, com acesso de Colaborador, e lá a
plataforma não deixa "enviar sem poder ler" as respostas dos outros. Use-o só como **referência visual e
de comportamento**. O código-fonte dele está ao lado deste arquivo:

- `docs/pesquisa-anonima-pulso-referencia.jsx`: as fases, as perguntas, o XP, as conquistas e o painel;
- `docs/pesquisa-anonima-jogo-referencia.css`: os botões de jogo (a peça que afunda ao clicar).

O que muda ao trazer: o `db` do artifact (`window.claude.use("db")`) vira rotas do servidor e uma
tabela; o visual já está nos tokens do `painel.css`.

## O que construir

### 1. O botão na tela de entrar

- No `entrar.html`, um link (não botão de formulário) **fixo no canto superior direito da tela**, fora da
  `.login-folha`, por cima do céu: `<a class="login-pesquisa" href="{{ url('pesquisa') }}">`.
- Texto: **"Pesquisa anônima"**, com um ícone de máscara ou de balão, no SVG inline, como os do
  `_icones.html`. No celular, só o ícone com `aria-label`.
- Visual: pílula (`--r-pill`), fundo `--accent` e texto branco no Dia; no Noite, o mesmo token.
  Tem que aparecer sobre o céu nos dois temas. Foco visível. Nada de script inline (a CSP barra): o link
  funciona sozinho.
- Coloque o mesmo link no `pedir_acesso.html`, que divide o visual com o login.

### 2. A página da pesquisa (pública, sem login)

- Rota nova em `backend/web/rotas.js`: `pesquisa: "/pesquisa/"`. GET mostra, POST grava. **Fora do
  `exigirLogin`**, como `entrar` e `pedir_acesso`.
- Template `frontend/templates/paginas/pesquisa.html`, na mesma casa do login (`pagina-acesso`,
  `data-ceu="forte"`, `tema.js` antes do CSS). **Sem JavaScript, ela continua funcionando:** o
  servidor manda o formulário inteiro (estrelas viram `radio`, a escala 0–10 também) e um POST comum.
- **Ilha React** `frontend/fonte/pesquisa.jsx` → `static/js/pesquisa-react.js` (entra no `PACOTES` do
  `construir.mjs`, como `graficos.jsx`). Ela assume o formulário (`data-pesquisa-react`) e acrescenta a
  parte de jogo da referência: as fases no mapa de constelação, XP, nível, "+100 XP" no clique,
  conquistas, a tela "Missão cumprida" e a chuva de estrelas no fim. **O envio continua sendo o POST do
  formulário**, com o `_csrf`. Sem framer-motion: só CSS e `requestAnimationFrame`, como no `graficos.jsx`.

**As perguntas (versão final, 10/11/2026):**

| Fase | Pergunta | Tipo | Obrigatória |
|---|---|---|---|
| Ponto de partida | Quanto você está satisfeito em trabalhar aqui hoje? | estrelas 1–5 | sim |
| Ponto de partida | De 0 a 10, quanto você indicaria a Zen para um amigo trabalhar? | escala 0–10 | sim |
| Equipe | Como está o clima com a equipe? | estrelas | sim |
| Equipe | A liderança deixa claro o que se espera de você? | estrelas | sim |
| Equipe | Você se sente reconhecido pelo que entrega? | estrelas | sim |
| Mensagem final | Você participa do plano de saúde da empresa? (Participo · Não participo · Quero participar · Prefiro não responder) | escolha única | sim |
| Mensagem final | O que faria seu trabalho ficar melhor? | texto (até 1.500) | não |

Saíram, a pedido do usuário: as fases **Arsenal** e **Power-ups** e a pergunta de **área**. Não as traga
de volta. **Em 24/11/2026 saiu também tudo do plano de saúde** (a pergunta, as observações, a pizza do
painel e a coluna do CSV); o que este documento diz sobre `plano` ficou só como histórico.

**A abertura** mostra dois quadros, lado a lado:

- **Anônima**: "A resposta é gravada sem o seu nome, sem a sua conta e sem data. Ninguém, nem a liderança,
  consegue saber quem respondeu o quê."
- **Temporária**: "Esta pesquisa fica no ar só por um período. Depois ela sai, e o painel guarda apenas os
  números somados." **Sem data de fechamento na tela** (pedido explícito).

### 3. O anonimato (a parte que não pode errar)

- Tabela nova, migração **`0036_pesquisa_anonima`** (a última é a 0035; confira antes):
  `core_respostapesquisa (id, ciclo TEXT 'AAAA-MM', satisfacao, enps, clima, lideranca,
  reconhecimento INTEGER, plano TEXT, comentario TEXT)`. **Sem** conta, sem pessoa, sem IP, sem
  user-agent e sem `criado_em`. Só o mês (`ciclo`) diz quando foi.
- Nada de log com o conteúdo: o `registrar` não imprime o corpo do POST da pesquisa.
- **Uma resposta por pessoa**, sem saber quem é: depois do envio, um cookie `pesquisa_respondida=<ciclo>`
  (HttpOnly, SameSite=Lax, até o fim do mês) faz a página mostrar "Você já respondeu este mês". É uma
  trava leve, de propósito: guardar qualquer coisa que identifique a pessoa (IP, conta) quebraria o
  anonimato. Escreva isso no `DOCUMENTACAO.md`.
- Contra robô e enxurrada: o `LimiteDeTentativas` (`backend/web/seguranca.js`) por IP **só na memória**
  (o IP nunca vai para o banco), por exemplo 5 envios por hora. CSRF como no login.
- Validar no servidor: notas inteiras 1–5, eNPS 0–10, `plano` dentro das quatro opções, comentário
  aparado e com no máximo 1.500 caracteres. Comentário vazio vira `NULL`.

### 4. O painel de resultados (com login, só Administração)

- Uma seção na aba **Métricas** (mais uma escolha no seletor, `?fonte=pesquisa`) **ou** uma aba
  "Pesquisa" só para quem administra. Decida com o Guilherme; o mais simples é a seção nas Métricas.
- Use as peças que já existem (10/11/2026): a régua `.kpis` (Respostas, Satisfação média, **eNPS** =
  %promotores 9–10 − %detratores 0–6, Índice de clima = média das 4 notas levada a 0–100), o macro
  **`pizza`** para o plano de saúde e as notas por dimensão em barras ou na distribuição 1–5. Filtro
  por ciclo (mês).
- **Mínimo de 3 respostas** para mostrar qualquer número do ciclo: com menos, "Poucas respostas para
  mostrar sem identificar ninguém".
- Comentários **em ordem aleatória** (ordene por `id` sorteado, ou embaralhe), **sem** as notas ao lado: a
  ordem de chegada e a nota junto do texto entregam quem escreveu numa equipe pequena.
- "Copiar dados (CSV)" pode ficar, com as mesmas colunas da tabela.

### 5. Testes (`test/pesquisa.test.js`)

- A tela de entrar tem o link para `/pesquisa/` e nenhum script inline.
- `/pesquisa/` abre **sem login**; o POST sem CSRF é recusado; o POST válido grava **uma linha sem nenhum
  dado de conta**. Confira as colunas da tabela no teste: se alguém acrescentar `conta_id` ou `criado_em`,
  o teste quebra.
- Depois de enviar, o cookie faz a página dizer "Você já respondeu este mês".
- Valores fora da faixa e `plano` desconhecido são recusados com mensagem clara.
- O painel exige login **e** Administração; com 2 respostas não mostra números, com 3 mostra.
- O pacote `pesquisa-react.js` está em dia (`test/react.test.js` já confere tudo do `PACOTES`).

### 6. Ao terminar

- `npm run build`, `npm test`, `npm run lint`.
- `DOCUMENTACAO.md` (a pesquisa, o anonimato, o cookie, o mínimo de 3) e `RETOMAR.md`.
- **Não faça push sem o Guilherme pedir:** todo push no `separa-backend-frontend` tira o Render do ar por
  1–2 minutos.

## O que já existe e ajuda

- `backend/web/graficos.js` → `pizza()` e `montanha()`; macros `parciais/_pizza.html` e
  `parciais/_montanha.html`; a ilha `frontend/fonte/graficos.jsx` anima as duas sozinha onde
  `graficos-react.js` é carregado (`base.html`, abas `metricas` e `visao`).
- `frontend/fonte/login.jsx`: modelo de ilha numa página **sem login** (formulário pronto no servidor,
  React por cima, POST comum, CSRF em `data-csrf`).
- Tokens de cor e o céu: `painel.css` (`--accent`, `--serie-*`, `--destaque-*`, `.pagina-acesso`).
