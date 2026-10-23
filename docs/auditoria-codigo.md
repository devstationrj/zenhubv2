# Auditoria de uso do código — 23/10/2026

Revisão do projeto com prioridade no backend. Foram cruzados imports, servidor, CLI,
comandos de build, testes, rotas, templates e arquivos estáticos. As ferramentas leem
o código; não executam as integrações externas nem dependem das chaves do `.env`.

## Resultado da estrutura

| Área | Resultado após a limpeza |
|---|---|
| Backend | 90 módulos JavaScript; todos alcançáveis pelo servidor ou CLI |
| Servidor | Carrega 86 módulos do backend, incluindo o próprio ponto de entrada |
| CLI | Carrega 46 módulos; quatro não entram no servidor |
| Templates | 80 com caminho de uso desde o backend; nenhum recurso literal ausente |
| Estáticos | 26 arquivos conectados aos templates/CSS |
| Imports e exports | Nenhum apontamento restante do Knip |
| Variáveis e referências | Lint do backend, ferramentas e scripts do navegador passou |
| Dependências de produção | Nenhuma versão alterada; `npm audit --omit=dev` sem avisos |

Os quatro arquivos exclusivos do caminho do CLI são `backend/cli.js`,
`backend/banco/equipe.js`, `backend/banco/util.js` e `backend/banco/semente.js`.
São manutenção e carga inicial, não arquivos perdidos.

## Limpeza realizada

Seis funções sem qualquer chamada foram removidas:

| Arquivo | Funções retiradas | Motivo |
|---|---|---|
| `backend/dominio/chat.js` | `mencionadosEm`, `contaParaAcesso` | Sobras do fluxo anterior de notificações; o destaque visual de menções continua |
| `backend/dominio/configuracao.js` | `lerConfiguracao` | Wrapper não chamado; a leitura das abas usa consulta em lote |
| `backend/dominio/consultas.js` | `projetosEArquivos`, `equipe` | Telas substituídas por Arquivos separado e organograma por equipe |
| `backend/dominio/notificacoes.js` | `limparVelhas` | Nunca era chamada; o comentário dizia que havia limpeza periódica |

Foram retiradas **51 exportações sem consumidor externo**: 45 declarações continuam
internas aos próprios módulos; cinco correspondiam às funções mortas acima; uma era a
reexportação redundante de `tipoDoAnexo`. A sexta função removida já era interna.
Três imports locais sem uso também saíram (`primeiroDoMes`, `formatarData` e
`conferirImagem` no módulo de uploads). A reexportação de `conferirImagem`, que tem
consumidores reais, permanece.

O template `frontend/templates/parciais/_pessoa_cartao.html` não era carregado por
nenhuma tela. Ele e o CSS exclusivo do cartão antigo foram retirados. O organograma
atual e sua biografia continuam. Comentários sobre os antigos sete cadastros e a
esteira independente foram atualizados para os cinco cadastros e as esteiras dos projetos.

Não houve remoção de rotas existentes, mudança de esquema ou edição dos passos de
migrações aplicadas. A constante das etapas iniciais apenas deixou de ser exportada.

## Mídias de teste isoladas

`test/apoio-web.js` antes herdava `media/` do projeto quando o teste não passava uma
pasta própria. Alguns testes de upload deixavam arquivos ali, com referências apenas
no banco em memória, que desaparecia ao terminar.

Agora cada app de teste recebe uma pasta `central-web-test-*` no diretório temporário.
O encerramento a remove, validando antes o caminho absoluto e o prefixo. Uma pasta
informada explicitamente continua sob responsabilidade do teste que a criou. Foram
conferidos isolamento entre apps, limpeza e conservação de pastas explícitas. As duas
suítes finais mantiveram a contagem de arquivos da `media/` real em 71.

## Verificação repetível

```powershell
npm run auditar
npm test
```

`npm run auditar` executa, em sequência:

1. ESLint: referências inexistentes, imports/variáveis/membros privados sem uso,
   chaves duplicadas e trechos inalcançáveis.
2. Knip: arquivos, exports e dependências sem uso ou imports não resolvidos, com
   entradas próprias para servidor, CLI, navegador, build e testes.
3. `scripts/auditar-recursos.mjs`: grafo de execução do backend via esbuild, sem
   executar o app ou gravar bundles; ligações com templates/assets e nomes de rotas
   literais. Detecta inclusive templates órfãos que continuam incluindo uns aos outros.

`knip.config.js` deriva os scripts do navegador das chamadas `estatico()` dos templates.
As duas fontes JSX são entradas explícitas porque o esbuild recebe seus caminhos como
dados. Bundles React gerados são conferidos pelos testes de build; Tailwind é usado pelo
CLI e por imports CSS. Essas são as exceções documentadas da configuração, não código
removível. ESLint, Knip e globals são dependências somente de desenvolvimento.

A análise de referências é estática: caminhos construídos em execução e funções
acionadas por serviços externos exigem testes correspondentes e revisão das configurações.
Ausência de apontamentos não significa cobertura de todos os ramos ou integração
externa validada com credenciais reais.

## Validação final

- `npm run auditar`: passou, sem arquivos/exports/dependências sem uso apontados.
- SQLite: **546 testes passaram**, sem falhas ou testes pulados.
- PostgreSQL simulado (`TESTE_BANCO=pg`): **545 passaram e um foi pulado**;
  o pg-mem não implementa o rollback usado no teste restante. Não é validação em
  PostgreSQL real ou em produção.
- Build React/Tailwind e sua correspondência com os arquivos gerados: conferidos
  pela suíte existente.
- Verificação negativa do auditor: template temporário órfão com auto-include,
  imagem ausente e rota inexistente foram corretamente recusados; fixture removida.
- Verificação de isolamento dos uploads: apps separados, limpeza das pastas
  temporárias e pasta explícita preservada.

## Pendências e arquivos preservados

Uma leitura **somente do banco SQLite local**, comparando as colunas `foto`, `capa`,
`imagem` e `arquivo` com a pasta `media/`, encontrou:

- Nove caminhos únicos referenciados; oito existem no disco.
- O caminho **`chat/2026/10/exemplo.pdf`** está referenciado, mas não existe no disco.
  Recuperar esse anexo exige o arquivo original ou um backup; não foi criado um PDF falso.
- 63 dos 71 arquivos em `media/` não tiveram correspondência nessas colunas.
  São candidatos a revisão, não prova de que possam ser apagados. Há histórico
  anterior e arquivos que testes antigos deixavam na pasta. Nenhuma mídia foi apagada.

`.venv/` é o ambiente Python antigo e `.next/` contém um build anterior de Next.js.
Não são usados pela Central atual e já estão fora do Git. Foram preservados junto
com bancos, chaves e dados locais. Migrações históricas, compatibilidade de contas
Django, arquivos de exportação da equipe, rotas antigas que redirecionam e integrações
desligadas por falta de configuração continuam necessários.

`npm audit` completo aponta **quatro avisos altos na mesma cadeia de desenvolvimento**:
Tailwind CLI → `@parcel/watcher` → `micromatch` → `braces`.
O aviso de `braces` é [GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm).
Na consulta desta revisão, a versão publicada de `braces` era 3.0.3, ainda afetada,
e o npm propunha sair da faixa atual do CLI para 4.3.0. Não foi aplicada atualização
forçada ou downgrade do build. A auditoria **de produção** não apontou vulnerabilidades.
