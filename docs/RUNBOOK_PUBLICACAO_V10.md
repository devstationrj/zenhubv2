# Runbook de publicação e recuperação — Zen Plus v10
Procedimento proposto, não executado. Consultar [gate institucional](CHECKLIST_LIBERACAO_V10.md). Enquanto houver bloqueadores, somente revisão e simulações sem dados reais são permitidas.

## 1. Preparação autorizada em ambiente isolado
| Ação | Verificação |
|---|---|
| Autoridade | titularidade corporativa, orçamento, responsáveis TI e substituto, aprovação jurídica/privacidade e controle efetivo de promoção |
| Infra | serviço Node >=24.7, PG16 privado, disco persistente montado no caminho exato, mesma região autorizada, uma instância, health /saude/ |
| Configuração | ZEN_AMBIENTE=prod, DEBUG=False, HOST=0.0.0.0, ZEN_PUBLIC_ORIGIN=https://domínio oficial aprovado, ALLOWED_HOSTS restrito, ZEN_PROD_DB_HOST/PORT/NAME/USER conferidos independentemente da DATABASE_URL, MEDIA_ROOT=/var/data/media se montagem exata, MFA_PILOTO=1 |
| Segredos | SECRET_KEY e MFA_KEY independentes; chaves de backup e integrações em cofre separado; não registrar valores em evidências |
| Integrações | MEET_SFU_ENABLED=0, MEET_TURN_ENABLED=0, MEET_ORIGINAIS_ENABLED=0; GOOGLE_AGENDA_ENABLED=0 e APPLE_AGENDA_ENABLED=0 até aprovação específica; demais integrações sem credenciais, opt-in |
| Implantação | auto-deploy PROD desligado, build npm ci --omit=dev --no-audit --no-fund, start npm start; não aplicar render.yaml legado; validar configuração real com documentação atual do provedor |
| Isolamento | nenhum vínculo com banco, mídia, segredos ou conta de HML; controle de acesso de infraestrutura até o aceite; testes em ambiente restrito com fixtures e sem disparos externos |
Não criar serviço, banco, disco, domínio, contas ou gastos apenas com este runbook. Preparação requer autorização própria. Metas de recursos e preços são os da proposta 10.02, não contratação.

## 2. Gate de lançamento
Verificar B01–B09, ficha de aceite do piloto, responsáveis e autorização formal. Registrar SHA, branch, run IDs/tentativas, deploy HML, identidade do ambiente de destino, data, operador, revisor e plano de retorno. Usar GitHub CLI autenticado somente leitura: `node scripts/verificar-promocao.mjs demo-ux-ui-2.0 SHA_COMPLETO`. Somente após branch release/10 autorizada e criada no SHA aprovado: `node scripts/verificar-promocao.mjs release/10 SHA_COMPLETO`. Quatro workflows obrigatórios, jobs e passos verdes, nenhum rerun em andamento; conferir HML live e SHA de release idêntico. Reconsultar imediatamente antes da ação. O script não é enforcement; controle efetivo e credenciais de publicação restritas são obrigatórios. Não promover se não puder verificar o SHA imutável que será publicado.

## 3. Janela de publicação (somente após GO)
- Informar janela e canal de atendimento; restringir acesso, suspender escritas e jobs de forma verificável. Não assumir que existe um botão de manutenção ou chave global de jobs; validar o mecanismo de contenção no ambiente corporativo. Se não puder isolar, abortar.
- Para primeira implantação, usar banco e mídia novos, sem fixtures nem importação de HML. Registrar estado inicial e recuperação possível. Para atualização de ambiente existente, capturar banco/mídia de forma coordenada e verificar manifesto cifrado conforme 10.05. Não iniciar se backup obrigatório, janela ou recuperação forem inválidos.
- Revisar migrações pendentes e compatibilidade de schema, testar em cópia descartável autorizada. O start aplica migrações; não iniciar dois migradores simultâneos. Não modificar migrações antigas.
- Publicar manualmente o SHA autorizado no serviço corporativo; conferir deploy resultante, identidade e logs sem segredos. Não usar webhook ou credencial ampla como atalho de autorização.
- Na primeira implantação, depois das migrações concluídas, criar primeira conta autorizada por `npm run superusuario` em terminal institucional protegido, sem senha em argumento/log; configurar 2FA. Provisionar demais perfis mínimos apenas após autorização. Nunca executar carga de exemplo.
- Executar smoke tests com acesso restrito antes de abertura. Sem dados de segurados no teste; só contas/cenários aprovados e tratamento de registros de teste conforme política. Se qualquer verificação crítica falhar, não abrir acesso.

## 4. Smoke tests e decisão de abertura
| Checagem | Resultado obrigatório |
|---|---|
| Health, banco e disco | /saude/ responde 200; persistência e identidade verificadas |
| TLS/host | certificado válido, origem oficial, redirecionamento seguro, aliases indevidos bloqueados, cookies de sessão seguros |
| Segurança | senha pessoal, MFA privilegiado, logout/revogação, ausência de dados demo, teste de acesso indevido |
| Operação | demanda e agenda no escopo, chat privado, chamado com fila restrita, WikiZen com leitura e publicação autorizadas |
| Interface | desktop/mobile e navegadores suportados, PDFs e anexos representativos |
| Reuniões | até seis participantes, áudio/vídeo e compartilhamento em rede representativa; acima de seis usar Google Meet |
| Observabilidade | sem erro inesperado de autenticação ou 5xx; métricas e alertas configurados, capacidade conforme ensaio aprovado |
| Continuidade | evidência de backup e recuperação validada, responsável e substituto disponíveis |
Registrar PASS/FAIL com referência interna de evidência, sem segredos. Não confundir testes automatizados locais com smoke test real. Abrir acesso apenas após aceite do operador e revisor autorizados. Monitoramento intensivo inicial proposto: revisar aos 15, 30, 60 e 120 minutos e no próximo dia útil; frequência sujeita a equipe e janela aprovadas. Não agendar automaticamente.

## 5. Contenção e rollback
Acionar contenção para exposição indevida, corrupção/perda de dados, indisponibilidade crítica, falha de login/MFA generalizada, migração falha, falta de integridade do backup ou violação de escopo. Restringir novas escritas e acessos, interromper integrações afetadas, preservar logs e evidências, comunicar TI e responsável de privacidade quando aplicável. Não destruir dados ou executar restauração precipitada.

| Situação | Procedimento |
|---|---|
| Primeira publicação falha antes de abrir | manter fechado, preservar evidências, corrigir candidato em DEV/HML e repetir quatro gates; não existe versão produtiva anterior para rollback |
| Atualização falha sem alteração incompatível de schema/dados | avaliar versão anterior e compatibilidade, obter aprovação, publicar SHA anterior previamente homologado e verificar smoke tests |
| Migração incompatível ou dados afetados | não reverter somente código; preservar estado atual, avaliar recuperação coordenada e perda de dados, restaurar banco/mídia em destino isolado e vazio com manifesto verificado, testar integridade, ACL e sessões, aprovar troca de destino |
| Incidente de segurança | conter, revogar sessões e chaves afetadas de forma coordenada, investigar, aplicar 10.06, avaliar comunicação; não reativar acesso sem autorização |

Não usar `pg_restore --clean` no banco ativo. Não restaurar dados corporativos no HML pessoal. Em recuperação, medir perda de dados e tempo real, verificar anexos, chaves e sessões, registrar decisão de retomada. RPO 24h/RTO 4h são metas propostas e precisam de comprovação. Não prometer rollback instantâneo.

## 6. Termo operacional de abertura (em branco)
SHA publicado, ID do deploy, janela, responsável/revisor, resultado dos nove bloqueadores, smoke tests, referência de backup, incidentes/pendências e decisão: a preencher em registro institucional restrito. Decisão inicial NO-GO. Só registrar GO com evidências e autorização. Se falhar, registrar NO-GO/retorno e novo candidato; não avançar automaticamente.
