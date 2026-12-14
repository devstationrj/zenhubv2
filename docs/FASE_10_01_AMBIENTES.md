# 10.01 — Separação DEV / HML / PROD
## Base homologada
09.19 commit dc2fbf9a8c9f56c579cdbd68f4d0be3a3a69a7c9: quatro workflows aprovados (Testes 49384877917, Reuniões 49384877577, Insights 49384877679, Pré-hml 49384877745), 983/983 em cada banco, 290 verificações visuais, 1867 requisições HTTP simuladas sem erro, restauração aprovada. Render dep-dcg52417lnhs739okus0 live. Esses números são da base, não da 10.01.

| Ambiente | Entrada | Dados | Infraestrutura |
|---|---|---|---|
| DEV | npm run dev, ZEN_AMBIENTE=dev, DEBUG=True | SQLite local ou PostgreSQL local nome dev/teste, mídia local | máquina de desenvolvimento; sem dados reais |
| HML | npm run demo:render, RENDER=true, ZEN_HOMOLOGACAO=1; ZEN_AMBIENTE=hml opcional na instância legada | demonstração fictícia; SQLite dedicado ou PostgreSQL pessoal explicitamente autorizado pelo servidor; mídia separada | Render pessoal central-zen-ux-ui, já existente |
| PROD | npm start, ZEN_AMBIENTE=prod, DEBUG=False | PostgreSQL corporativo identificado; mídia absoluta fora do checkout | workspace corporativo futuro, não provisionado |

DEBUG controla proteções HTTP; não identifica sozinho o ambiente. DEV implícito é mantido apenas para DEBUG=True local; não existe PROD implícito. HML continua usando a entrada dedicada e sua lista restrita de banco, sem herdar .env; mantém piloto de integrações já existente sem ativar novos. CLI comum é DEV ou PROD, não HML. Comandos locais de demonstração recusam identidade PROD/HML. A carga popular-inicial é proibida em PROD.

## Contrato PROD
Antes de conectar: identidade explícita, DEBUG=False, segredo validado pelas regras existentes, PostgreSQL com host/porta/nome/usuário iguais aos valores independentes ZEN_PROD_DB_HOST/PORT/NAME/USER, rejeição de destino conhecido de HML ou nome de demonstração/teste, credenciais DEMO, marcador HML e host pessoal, MEDIA_ROOT absoluto externo ao checkout. Antes de migrar: consulta somente leitura a catálogos e, quando presentes, marcadores conhecidos de demo e contas com nomes reservados ou email example.invalid; em dúvida, abortar. Não converte nem apaga dados suspeitos. O mesmo guardião vale para CLI com banco. Identidade do banco é uma segunda conferência contra erro humano, não prova criptográfica nem substituto de isolamento de rede, IAM e revisão de origem dos dados. Não detecta todos os registros fictícios nem todos os bancos restaurados. Não verifica montagem/persistência do disco ainda. Chaves devem ser geradas independentemente por ambiente, nunca copiadas; ainda não há comparação entre workspaces. DEV não deve receber credenciais reais. Configuração existente de integrações DEV não é alterada; usar credenciais de sandbox ou manter vazio.

## Mudanças operacionais
Amostra .env atualizada. Blueprint candidato recebe contrato PROD e aviso explícito: contém planos pagos já existentes no arquivo, NÃO aplicar. Nenhuma conta, infraestrutura, variável do serviço Render ou banco foi alterado nesta fase. Nenhum serviço foi contratado. Branch de HML continua demo-ux-ui-2.0; branches oficiais DEV/PROD e proteção serão definidas em 10.03 após aprovação. Configuração de produção anterior sem ZEN_AMBIENTE deve ser migrada deliberadamente antes do primeiro start; não há downgrade silencioso. DEV passa a escutar somente loopback na entrada padrão; não abrir para LAN sem revisão. Testes de guardião usam dados fictícios; quatro workflows devem passar no SHA da fase, além de deploy HML ativo.

## Pendências 10.02+
Confirmar workspace corporativo, região e transferência internacional de dados, recursos e custo, destino PostgreSQL e montagem real de mídia, domínio, segredos, permissões, redes e backups. Não provisionar nem aplicar Blueprint, não importar dados nem promover PROD sem autorização explícita. Reuniões >6 continuam no Google Meet; LiveKit self-hosted é estudo, Zen Apps congelado.
