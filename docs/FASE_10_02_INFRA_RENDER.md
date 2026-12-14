# 10.02 — Planejamento de infraestrutura corporativa Render (não provisionar)
Data de referência: 14/12/2026. Base 10.01 homologada no SHA 9535fbe41fe8ad1857b489640ebd718f51990068: Testes 49387412183, Reuniões 49387412046, Insights 49387412034, Pré-HML 49387412256. Deploy pessoal dep-dcg580ajnfac73a77f30 live. Os resultados são da base, não desta etapa.
## Decisão de arquitetura proposta
~50 colaboradores, uma instância Node 24 (1 CPU/2 GB), PostgreSQL 16 gerenciado (0,5 CPU/1 GB), 10 GB iniciais de armazenamento PostgreSQL e 10 GB de mídia persistente em /var/data/media. Ambos na mesma região Virginia, sujeita a aprovação LGPD e medição de latência. Não há região Brasil na lista do provedor. Banco exclusivamente em rede privada, acesso público bloqueado; administração por canal autorizado. Não reutilizar banco, domínio, credenciais ou mídia de HML. Workspace da conexão Primary aparece como My Workspace (team); confirmar titularidade e faturamento corporativos antes de qualquer escrita. HML permanece no Render pessoal existente. Nenhuma mudança externa.
O teste 09.19 com 80 contas, 120 s, 1867 requisições HTTP, zero erros, P95 1,17 s e RSS amostrado até 534 MiB foi local/SQLite, não dimensionamento comprovado no Render. Starter 512 MB deixa pouca margem; 2 GB é hipótese inicial conservadora, não garantia. PDFs volumosos e conversas ao vivo exigem medição separada. Uma instância por estado em memória e disco; redeploy com disco implica interrupção planejada. Sem Redis, autoscaling, SFU, TURN pago ou gravação de grandes reuniões nesta proposta; reuniões acima de 6 usam Google Meet. Zen Apps congelado.
## Estimativa de custos em USD/mês, não contratação
Preços públicos Render consultados em 14/12/2026. Cálculo assume 10 GB de cada armazenamento e tarifa integral por GB; confirmar fatura e seleção do plano antes de aplicar.
| Componente | Econômico (não recomendado) | Recomendado | DB reforçado |
|---|---:|---:|---:|
| Web 0.5c-512mb / 1c-2g | 7 | 25 | 25 |
| Postgres 0.1c-256mb / 0.5c-1g / 1c-2g | 6 | 19 | 40 |
| Mídia 10 GB x 0,25 | 2,50 | 2,50 | 2,50 |
| Banco 10 GB x 0,30 | 3 | 3 | 3 |
| Subtotal infraestrutura | 18,50 | 49,50 | 70,50 |
Valores sem taxa de workspace, usuários do painel, excedentes de tráfego, impostos, câmbio, domínio, backup independente e eventuais restaurações temporárias. Confirmar plano do workspace e orçamento total. Gasto novo efetivo: zero. Não usar plano gratuito para produção institucional.
## Configuração proposta (especificação, não Blueprint executável)
| Campo | Valor planejado |
|---|---|
| Serviço | zenhub-prod (nome proposto), runtime Node, 1c-2g, 1 instância |
| Banco | zenhub-prod-db (nome proposto), 0.5c-1g, PG16, 10 GB, acesso público desabilitado |
| Mídia | SSD 10 GB /var/data/media |
| Build | npm ci --omit=dev --no-audit --no-fund |
| Start | npm start |
| Health | /saude/ (liveness existente; readiness DB/mídia a validar em 10.05) |
| Auto-deploy PROD | off até aprovação institucional e política 10.03 |
| Branch | decidir em 10.03; nunca apontar PROD para HML |
| Ambiente | ZEN_AMBIENTE=prod, DEBUG=False, HOST=0.0.0.0, NODE_VERSION=24 |
| Identidade DB | ZEN_PROD_DB_HOST/PORT/NAME/USER independentes, conferir DATABASE_URL privada |
| Segredos | SECRET_KEY, MFA_KEY e integrações independentes; opt-in após aprovação |
| Reuniões | MEET_SFU_ENABLED=0, MEET_TURN_ENABLED=0, MEET_ORIGINAIS_ENABLED=0 |
O render.yaml legado permanece intocado nesta fase deliberadamente: alterar um Blueprint sincronizado pode modificar recursos pagos. Não aplicar o arquivo legado (dimensionamento antigo, autoDeploy true). A proposta acima não é aplicada nem substitui a autorização. Revisar o arquivo e a branch de produção em 10.03 após confirmar que não existe vínculo ativo indevido; não executar Blueprint ou criar recursos.
## Operação e aceite
Metas propostas, a validar no piloto (não SLA): 50 contas simultâneas, ensaio 80 contas por pelo menos 30 min em ambiente autorizado, P95 HTTP <=2 s para rotas comuns, 0 erros de autorização/5xx, CPU sustentada <70%, RAM <75%, disco <70%, conexões PG <70% do limite. Alertas para saturação, falhas e espaço; avaliar tendências, não automatizar upgrade ou custo. Limitar anexos e monitorar volume; capacidade de PDF 500 MiB em CI não equivale a armazenamento disponível para todos. Backup PG pago com PITR de 3 dias Hobby / 7 dias Pro ou superior conforme docs; snapshots diários de disco por 7 dias; restaurar banco e mídia consistentemente, backup criptografado independente e RPO/RTO a homologar em 10.05. Sem HA ou disponibilidade contínua garantida. Dados reais só após 10.10 e aprovações.
## Fontes públicas (14/12/2026)
- https://render.com/pricing (compute, banco e armazenamento)
- https://render.com/docs/compute-plans (identificadores e capacidade)
- https://render.com/docs/regions (regiões e rede privada)
- https://render.com/docs/disks (persistência, restrição de instância e snapshots)
- https://render.com/docs/postgresql-backups (PITR)
- https://render.com/docs/blueprint-spec (configuração e autoDeployTrigger)
## Gate
Somente documentação nesta fase, sem alteração de configuração executável, workflow, código ou dependência. Exigir quatro workflows verdes e HML live no SHA da 10.02 antes da 10.03. Aprovação de custos, workspace corporativo e transferência internacional permanece pendente e bloqueia provisionamento, não o planejamento.
