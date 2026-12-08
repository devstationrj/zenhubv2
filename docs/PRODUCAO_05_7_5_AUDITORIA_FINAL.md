# 05.7.5 — Auditoria final de funcionalidades: primeira rodada e critérios de RC1

## Baseline comprovada
Commit 7bdcc5b, runs 48090685514 e 48090685511: SQLite 909/910, PostgreSQL 16 real 909/910, Chromium 10/10, Firefox 1/1, WebKit 1/1. 1.830 aprovações, zero falhas, dois skips. Smoke responsivo 320/390/768/1440 CSS px em ambos os temas. Firefox voltou a passar após preparação da aba ativa; causa raiz não demonstrada isoladamente. PDF sintético de 1.000 páginas (134151 bytes): importação/publicação 277 ms, cache/publicação 38 ms, recepção 956 ms, salto publicação 67 ms, recepção 985 ms. Não é teste de PDF complexo ou de produção.

## Inventário dirigido e cobertura existente
Revisão dos registros de rotas de app.js, acesso-abas.js e visões contas, administração, chat, agenda, demandas, chamados, corporativo, notificações e zen-ux; inventário de arquivos e suítes. Cobertura indicada é evidência de testes existentes aprovados, não teste exaustivo de todas as telas e perfis.
| Área | Evidência no repositório | Estado |
|---|---|---|
| Contas e segurança | acesso, argon2id, mfa, gestao-sessoes, senha-provisoria, producao, seguranca | CI aprovado; operação real e revisão de segurança independentes pendentes |
| Administração, setores e organograma | administracao, abas-equipes, organograma-permissoes, organograma-mover, excluir-pessoa | CI aprovado; matriz de perfis da empresa precisa homologação |
| Chat e chamadas | chat-privacidade, chat-conversas, chat-setores-fixos, E2E P2P | CI aprovado; NAT externo e mídia em outros browsers não validados |
| Reuniões, Whiteboard e Presenter | reunioes, meet-externos, meet-anotacoes, meet-apresentacoes, meet-presenter, meet-recursos e E2E | CI aprovado; mídia SFU/TURN e carga real pendentes |
| Agenda e notificações | agenda-compartilhada, agenda-conjunta, notificacoes, reunioes-agenda-particular | Inconsistência de ler todas corrigida nesta rodada, novo CI pendente |
| Demandas, arquivos e projetos | demandas-completas, quadros, alcance-equipe, midia-acesso, uploads, trello-midias, projetos-esteira | CI aprovado; importações reais, retenção e persistência homologar |
| Chamados e trabalho corporativo | chamados, corporativo, zen-ux, integracoes-ux | CI aprovado; fluxos e atribuição de papéis validar com setores |
| Monitoramento | meet-monitoramento, meet-backup-seguro, meet-otimizacao | CI aprovado; sem sonda externa nem fatura real, backup PostgreSQL/arquivos pendente |
| Métricas, mural e integrações | metricas, mural, coleta, rd_marketing, rd_crm, rd_conversas, youtube_canal, push-e-demandas | CI aprovado; não comprova credenciais, APIs ou webhooks externos ativos |

## Achado F01 — integridade dos estados de leitura
Antes, POST ler-todas marcava todos os avisos de agenda/demanda da conta, mesmo de abas ocultas ou registros que deixaram de ser acessíveis. Agora aplica a mesma seleção de tipos e verificação de registros da lista e contador, atualiza somente IDs selecionados em lotes de 200 e mantém a barreira de conta no UPDATE. A seleção reflete permissões no instante da consulta, não uma garantia de revogação atômica concorrente. Não altera mensagens do chat. Testes de perda/restauração de acesso a aba e item privado; revalidação CI necessária. Não é evidência de vazamento.

## Portões da Release Candidate
- CI de backend e navegadores verde no commit candidato; não confundir aprovação de baseline com aprovação do commit alterado.
- Revisão funcional por perfil de colaborador, suporte, gestor, diretoria, desenvolvimento e administração, incluindo convidados: roteiro manual com dados fictícios e sem exceções de acesso não autorizadas.
- Revisão de acessibilidade manual, leitores de tela e alternativas de interação; sem declarar conformidade WCAG completa.
- Homologação do PDF complexo de 500 MiB e carga 60/80 participantes por 1–2 h com LiveKit/Coturn, qualidade 360/720/1080p, reconexão e revogação; aprovação financeira antes de contratar.
- PostgreSQL persistente, backup externo cifrado incluindo arquivos, restore isolado e teste de RPO/RTO; logs/alertas e LGPD aprovados.
- Verificação de integrações reais conforme escopo autorizado, inventário de versões, rollback e checklist de configuração; decisão explícita sobre funcionalidades adiadas.
- Manter Render estável separado. RC pode ser preparada como artefato de homologação sem afirmar prontidão produtiva; não publicar 1.0 como homologada sem evidências.

Nenhum deploy, migração de dados reais, ativação de serviços, contratação ou mudança de limites nesta rodada. Auditoria é revisão dirigida de código e evidências; não é pentest, certificação, execução manual de todos os módulos ou auditoria jurídica.

## Revalidação F01
Commit 67b5d1a: SQLite e PostgreSQL 910/912 cada, uma falha e um skip em cada; Chromium 10/10 aprovado. A falha era do cenário de teste: tornar item pessoal exclui avisos antigos explicitamente em notificarAgenda por privacidade. Não remover essa regra. O teste agora retira temporariamente a associação à equipe (fixture SQL em banco descartável), verifica que o aviso continua inacessível e não lido, restaura associação em finally e confirma leitura autorizada. O teste original de exclusão ao tornar pessoal continua existente. Novo CI necessário. A preservação vale para avisos ainda existentes; não se restauram avisos apagados por política de privacidade.
