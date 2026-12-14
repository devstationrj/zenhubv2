# Fase 09.19 — Homologação funcional final do ciclo 09.10–09.19
## Escopo e status
Candidato de homologação, não autorização para produção. Base aprovada 9aafa81b939d04f835fc69b6dd99db400056a452, branch demo-ux-ui-2.0. Esta fase adiciona testes integrados e evidências; não altera funcionalidades, permissões, migrações ou dependências. A aprovação definitiva requer quatro workflows verdes **no commit da 09.19**, com Render live para o mesmo SHA. Não confundir os resultados abaixo (da 09.18) com os resultados ainda não executados desta fase.

## Evidências de referência — 09.18 (14/12/2026)
- Testes 49383345002: segurança, SQLite (lint/Knip/recursos e testes), PostgreSQL 16 e dump/restore aprovados.
- Reuniões 49383345079: Chromium aprovado.
- Zen Insights 49383344956: aprovado.
- Pré-homologação 49383344949: aprovado; auditoria estrita 290 combinações de módulo/viewport/tema, 7 fluxos interativos, sem erros de navegação/JS, overflow no documento, múltiplos landmarks principais ou controles sem nome na heurística. Ensaios PDF de 250 e 500 MiB aprovados.
- Carga sintética local (job 151987656793): 80 contas, 120 segundos, 20 rodadas, 1600 navegações, 1778 requisições incluindo redirects, zero erros; p50 949,25 ms, p95 1195,75 ms, p99 1382,38 ms. RSS observado do processo de ensaio: 394–534 MiB (amostras), heap 42–172 MiB, event loop p95 21,17 ms. Isso não é medição do servidor Render nem de mídia; não comprova estabilidade prolongada ou ausência de vazamento. Sem comparação controlada antes/depois.
- Deploy de referência: dep-dcg4uj0n74is73aia6ng, ativo. Ambiente: https://central-zen-ux-ui.onrender.com.

## Matriz de regressão
| Fase | Escopo | Evidência a repetir |
|---|---|---|
| 09.10 | App Shell | navegação, geometria, menu, foco e busca |
| 09.11 | Busca global | filtros, escopo setorial, ACL e JSON |
| 09.12 | WikiZen | Markdown seguro, rascunho privado, versão, leitura, escopo |
| 09.13 | Quadros | lista/calendário, filtros, modelos, dependências e ciclos |
| 09.14 | Notificações | contagem, agrupamento, adiamento, silêncio, push, acesso revogado |
| 09.15 | Integração | origem autorizada, referências sem transferência de ACL, vínculo de chamado, ata sem transcrição |
| 09.16 | Onboarding | checklist pessoal, ocultar/reiniciar, leitura versionada |
| 09.17 | Acessibilidade | teclado, rolagem, tema, reflow e foco |
| 09.18 | Desempenho | lotes, ordem, contagem, reuso por requisição e redução de consultas |
| 09.19 | Regressão integrada | alteração de setor na mesma sessão refletida na Wiki, busca e onboarding; CSRF; acesso restabelecido; nova versão e arquivamento. Restore com dados sintéticos versionados, vínculo chamado-artigo, notificação adiada, preferências e progresso pessoal. |

## Gate de promoção
Exigir os quatro workflows no HEAD, sem falhas, auditoria de segurança e restauração aprovadas, e deploy de homologação live. Não alterar gates, nem promover automaticamente produção. Registrar SHA e URLs dos runs depois de concluírem.

## Limitações e pendências para 10.00
- Render Free pessoal exclusivamente para homologação; aprovação institucional, workspace corporativo, domínio/TLS, segredos, armazenamento e PostgreSQL de produção ainda precisam ser definidos/validados.
- Reuniões P2P até 6 pessoas; acima disso Google Meet. LiveKit self-hosted é estudo futuro; nenhum serviço pago autorizado. Zen Apps congelado. Os ensaios HTTP não comprovam capacidade de videoconferência para 80 pessoas.
- WCAG 2.2 AA é objetivo, não certificação: validação manual com leitor de tela, contraste, zoom, alternativas a arrastar e browsers adicionais.
- Rascunho Wiki um por conta; sem editor de modelos de quadro, aprovação editorial de terceiros ou anexos Wiki; dependências de cartões informativas. Atas são modelos revisados manualmente; nenhum conteúdo de reunião é copiado. Sem sincronização automática de estados entre módulos. Checklist pessoal não é aceite jurídico.
- Backup/restore de CI é descartável, não backup operacional; definir responsáveis, política de retenção, RPO/RTO, chaves separadas, exercícios de recuperação, rollback e revogação de sessões.
- Aprovação da diretoria, financeiro e TI, LGPD e autorização para dados reais, custos e operação. Preparação para produção (10.00) depende de decisão separada.
