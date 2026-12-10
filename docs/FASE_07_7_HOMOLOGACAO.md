# Fase 07.7 — Homologação Zen Insights

Escopo: fases 07.1–07.6, incluindo TV, perfil dedicado, relatórios e alertas. Sem publicação automática, novos serviços ou dados reais.

## Critérios
- CI SQLite e PostgreSQL 16, auditoria, restauração isolada.
- E2E Chromium com dados sintéticos: temas, exportação, TV 1920×1080 e 3840×2160, navegação, pausa e revogação na atualização.
- XLSX aberto por leitor independente openpyxl. Excel desktop e televisores físicos ainda exigem aceite manual.
- Relatórios e alertas respeitam escopo e filtros; contas TV não exportam.
- Prazos de atendimento em horas corridas; concentração de incidentes não prova causa comum. Setor atual do solicitante, não histórico.
- Sem notificações automáticas nesta fase. Backups do CI não equivalem a backups operacionais.

## Publicação
1. Confirmar resultados do último SHA em todos os jobs aplicáveis; revisar evidências visuais.
2. Revisar PRs de estabilização e Insights, integrar a correção de recuperação antes da publicação.
3. Reconectar Render ao repositório privado masamunedev/zenhub e branch demo-ux-ui-2.0; manter ambiente existente e habilitar deploy após CI aprovado.
4. Realizar smoke de acesso, TV, relatórios e chamados com contas de teste e confirmar migrações. Se falhar, interromper publicação e definir reversão compatível com schema.
5. Validar Excel desktop, TV física, política de retenção e backup real antes de aceite produtivo.

Status: critérios definidos; execução e aceite ainda pendentes.
