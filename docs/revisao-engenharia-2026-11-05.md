# Revisão de engenharia — 05/11/2026

Três passagens sobre o branch `separa-backend-frontend` (HEAD `c1f489f`), com as skills de
engenharia: revisão de código da rodada de 04/11, auditoria de dívida técnica e checklist de
deploy. Este arquivo é o resultado. Correções aplicadas em 05/11, depois da revisão: o item 1 da revisão de código
(`limparUsosDaCor` passou a cobrir `core_etapa` e a rodar numa transação, com teste em
`test/alcance-equipe.test.js`) e o item 2 da dívida técnica (`npm audit fix`: Express 5.3.0,
body-parser 2.4.0, qs 6.17.1; `npm audit --omit=dev` sem avisos). Só o `package-lock.json` mudou.

---

## 1. Revisão de código — commits de 04/11 (`82bc738..c1f489f`)

Escopo: alcance por equipe (projetos, arquivos, fontes de Métricas), hierarquia do organograma,
arraste de pessoas e equipes, paleta de cores. 37 arquivos, +1.855 / −172 linhas.

### Resumo

Código consistente com as regras do projeto: a regra de alcance mora num módulo só
(`alcance-equipe.js`), todo SQL é parametrizado, 404/403/409 seguem a convenção, CSRF e
`X-Requested-With` nas rotas de arraste, nomes vão ao DOM por `textContent`, o hexadecimal da
paleta é validado no formulário e de novo ao gerar o CSS. Testes cobrem as rotas novas.
Nenhum problema crítico. Uma falha funcional e algumas melhorias.

### Problemas

| # | Arquivo | Linha | Problema | Gravidade |
|---|---|---|---|---|
| 1 | `backend/dominio/paleta.js` | 44 | `limparUsosDaCor` não inclui `core_etapa`, mas o campo `cor` da etapa tem `paleta: true` (`modelos.js:221`). Apagar uma cor usada por uma etapa deixa `cor = p<id>` sem classe CSS: a coluna da esteira fica sem cor. | 🟠 Alta |
| 2 | `backend/web/definicoes.js` | 46–51 | `exigirEquipeDeQuemNaoAdministra` vale também ao **editar**. Quem não administra e está numa equipe, ao corrigir qualquer campo de um projeto legado "toda a empresa", é obrigado a escolher a equipe dele, e o projeto some para as outras equipes. Decidir: exigir só ao criar, ou aceitar o valor atual (nulo) ao editar. | 🟡 Média |
| 3 | `backend/dominio/equipes.js` | 188 | `salvarEquipe` grava `pai` sem conferir ciclo. O formulário filtra as opções (própria e descendentes), mas dois administradores em paralelo podem gravar A abaixo de B e B abaixo de A. `arvoreDeEquipes` tolera e `moverEquipe` já tem `ehDescendente`: reusar a checagem na gravação. | 🟡 Média |
| 4 | `backend/dominio/paleta.js` | 43–47 | `limparUsosDaCor` roda fora da transação da exclusão (gancho `aoExcluir`, `paginas.js:266`) e sem transação própria: cinco `UPDATE` soltos. Falha no meio deixa parte dos registros apontando para uma cor que já não existe. | 🟡 Média |
| 5 | `backend/dominio/configuracao.js` / `alcance-equipe.js` | 62 / 21 | A checagem "administra tudo" (`is_superuser || (Array.isArray(grupos) && podeAdministrar)`) está duplicada, e `fontesDaConta` resolve as equipes da conta por SQL próprio (via `usuario_id`) enquanto `alcanceDaEquipe` usa `responsavel.id` + `equipesDaPessoa`. Dois caminhos para o mesmo fato tendem a divergir. | 🟡 Baixa |
| 6 | `backend/web/visoes/esteira.js`, `paginas.js`, `app.js` | vários | `alcanceDaEquipe` é recalculado mais de uma vez no mesmo pedido (lista + `podeMexer`; cada rota da esteira chama `alcance(req)` e um `repositorio.obter(projeto)` extra), e `coresPersonalizadas` roda em toda página inteira e de novo dentro de `listarEquipes`. Guardar em `req` (por pedido) ou em memória com invalidação no assunto `administracao`. | 🟡 Baixa |
| 7 | `backend/web/visoes/administracao.js` | 95–98 | O cálculo das equipes "abaixo" é uma BFS numa linha dentro da rota e chama `listarEquipes` (que carrega membros) só para isso. Extrair `descendentesDe` em `equipes.js`. | 🟢 Estilo |
| 8 | `backend/banco/esquema.js` | 754–756 | O comentário "O Mural em carrossel" ficou sobre `ddlAlcancePorEquipe`; `ddlMuralCarrossel` ficou sem doc. | 🟢 Estilo |

### Lacunas de teste

- Apagar uma cor da paleta usada por etapa, projeto, quadro, lista e anotação (cobre o #1).
- Edição de projeto legado por quem não administra (cobre o #2).
- Ciclo em `salvarEquipe` (cobre o #3).

### Veredito

**Aprovar com ajustes**: corrigir o #1 antes de subir (é visível para a equipe); decidir o #2.

---

## 2. Dívida técnica

Medições de 05/11: 97 módulos de backend (15.976 linhas), 4.483 linhas de JS do navegador sem
módulos, 2.701 de CSS, 85 templates, 29 migrações, 56 arquivos de teste (580 casos),
`npm run auditar` passa em 9 s. Prioridade = (Impacto + Risco) × (6 − Esforço).

| # | Cat. | Onde | O que | I | R | E | Prio |
|---|---|---|---|---|---|---|---|
| 1 | Infra | `scripts/backup.sh`, `render.yaml` | Backup só existe no fluxo da VPS e fica no mesmo servidor. No Render, que é o destino em uso, não há rotina de backup do PostgreSQL nem do disco `media/` (artes irrecuperáveis). | 5 | 4 | 2 | **36** |
| 2 | Deps | `express` 5.2.1 | `npm audit --omit=dev`: **1 alta** (body-parser, DoS) + 1 moderada (qs). Corrige com `npm update express` (5.3.0). A documentação diz "zero avisos". | 3 | 4 | 1 | **35** |
| 3 | Infra | `master` × `separa-backend-frontend` | 77 commits numa branch longa; `master` parado em 25/09 com o layout antigo. `render.yaml` tem `autoDeploy: true` sem dizer o branch. | 3 | 4 | 1 | **35** |
| 4 | Infra | sem `.github/workflows` | Nenhum CI: testes, auditoria, build e a checagem de bundle velho só rodam na máquina de quem commita. | 4 | 4 | 2 | **32** |
| 5 | Testes | `test/apoio-web.js`, `npm run test:pg` | Produção é PostgreSQL, a suíte roda em pg-mem (sem rollback, sem escape de `LIKE`). O `test:pg` real não roda há semanas ("autenticação local", RETOMAR). | 4 | 4 | 2 | **32** |
| 6 | Infra | `iniciar.js`, systemd | Nenhum monitoramento: só `Restart=always` e `console.*`. OOM no Render ou disco cheio só aparecem quando alguém reclama. `/saude/` existe mas ninguém o observa. | 3 | 3 | 2 | **24** |
| 7 | Arquit. | `migracoes.js`, `iniciar.js:31` | Migração roda no boot, sem volta nem ensaio; falha = painel não sobe. A 0029 foi aplicada pela metade no SQLite local e completada à mão: o runner não detecta DDL parcial. | 3 | 3 | 2 | **24** |
| 8 | Infra | `render.yaml` (Virgínia) × decisão LGPD | Dois destinos com premissas opostas; o ativo é o Render (EUA) enquanto a documentação decide Brasil. Precisa fechar antes de a Central encostar nos leads. | 4 | 3 | 3 | **21** |
| 9 | Código | 8 arquivos com 403/404/409 à mão | A convenção "404 para quem não vê, 403 para quem só vê, 409 desatualizado" é repetida rota a rota, sem helper nem teste transversal. | 2 | 3 | 2 | **20** |
| 10 | Docs | `DOCUMENTACAO.md` (1.251 l.) + `RETOMAR.md` (673 l.) | ~1.900 linhas entram em todo contexto; mistura regra vigente com histórico e já tem pontos desatualizados (90→97 módulos, "zero avisos"). | 3 | 2 | 2 | **20** |
| 11 | Testes | `consultas.js`, `definicoes.js`, `acesso-abas.js`, `servicos.js` | Suíte quase toda ponta a ponta (sobe app + banco por arquivo): lenta, sem cobertura medida, regras centrais só testadas pela tela. | 2 | 2 | 2 | **16** |
| 12 | Código | `registrarDemandas` (579 l.), `registrarChat` (429), `registrarAdministracao` (404), `criarGravacoesDosQuadros` (364) | Cada tela é uma closure com todas as rotas; nada se testa isolado. | 3 | 2 | 3 | **15** |
| 13 | Docs | `RETOMAR.md` | Diário de 20+ rodadas com contagens de testes; "pendente de aprovação" já commitado. Deveria ser uma tela: estado atual + próximos passos. | 2 | 1 | 1 | **15** |
| 14 | Deps | Node 24 local × 22 no Render; sem `.nvmrc` | Majors diferentes (`node:sqlite` muda); 9 pacotes com patch pendente. | 1 | 2 | 1 | **15** |
| 15 | Arquit. | `servicos.js` + 3 `criarGravacoes*`; `hub.publicar` em 15 arquivos | A doc diz "toda gravação passa por `servicos.js`", mas há quatro caminhos e dezenas de `publicar` soltos nas visões. | 3 | 3 | 4 | **12** |

Abaixo do corte: `area-trabalho.css` com 1.618 linhas, 133 hex literais e 11 `!important`;
9 scripts de QA com Chrome só manuais; 3 stacks de frontend (CSS puro, 3 ilhas React, Tailwind
numa tela) com bundles no git; hub em memória de um processo (decisão documentada).

### Plano em três fases

**Fase 1 — portas que custam caro (1 a 2 dias, sem tocar em feature)**
1. `npm update express`, rodar a suíte, corrigir a frase "zero avisos" na doc. (#2)
2. Backup do Render: confirmar o backup do PostgreSQL no painel e criar um job que leve `pg_dump`
   e o `tar` do disco para fora do Render; no VPS, mandar a cópia para fora do servidor. (#1)
3. Merge do branch em `master` e registrar no `render.yaml`/README qual branch o Render implanta. (#3)
4. CI mínimo no GitHub Actions: `npm ci`, `npm run build`, `npm run auditar`, `npm test`,
   `npm audit --omit=dev --audit-level=high`. (#4)

**Fase 2 — tirar o risco do banco de produção (um sprint, intercalado)**
5. Fazer `npm run test:pg` rodar (PostgreSQL local ou `services:` no CI). (#5)
6. Migração como passo de release (`preDeployCommand` no Render) em vez de no boot, com dump
   antes e "como voltar" por migração nova. (#7)
7. Alerta externo em `/saude/` (UptimeRobot ou similar), alertas de memória e disco do Render,
   logs com prefixo e nível. (#6)
8. Decidir e registrar o destino de produção frente à LGPD. (#8)

**Fase 3 — baratear cada feature nova (contínuo, um item por sprint)**
9. Dividir `DOCUMENTACAO.md` em regras vigentes (curto, no CLAUDE.md) e `docs/historico.md`;
   `RETOMAR.md` só com estado atual e próximos passos; `AGENTS.md` entra no git ou some. (#10, #13)
10. Helper comum para "conferir acesso → 404/403" e "versão → 409", com um teste transversal
    nas rotas de quadro, lista e cartão. (#9)
11. Ao mexer numa tela, extrair as rotas da closure `registrar*` em funções nomeadas e levar os
    `hub.publicar` soltos para o domínio. (#12, #15)
12. Testes unitários diretos para `consultas.js`, `definicoes.js`, `acesso-abas.js` e `servicos.js`;
    cobertura com `node --test --experimental-test-coverage` no CI. (#11)
13. `.nvmrc` em 22 e atualização mensal de dependências. (#14)

---

## 3. Checklist de deploy — branch `separa-backend-frontend` → Render

**Atenção primeiro:** o `render.yaml` tem `autoDeploy: true` sem branch fixado e o HEAD já está
no `origin`. É possível que o Render **já tenha publicado** estes commits. Confira no painel qual
branch ele segue e qual commit está no ar antes de qualquer outro passo.

### Antes de subir
- [ ] Corrigir o problema #1 da revisão (`limparUsosDaCor` sem `core_etapa`) e decidir o #2.
- [ ] `npm update express` (vulnerabilidade alta em produção) e `npm audit --omit=dev` limpo.
- [ ] `npm run build` e `git status` limpo: `test/react.test.js` e `test/tailwind.test.js` acusam
      bundle velho (`login-react.js`, `acoes-react.js`, `mural-react.js`, `visao-tailwind.css`).
- [ ] `npm test` (SQLite) e `npm run auditar` passando na máquina.
- [ ] `npm run test:pg` num PostgreSQL de verdade (regra da documentação; hoje não roda). Se não
      for possível, ao menos `TESTE_BANCO=pg npm test` nos arquivos de 04/11.
- [ ] Backup do PostgreSQL do Render **antes** do deploy (painel ou `pg_dump` pelo Shell).
      Migração 0029 é só aditiva (colunas novas e duas tabelas): o código antigo ignora, então
      voltar o deploy não exige desfazer o banco.
- [ ] Variáveis no Render → Environment: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
      (ainda não coladas, RETOMAR); tokens de integração (`RD_CONVERSAS_TOKEN`, `RD_CRM_TOKEN`,
      `RD_CLIENT_*`, Meta, Google Ads, YouTube) conforme o que se quer ligar. `MLABS_TOKEN` é lido
      pelo código mas não está no `render.yaml`.
- [ ] Senha do superusuário de produção não é a de desenvolvimento.
- [ ] Decidir a ordem: merge em `master` antes, ou manter o branch como o que o Render segue.

### Subir
- [ ] Push (ou merge) e acompanhar o deploy no Render; o build é `npm ci --omit=dev`, o start
      `npm start`; `iniciar.js` aplica as migrações pendentes ao subir e registra
      `[banco] migracoes aplicadas: ...` no log. Esperado: só a 0029 se as anteriores já rodaram.
- [ ] `/saude/` respondendo `ok`.
- [ ] Logs sem erro nos primeiros minutos; memória abaixo de ~400 MB (plano Starter, 512 MB).

### Depois de subir (Shell do Render)
- [ ] `node backend/cli.js migrar` só para confirmar "nada pendente".
- [ ] Pendências antigas do RETOMAR, se ainda valerem lá: `transferir-conta`, `renomear-conta`,
      `ligar-conta guilherme "Guilherme"`, `importar-equipe`.
- [ ] Na tela: Administração → organograma (hierarquia e arraste), Equipe → Toda a empresa,
      editar cada projeto e arquivo existente e escolher a equipe dona (a 0029 deixa todos como
      "toda a empresa"), Abas por equipe → fontes de Métricas, criar uma cor na paleta.
- [ ] Testar com uma conta Marketing (não administradora): projetos de outra equipe dão 404,
      Métricas só com as fontes da equipe.
- [ ] Quem adicionou a Central à tela inicial do iPhone antes de 26/10 precisa remover e
      adicionar de novo para o push funcionar.
- [ ] Atualizar `RETOMAR.md`: tirar os "pendente de aprovação antes do commit" já commitados e
      registrar o que ficou de fato em produção.

### Gatilhos de volta (rollback no painel do Render para o deploy anterior)
- `/saude/` fora de `ok` por mais de 2 minutos após o deploy.
- Log com `migracoes` falhando ou o serviço reiniciando em loop.
- "out of memory" no log ou memória acima de 450 MB.
- Uma conta não administradora deixa de ver projetos que são de toda a empresa, ou passa a ver
  projetos de outra equipe.

### Para o VPS HostGator (se for o destino)
- `instalar.sh` clona o **branch padrão** do repositório (`master`, que está no layout antigo):
  é preciso fazer o merge em `master` ou dar `git checkout separa-backend-frontend` antes do
  `npm ci`. `atualizar.sh` faz backup, `git pull --ff-only`, `npm ci`, `migrar` e restart.
- O `.env` gerado não tem VAPID nem integrações: colar à mão.
- Rodar `scripts/testar-postgres.sh` uma vez antes de liberar para a equipe.
- Levar `/var/backups/central` para fora do servidor (cron só faz a cópia local).
