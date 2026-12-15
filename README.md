# Zen Plus (ZenHub)
Portal interno de trabalho da Zen Seguros. Agenda, demandas, projetos, comunicação, chamados, conhecimento e indicadores em um lugar, conforme as permissões de cada conta.

## Situação da versão 10
- Homologação pessoal: [Zen Plus HML](https://central-zen-ux-ui.onrender.com), branch `demo-ux-ui-2.0`. Somente dados fictícios; não conectar contas corporativas ou inserir dados reais.
- Produção corporativa ainda não autorizada nem provisionada. `main` histórico não é release homologado. Branch `release/10` planejada, não criada.
- Node.js >=24.7 (Render: Node 24), Express, Nunjucks, React em algumas telas; SQLite local e PostgreSQL 16 em produção.
- Acesso por grupos, equipes, perfis setoriais e autorização por registro. Administrador não recebe acesso automático a conversas, quadros privados ou filas de chamados.
- Reuniões internas pequenas; acima de seis participantes usar Google Meet conforme diretriz institucional. LiveKit/TURN não contratados; Zen Apps congelado.
- Governança editorial e hierarquia de líderes vinculadas ao organograma reservadas para a versão 11.

## Documentação atual
| Público | Material |
|---|---|
| Colaboradores | [Guia de utilização](docs/GUIA_COLABORADOR_V10.md) |
| Gestores e publicadores autorizados | [Guia de gestores](docs/GUIA_GESTORES_V10.md) |
| TI e administradores | [Manual operacional](docs/GUIA_TI_V10.md) |
| Instrutores e responsáveis pelo piloto | [Plano de treinamento](docs/FASE_10_07_TREINAMENTO.md) |
| Responsáveis pelo piloto | [Piloto controlado](docs/FASE_10_08_PILOTO_CONTROLADO.md) e [ficha de aceite](docs/MODELO_ACEITE_PILOTO_V10.md) |
| TI, diretoria e financeiro | [Auditoria pré-produção](docs/FASE_10_09_AUDITORIA_PRE_PRODUCAO.md) e [gate institucional](docs/CHECKLIST_LIBERACAO_V10.md) |
| Responsáveis pela liberação | [Pacote 10.10](docs/FASE_10_10_LIBERACAO_PRODUCAO.md) e [runbook de publicação/recuperação](docs/RUNBOOK_PUBLICACAO_V10.md) |

Os guias descrevem a versão 10. Os documentos históricos registram decisões anteriores e não substituem o procedimento atual.

## Desenvolvimento local
PowerShell, no diretório do projeto, sem credenciais reais:
```powershell
node --version
npm ci
# Copie apenas se ainda não existir .env:
copy .env.example .env
npm run migrar
npm run superusuario
npm run dev
```
DEV: DEBUG=True, ZEN_AMBIENTE=dev, host loopback; DATABASE_URL vazia usa SQLite. O PostgreSQL local, se usado, precisa ser identificado como dev/teste. Nunca copiar configuração corporativa para DEV. Não sobrescrever .env existente. O comando popular é destinado a carga de exemplo local, não PROD.

| Comando | Finalidade |
|---|---|
| npm test | suíte local |
| npm run test:pg | suíte PostgreSQL configurada para teste isolado |
| npm run auditar | lint, Knip e auditoria de recursos |
| npm run auditar:dependencias | dependências de produção |
| npm run auditar:artefatos | artefatos versionados |
| npm run build | recompila pacotes de frontend |
| npm run demo:render | entrada exclusiva da HML autorizada |
| npm run backup:arquivo | selar/abrir envelope offline |
| npm run backup:conjunto | manifesto autenticado de conjunto |

## Organização do código
- backend/banco: conexões e migrações; nunca reescrever migração aplicada.
- backend/dominio: regras de negócio e autorização.
- backend/web: middleware, rotas, views, uploads e SSE.
- frontend/templates, frontend/static e frontend/fonte: interface.
- test, e2e, scripts: testes, ensaios e ferramentas.
- docs: documentação e histórico.

## Publicação e continuidade
Antes de promover, verificar os quatro workflows de push (Testes, Reuniões E2E, Insights e Pré-homologação) no SHA exato, jobs obrigatórios e deploy HML live. HML possui auto-deploy por commit; deploy live não equivale a homologação. O script de verificação somente leitura não substitui proteção nativa do GitHub. Produção depende de autorização institucional, infraestrutura, domínio, segurança, backup e aceite do piloto. Não aplicar o render.yaml legado, nem instaladores/backup.sh legados: não representam os controles atuais. Consulte [10.01](docs/FASE_10_01_AMBIENTES.md), [10.02](docs/FASE_10_02_INFRA_RENDER.md), [10.03](docs/FASE_10_03_CICD.md), [10.04](docs/FASE_10_04_DOMINIO_TLS.md), [10.05](docs/FASE_10_05_CONTINUIDADE_OPERACIONAL.md) e [10.06](docs/FASE_10_06_SEGURANCA_LGPD.md).

Nunca versionar segredos, dumps, arquivos pessoais ou tokens. Banco e mídia persistente exigem backup coordenado e cópia externa aprovada. Integrações são opt-in e dependem de credenciais, permissões e avaliação institucional. Não ativar serviços pagos sem aprovação.
