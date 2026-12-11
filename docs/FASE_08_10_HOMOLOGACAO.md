# Fase 08.10 — Homologação das automações
## Escopo
Consolidar o que foi implementado em 08.1–08.9 antes de promover para demonstração. Não é autorização para produção real. Motor de regras permanece em simulação; rotinas recorrentes explicitamente ativadas e avisos internos operam sobre dados do ambiente. Zen Apps continua fora do escopo.
## Revisão
- Revalidar a proteção contra lembretes de demandas com aprovação pendente ou recusada, inclusive registros legados atribuídos. A contagem/listagem/abertura também deve ocultar o aviso.
- Teste concorrente de decisões: exatamente uma aprovação por etapa, com a segunda submissão bloqueada e uma entrada de histórico por decisão.
- Ampliação da restauração PostgreSQL 16 descartável: semear regra/simulação/recorrência/ocorrência/lembrete sintéticos, verificar contagens e referências, restaurar e repetir a simulação e processamento no mesmo instante. Nenhum registro duplicado; cursor da rotina preservado. Conferir auditoria restaurada.
- Executar suíte SQLite e PostgreSQL real e testes Chromium da navegação, distribuição, construtor e auditoria.
## Critérios de promoção
Ambos os bancos e auditoria de código aprovados, navegador aprovado, teste de restauração aprovado, branch sem divergência e deploy Render confirmado. Registrar evidências nos workflows e não confundir commit, deploy iniciado e live.
## Limitações remanescentes
Render Free pode suspender processos; recorrência recupera apenas a ocorrência mais recente dentro da janela prevista, não todas as ocorrências perdidas. SLA em horas corridas; sem calendários úteis/feriados. Avisos internos não comprovam entrega ou leitura. Auditoria consulta até 100 registros recentes por filtro, não é trilha imutável. Sem regras genéricas ativas, editor de múltiplas condições ou ações encadeadas. Backup de CI não é backup operacional, teste de carga real ou certificação de segurança. Não foram contratados serviços pagos.
## Próxima fase
09 — Governança e segurança: política de acesso, sessões e autenticação, retenção, backup operacional e recuperação, trilha de auditoria, revisão de LGPD e preparação de homologação institucional.
