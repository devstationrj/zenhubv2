# 05.3 — Relatório de segurança e continuidade

Escopo: branch de preparação, inspeção dirigida de segurança de reuniões, auditoria, chaves, sessão e procedimentos de backup. Não é pentest, auditoria jurídica ou aprovação de produção. Sem alteração de Render/produção e sem contratação.

| ID | Severidade | Achado | Tratamento |
|---|---|---|---|
| S01 | Alta | Falha de remoção SFU era ignorada e novo token poderia concorrer com a remoção anterior. | Registrar falha, bloquear novo ingresso da identidade enquanto remoção pendente e tentar novamente com intervalo de 10 s. Validação com SDK real pendente. |
| S02 | Média | Revalidação externa aceitava sessão autenticada com outro usuário. | Exigir sessão anônima para convidado externo; teste de regressão. |
| S03 | Média | Eventos de entrada, saída, encerramento, gravação e revogação não tinham cobertura no log específico. | Eventos fixos por IDs, sem conteúdo ou credenciais. Log continua limitado (30 dias/2.000 registros), não inviolável, pode perder eventos sob carga. |
| S04 | Alta | Backup legado gzip sem criptografia, no mesmo servidor. | Novo fluxo SQLite AES-GCM com teste de restore e adulteração; legado não substituído automaticamente, PostgreSQL/mídia/offsite pendentes de implantação aprovada. |
| S05 | Alta | Restauração em produção nunca comprovada; Render Free não durável. | Procedimento isolado e critérios de aceitação; RPO 24h/RTO 4h propostos, não medidos. |
| S06 | Alta | Revogação de token SFU já emitido depende do provedor; remoção/expiração de sala pode falhar. | Registro e bloqueio no app; validação de replay/revogação no provedor e alerta operacional pendentes. Não afirmar revogação imediata. |
| S07 | Média | Retenção e descarte de dados, base legal e transferências internacionais não aprovados. | Checklist LGPD abaixo; jurídico/DPO e diretoria devem aprovar. |

## 05.3.1–05.3.6

- Segurança e permissões: revisar ACLs do chat/arquivos, MFA, sessão/CSRF e convidados; nenhuma concessão a administradores externos à conversa. A redefinição administrativa de senha ainda permite conhecer a nova senha, conforme decisão de produto registrada. Não remover sem autorização; tratar como risco residual. Originais cifrados quando configurados; restante dos dados não possui E2EE. P2P pode expor metadados de conexão a pares; TURN/SFU e provedores têm limites próprios.
- Backup/restore: novo comando SQLite e fixture com WAL, restauração, chave errada, adulteração e destino existente. Não inclui anexos externos. PostgreSQL e cópias externas criptografadas devem ser testadas com infraestrutura aprovada. Ver docs/MEET_RECUPERACAO.md.
- Auditoria: eventos fixos, acesso superusuário, não registrar nomes de documentos, conteúdo de chats, SDP, tokens, senhas, chaves. Retenção operacional limitada; exportação/alerta futuro, não prometer trilha íntegra.
- LGPD: inventariar finalidade, categoria, base legal, controlador/operadores, retenção e descarte por tipo (contas, sessões, convites, logs, arquivos, chat e gravações); informar titulares sobre gravação e fornecedores; consentimento no app não substitui definição jurídica da base legal. Avaliar contrato e transferência internacional de cada provedor, direitos dos titulares, incidentes e canal responsável, acesso mínimo e teste de eliminação. Revisão jurídica/DPO necessária. Não habilitar gravação externa nem fornecedores sem aprovação.
- Evidências: CI do commit 2e57676: SQLite/auditoria e Chromium aprovados na consulta; PostgreSQL em execução. CI da etapa 05.2.3 foi cancelado por execução posterior; não atribuir falha ao código sem logs. Novo CI deve ser consultado. Testes de LiveKit/Coturn e capacidade real adiados por decisão do usuário.
