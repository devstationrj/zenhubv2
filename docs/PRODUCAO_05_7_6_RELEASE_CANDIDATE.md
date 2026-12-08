# 05.7.6 — Preparação da Release Candidate ZenHub 1.0 RC1
Data: 08/12/2026. Estado: candidata em preparação, aguardando CI do commit de versionamento e homologação. Sem deploy, contratação ou alteração de dados reais. Não é autorização de produção.

## Identidade e controle
- Versão npm privada: 1.0.0-rc.1, package.json e package-lock.json sincronizados; sem mudança de dependências.
- Branch prep-producao-05-1. Referência de última baseline integral aprovada 7bdcc5b (SQLite/PG 909/910 cada, Chromium 10/10, Firefox/WebKit 1/1 cada). Commit seguinte 67b5d1a: 910/912 em cada banco, falha de fixture F01; Chromium aprovado. Correção da fixture integra a candidata. Não reaproveitar status de outro SHA como aprovação da RC.
- Changelog na raiz. Após CI verde no SHA candidato, registrar SHA completo e IDs dos runs, criar tag anotada v1.0.0-rc.1 somente nesse SHA e release marcada prerelease. Não mover tag existente; se houver novo código após congelamento, usar rc.2.
- Render estável: https://central-zen-ux-ui.onrender.com, branch demo-ux-ui-2.0, commit 7d434e7 (não promover automaticamente).
- Não aplicar render.yaml: o Blueprint existente provisiona serviços/disco pagos e contém premissas históricas. Revisar planos, região, custos, política de dados e autoDeploy antes da autorização. Nenhum novo recurso criado nesta etapa.

## Roteiro de implantação isolada (não executado)
1. Obter aprovação para o ambiente, identificar SHA exato, registrar quem autorizou. Usar serviço de homologação separado, sem auto-deploy, somente dados sintéticos; não conectar ao banco nem mídia da demonstração ou produção. Piloto existente previsto: zenhub-midia-hml, sem URL ativa confirmada.
2. Node >=24.7 (preferir versão exata aprovada no CI), build npm ci --omit=dev --no-audit --no-fund; se SFU for autorizado, instalar dependências do adaptador em infra/meetings segundo documentação. Manter dependências bloqueadas; não atualizar automaticamente. Para piloto Render, start npm run demo:render; RENDER fornecido pelo Render, ZEN_HOMOLOGACAO=1, ZEN_HOMOLOGACAO_MIDIA=1, DEBUG=False na configuração montada pelo servidor; DATABASE_URL ausente no piloto de mídia (SQLite efêmero exclusivo). Health check /saude/. O servidor de demo cria dados fictícios; não utilizar em produção. Benchmark de startup pode emitir aviso sem abortar: tratar aviso como pendência, não aprovação.
3. Guardar SECRET_KEY e senhas demo exclusivas no cofre, sem reutilizar credenciais; revisar MFA_KEY/MFA_PILOTO (piloto MFA em produção requer PostgreSQL na configuração atual). MEET_SFU_ENABLED=0, MEET_TURN_ENABLED=0, MEET_GOOGLE_PICKER_ENABLED=0 por padrão até autorizações respectivas. Se habilitar mídia, validar WSS, credenciais, rede e teto MEET_SFU_ROOM_MAX inicialmente 50; avançar 60/80 somente com resultados. Não enviar segredos por chat.
4. Executar smoke de login, /saude/, permissões, salas e saídas; medir logs e recursos. Isolar anexos e banco. O plano gratuito e SQLite efêmero NÃO servem a dados corporativos permanentes.
5. Produção futura: npm start, banco PostgreSQL 16 persistente, MEDIA_ROOT durável, DEBUG=False, HTTPS, segredo forte, backup e restauração testados, migrações revisadas, plano/região aprovados, instância única enquanto presença for local. Conferir chaves independentes MEET_FILE_KEYS_JSON/MEET_FILE_ACTIVE_KEY se habilitar MEET_ORIGINAIS_ENABLED; ZEN_BACKUP_KEY separada. Não usar o servidor de demo. Ver docs/MEET_RECUPERACAO.md.

## Matriz de homologação (todos os itens manuais pendentes)
| ID | Responsável sugerido | Roteiro / aceite |
|---|---|---|
| H01 | TI | CI SQLite/PG, Chromium, Firefox, WebKit verdes no SHA; registrar skips e logs; npm run auditar |
| H02 | TI/gestores | Login, senha provisória, 2FA, revogação, contas e organograma; testar colaborador, suporte, gestor, diretoria, desenvolvimento, administrador e convidado; negar acesso cruzado |
| H03 | Setores | Criar/editar agenda, notificações e demanda, anexos, arquivos, chat, chamado e fila; verificar compartilhamento e retirada de acesso, sem dados reais |
| H04 | TI | Reuniões P2P 2–6 e SFU 60 e depois 80 sob autorização; 1–2h, redes distintas, reconexão, câmera, áudio, tela, fila, convidado e encerramento; medir CPU/RSS, RTT/perdas e consumo; rejeitar excesso sem downgrade silencioso |
| H05 | TI/usuários | PDF complexo até 500 MiB/1000 páginas, leitura integral, salto aleatório, avanço cache, anotações e exportação conforme limite próprio; medir tempo importação/publicação/recepção e memória; sem redução adicional de qualidade |
| H06 | TI/usuários | Teclado, NVDA/VoiceOver, contraste real, zoom/reflow, mobilidade, controles e alternativas ao quadro; registrar WCAG residual; smoke em motores não substitui navegadores/dispositivos reais |
| H07 | TI | Backup PostgreSQL + arquivos + chaves, cifrado externo e restore isolado; conferir checksums, dados fictícios, ACL, sessão e tokens; medir RPO/RTO propostos 24h/4h; não afirmar antes de teste |
| H08 | Diretoria/Financeiro | Aprovar custo e contratos após medição, retenção, limites e responsáveis; nenhuma cobrança nesta etapa |
| H09 | TI/DPO | LGPD, região/transferência, retenção, acesso e auditoria; autorizar integrações individualmente |
| H10 | TI/Diretoria | Exercício de rollback em ambiente isolado, aprovação formal de release e janela de mudança |

## Rollback e resposta a incidentes (procedimento, não executado)
Antes de qualquer promoção: registrar SHA anterior e candidato, versões Node/PG, esquema/migrações e configurações (referência do cofre, nunca valores), backup íntegro banco + mídia + chaves, evidência de restore isolado. Desligar auto-deploy no ambiente novo quando aprovado. Congelar alterações de esquema e definir janela. Critérios de abortar: falha de login/ACL, corrupção/perda de dados, saúde indisponível, erro crítico de mídia ou degradação fora dos critérios acordados.
Em falha: suspender novas reuniões/escritas quando necessário, preservar logs e evidências, notificar TI e responsáveis, desativar novas flags somente se mitigação segura (salas SFU existentes devem ser encerradas/reagendadas, não convertidas silenciosamente). Reimplantar o SHA anterior apenas se esquema e dados forem compatíveis. Se não, restaurar backup em destino isolado e validar; jamais sobrescrever origem sem autorização, análise de perda de dados e aprovação de recuperação. Invalidar sessões/passes, revisar credenciais e arquivos, testar health/ACL/fluxos, registrar RTO/RPO observado e liberar somente com aceite. O procedimento de rollback de código não reverte migrações ou dados automaticamente.
A demo estável 7d434e7 não é backup de produção nem alvo de rollback desta candidata.

## Portões
- Preparação documental e versão: implementadas.
- Tag/release imutável: bloqueada até CI verde deste SHA, não criada nesta entrega.
- Homologação manual/financeira: pendente.
- Publicação 1.0.0: bloqueada até aceite dos requisitos e decisão explícita sobre pendências.
Não há aprovação formal de segurança, capacidade, WCAG ou LGPD. Referências: docs/PRODUCAO_05_7_5_AUDITORIA_FINAL.md, docs/PRODUCAO_05_3_SEGURANCA_CONTINUIDADE.md, docs/PRODUCAO_05_6_DESEMPENHO.md, docs/MEET_RECUPERACAO.md.
