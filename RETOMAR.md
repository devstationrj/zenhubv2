# Retomar daqui — Central Zen

Última sessão: 22/10/2026 (branch `separa-backend-frontend`, Render em https://central-1xxk.onrender.com).
Este arquivo é o ponto de partida da próxima conversa. Leia junto com `DOCUMENTACAO.md`
(o CLAUDE.md inclui os dois) e `docs/referencia-runrun.md` (a referência de desenho).

## O que está pronto (tudo testado, commitado e no git)

**Etapa 1 do operacional** (commits bfecd81 → e464d20):
- Equipes (`core_equipe`, `core_equipemembro`), organograma na Administração, superusuário fora
  das equipes e sozinho na raiz; campo `multipla` (caixas com avatar) no motor de formulários.
- Abas em desenvolvimento (`ABAS_OCULTAVEIS`, `exigirAba` → 404): Conexões, Corporativo, Esteira,
  Pauta, Zen Fluxo, Mural, Chat nascem escondidas; só o superusuário vê (marca "dev") e libera.
- Projetos com cara própria (capa, cor, borda, fonte) e a aba Arquivos separada.
- Marca "Central Zen", logo só "Zen" (`static/img/zen.png`); "Seguros" saiu de nomes e logos.
- Vestígios de IA retirados dos arquivos (sem reescrever histórico). **Commits não levam
  Co-Authored-By** — regra do usuário.

**Barra lateral** (ebec74b, a71f3ab): à esquerda, recolhe só com os ícones pela seta branca
redonda (`.nav-alternar`, estado em `localStorage central-zen:nav`, restaurado por `tema.js`).

**Etapa 2 — Agenda** (este último commit):
- Migração `0011_agenda_compartilhada`: `core_itemagenda.visibilidade` (todos | equipe | pessoal)
  e `equipe_id`.
- Três visões: `/agenda/?ver=mes` (padrão, grade de semanas inteiras, cartões compactos
  `.cartao-mini`, arrastar entre dias), `?ver=semana` (a de sempre; `?semana=N` sozinho ainda
  abre), `?ver=lista` (próximos 90 dias). Barra Hoje / ‹ › / período / seletor Mês|Semana|Lista.
- Quem vê: regra única em `dominio/consultas.js` (`alcanceDaAgenda` + filtro). Todos veem os de
  todos; pessoal só o responsável; equipe só os membros; quem administra vê os de toda equipe mas
  não os pessoais dos outros. Vale em todas as rotas (404 para quem não vê) via `podeMexer` em
  `visoes/crud.js` e `visoes/imagens.js`.
- Formulário: campo "quem vê" + "equipe" (só as equipes da pessoa; admin vê todas) com
  `opcoesPara` no motor (`web/formulario.js`); "Só uma equipe" exige equipe, outras apagam.
- Visão geral: agenda de hoje e "Próximos 7 dias" filtrados pela conta; chips "suas equipes".
- Testes: `test/agenda-compartilhada.test.js` (novo); suíte inteira passa (378) no SQLite e os
  arquivos de agenda passam com `TESTE_BANCO=pg`.
- Documentado em `DOCUMENTACAO.md` ("A Agenda é um calendário, e cada item diz quem o vê").

## Pedido original do usuário (3 etapas, Runrun.it como referência "absolutamente tudo")

Feito: Projetos/Arquivos separados com fotos e cartões personalizados; Agenda em calendário com
itens pessoais ou de equipe; equipes; Administração com organograma; Conexões/Corporativo
escondidos com toggle; barra lateral (voltou para a esquerda, recolhível); abas Esteira, Pauta,
Zen Fluxo, Mural, Chat criadas (em construção); "Seguros" removido.

## O que falta (etapa 3)

1. **Visão geral por perfil** ("de acordo com o uso do usuário"): hoje só a agenda é filtrada
   por conta. Ideia: blocos diferentes para Diretoria (números), Marketing (agenda + demandas),
   Administração (equipe/pedidos), superusuário (tudo). Ver `visoes/inicio.js` e `_visao.html`
   (Tailwind: classe `tw:` nova pede `npm run build`).
2. **Permissões por equipe** (o usuário pediu "permissões para cada equipe"): decidir o que a
   equipe controla além da agenda (quadros por equipe? projetos por equipe?).
3. **Telas das abas em construção**, uma por vez, com `docs/referencia-runrun.md`:
   Esteira (pipeline/kanban de produção), Pauta (lista de pautas), Quadro (já existe como
   Demandas), Zen Fluxo (fluxo de trabalho/aprovação), Mural (avisos), Chat (entre pessoas e
   equipes — o usuário quer chat; o hub SSE já existe em `tempo-real/hub.js`).
4. Ao liberar cada aba para todos: Administração → "Abas em desenvolvimento".

## Pendências do usuário (fora do código)

- Render: colar as variáveis de integração (lista em `render-integracoes.env` no scratchpad da
  sessão antiga — pode não existir mais; as chaves estão no `.env` local), `RD_CONVERSAS_TOKEN`.
- No Shell do Render: `node backend/cli.js migrar` (sobe 0011) e
  `node backend/cli.js importar-equipe`; depois criar as equipes na Administração.
- Senha do superusuário de desenvolvimento é local e fraca: trocar antes de qualquer deploy.

## Como conferir rápido

```
npm test                       # suíte inteira (SQLite)
TESTE_BANCO=pg npm test        # pg-mem
npm run dev                    # http://127.0.0.1:8000 (usuário Guilherme, banco db.sqlite3 local)
```
Fotos de tela: havia um `fotos.mjs` no scratchpad (Chrome headless por CDP, porta 8010);
se sumiu, refazer: sobe `iniciar()` com DEBUG, cria sessão com `contas.criarSessao`, põe o
cookie `sessao` e captura com `Page.captureScreenshot`.
