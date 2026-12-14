# 09.9 — Segurança, vulnerabilidades e critérios de encerramento
Entrega técnica: gate de segurança obrigatório no workflow Testes para lockfiles de produção da raiz e infra/presentations, com npm audit (alta/crítica ou resultado inconclusivo reprova). Não executa npm audit fix automaticamente. Baixa/moderada exige análise de aplicabilidade, não é garantia de ausência de vulnerabilidades. SDK SFU inativo está fora do gate de produção atual; antes de habilitar, auditar também com --sfu. Não confundir auditoria de dependências com pentest. A verificação de artefatos rastreados bloqueia nomes de .env, bancos, dumps e arquivos de chave comuns; não lê conteúdo, não verifica histórico do Git e não substitui detecção de segredos. Configuração em produção recusa ALLOWED_HOSTS universal e reutilização de chaves de sessão/MFA/arquivos/Google Agenda. Testes preservam a configuração de desenvolvimento.

## Evidência de base
A 09.08 (86b6ecd) passou nos workflows Testes 49348687551 (SQLite, PostgreSQL 16, dump/restore), Pré-homologação 49348687518, Reuniões 49348687633 e Insights 49348687634. Esses resultados não homologam este novo commit. Todos os gates devem passar novamente.

## Controles da fase 09
- 09.1 autorização efetiva e escopo de módulos; 09.2 autenticação e revogação de sessões; 09.3 suspensão de contas e devolução de chamados; 09.4 trilha mínima de auditoria; 09.5 limpeza de credenciais expiradas e simulação de retenção; 09.6 resumo de privacidade e exportação reautenticada; 09.7 criptografia offline e ensaio sintético de recuperação; 09.8 monitoramento agregado por processo; 09.9 gate de segurança e configuração. Revisar com testes e evidências de CI; não afirmar que todos os riscos foram eliminados.

## Riscos residuais / portões de produção
| Área | Decisão ou evidência necessária |
|---|---|
| Administração | Validar matriz real de perfis e uso mínimo de superusuário; redefinição administrativa de senha permanece conforme decisão de produto. MFA para contas privilegiadas e procedimento de recuperação aprovados. |
| Segredos | Cofre corporativo, chaves únicas por ambiente/finalidade, controle de acesso, rotação e revisão de segredos no histórico e logs; nunca copiar credenciais da demonstração. |
| Infraestrutura | Blueprint e workspace oficiais, banco PostgreSQL persistente, disco, domínio HTTPS, configurações de proxy, health check, branch protegida e deploy somente após gates; não promover ambiente pessoal. |
| Dependências | Resolver altas/críticas e investigar baixas/moderadas; auditoria periódica, inventário/SBOM e revisão de dependências de build e SDK inativo antes de ativação. |
| Dados e LGPD | Política aprovada de retenção, canal oficial, inventário completo, fornecedores e transferências internacionais. Resumo pessoal não é exportação integral; trilha não é inviolável. |
| Continuidade | Backup real cifrado e externo, chaves separadas, restauração isolada e teste de RPO/RTO; backup sintético não prova capacidade de desastre. |
| Monitoramento | Sonda externa, retenção de logs, alertas e responsáveis; painel local reinicia com processo, não prova SLA. |
| Meetings | Até seis por P2P; reuniões maiores no Google Meet. SFU/LiveKit e TURN dependem de projeto e autorização, sem novas contratações. |
| Validação | UAT por setor, revisão de segurança independente, validação de integrações autorizadas, plano de rollback e aprovação explícita da diretoria antes da produção. |

Não houve alteração de infraestrutura, leitura de dados reais, ativação de serviço pago ou implantação corporativa. Encerramento da fase 09 só após gates verdes deste commit; fase 10 prepara a operação e implantação no Render oficial, não é autorização automática de produção.
