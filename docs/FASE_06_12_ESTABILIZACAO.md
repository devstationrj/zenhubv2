# Fase 06.12 — Estabilização
Registro de validação: 09/12/2026. PR #3, base demo-ux-ui-2.0. Sem contratação, sem migrações, Zen Apps congelado.

## 06.12.4 — CI (bloqueado)
- Push 48384318426 e PR 48384376554: falha em SQLite/auditoria e PostgreSQL 16.
- Reexecução dos jobs falhos solicitada e aceita; novos jobs 148593276695 e 148593277253 concluíram com falha, steps e logs_url nulos; download dos logs devolveu 404 BlobNotFound. Nenhum artefato no PR antes da reexecução.
- Causa raiz não comprovada; verificar na interface Actions se runner não iniciou por quota, faturamento, indisponibilidade ou configuração. Não assumir nenhuma dessas hipóteses como diagnóstico. Não reduzir a suíte nem ignorar falhas.

## 06.12.5 — Compatibilidade e estabilidade (parcial)
- Validação independente com SQLite em memória: seis cenários da instrução SQL de reabertura/confirmacão (com e sem responsável; estados já encerrados ou triagem) aprovados.
- SQLite em arquivo, duas conexões: duas ordens de revogação/reabertura aprovadas, sempre triagem sem responsável. Ensaio determinístico das duas ordens, não teste de carga.
- Node: um cenário de segregação de contagens por estado, fila e tipo problema aprovado.
- Esses nove cenários isolados utilizam a lógica da branch; não executam o servidor inteiro. Ambiente local auxiliar Node 22.16; projeto requer Node >=24.7.
- Adicionado teste HTTP de regressão com revogação e reabertura em Promise.all, além dos testes anteriores. Execução integral ainda não confirmada.
- Pendentes: npm run auditar, npm test em SQLite e PostgreSQL 16 real, E2E Chromium, compatibilidade Firefox/WebKit conforme configuração, PDF/estabilidade e conferência das permissões, anexos e fluxos manuais. Sem aprovação de homologação.

## 06.12.6 — Publicação (bloqueada pelo gate)
1. CI integral verde e regressões de reunião aprovadas no commit candidato.
2. Revisar PR #3, confirmar ausência de regressões e merge sem force.
3. Confirmar publicação do commit correto no Render, checar logs e teste de fumaça com contas fictícias.
4. Validar ciclo de chamados e autorização explícita das filas; testar anexos privados, status, feedback e indicadores separados.
5. Se houver regressão, interromper aceite e restaurar último deploy aprovado conforme procedimento de rollback. Não usar dados reais na demonstração.

Render central-zen-ux-ui: branch demo-ux-ui-2.0, plano free, https://central-zen-ux-ui.onrender.com. O serviço usa auto-deploy por commit; configurar After CI Checks Pass antes de publicação definitiva. Alteração não efetuada via conector.
Fase 07.1 — integração de chamados ao Zen Insights continua pendente, sem duplicação de registros e respeitando escopo de visualização. Não confundir separação dos indicadores internos de TI com integração ao Insights.
