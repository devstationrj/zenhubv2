# 11.10 — Candidata de homologação geral WikiZen 3.0

Base 11.09 968d4de; aprovação dos quatro workflows e deploy HML da base obrigatória antes da integração. Reforço de autorização em transações de envio, decisão, criação, edição, restauração e confirmação de leitura: reutiliza perfil com módulo liberado, conta ativa e sem restrição TV/provisória. Confirmação serializa o artigo na versão vigente para impedir gravação concorrente após mudança de versão; duplicidade continua idempotente. Não altera autoridade editorial ou permissões do organograma.

## Critérios de aceitação
- CI SQLite e PostgreSQL 16, segurança, ensaio de dump/restore, pré-homologação, Reuniões E2E e Zen Insights aprovados no mesmo commit.
- HML live no mesmo SHA.
- Regressões: isolamento de submissões e busca, revogação de editor e liderança, CSRF, aprovação única, histórico e restauração, notificações sem duplicidade, confirmação vigente, denominador de conformidade e ranking sem dados individuais, documento institucional fora da nota.
- Revisão manual HML com contas sintéticas: navegação desktop/mobile e teclado, revisão/devolução, edição Markdown, leitura, histórico, ranking e ausência de acesso cruzado. Registrar evidências antes de liberação.
- Diretoria valida pesos 60/40 e faixas do indicador; não é certificação jurídica nem avaliação individual.

Produção NO-GO até aceitação explícita. Sem nova migração, dependência ou serviço. Esta candidata não comprova aprovação dos testes nem revisão manual.

## Regra editorial solicitada
Super Admin, Admin e Diretoria podem publicar diretamente manuais institucionais e setoriais, editar e restaurar versões. Admin/Super Admin não recebem automaticamente acesso a submissões privadas, delegação de editores ou indicadores nominais; essas permissões continuam regidas pela autoridade editorial anterior. A publicação global é exclusiva da Wiki, sem alterar permissões de outros módulos. Contas inativas, provisórias, TV ou sem módulo continuam bloqueadas. Testes de governança atualizados.

### Correção da rodada e94994e
SQLite e PostgreSQL: 1001/1003 aprovados em cada. Dois testes de integração falharam: formulário legado de administrador com setor não fornecia público explícito; piloto ainda exigia rejeição de publicação por Super Admin. Corrigido fallback somente quando o campo está ausente, mantendo rejeição de público explícito inválido. Piloto usa manual administrativo independente, verifica isolamento e arquiva antes da jornada original. Nenhum teste removido. Integração de chamados mantém autorização própria.
