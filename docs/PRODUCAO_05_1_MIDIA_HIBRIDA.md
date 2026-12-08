# ZenHub — 05.1 Preparação para produção e arquitetura de mídia híbrida

Estado: proposta técnica para homologação, sem provisionamento, sem contratação e sem alteração do ambiente demo-ux-ui-2.0. Base: 7d434e7.

## Decisão de transporte

- Chamadas instantâneas do chat: P2P (1:1 ou grupos de até 6 pessoas, incluindo o iniciador). Não criar salas SFU para chamadas do chat. STUN e TURN de contingência, com credenciais temporárias.
- Reuniões com capacidade definida de até 6 pessoas simultâneas: P2P.
- Reuniões com capacidade acima de 6: SFU LiveKit desde a criação/primeira entrada, com objetivo de homologar 60 a 80 participantes. A lista de convites não equivale ao número de vagas simultâneas.
- A decisão de mídia deve ser persistida por sala no agendamento, validada no servidor e imutável durante a primeira versão. Não promover uma sala P2P em andamento silenciosamente; ao atingir 6, recusar a sétima entrada sem interromper os demais. Se necessário, criar uma reunião SFU. Uma migração ao vivo requer projeto e testes próprios.
- Falha do SFU não pode causar fallback para mesh acima de 6. Conservar autorização, isolamento das conversas, moderação, agenda, compartilhamento e Presenter independentemente do transporte.

## Diagnóstico do código

backend/web/visoes/reunioes.js escolhe MAX e TTL globalmente conforme meetMedia, e frontend/static/js/reunioes.js escolhe sfu pelo atributo data-sfu da sala. backend/web/meet-media.js é um adaptador exclusivamente local (não funciona em produção e usa endpoint local). A conexão P2P atual usa STUN, sem TURN autenticado. Não considerar o modo híbrido implantado até a execução das tarefas seguintes.

## Infraestrutura

- Render: aplicação Node 24, HTTPS, sinalização, autorização, agenda, banco PostgreSQL 16 e arquivos persistentes. Preservar serviço pessoal gratuito e dados fictícios. Criar produção isolada com nomes e credenciais próprios após aprovação financeira e de dados.
- Perfil piloto sugerido: 1 CPU/2 GiB para aplicação, banco de 1 GiB de RAM, 10 GiB iniciais para mídia (revisar cotas e crescimento). Um processo enquanto presença, sinais, documentos e quadro são mantidos em memória. Não habilitar múltiplas réplicas sem armazenamento compartilhado e coordenação.
- Usar /saude/ como health check (revalidar comportamento e dependências), backups criptografados externos e restauração isolada conforme docs/MEET_RECUPERACAO.md. Antes de receber dados reais, aprovar região, transferências internacionais/LGPD, política de retenção e acessos.
- LiveKit Cloud: https://cloud.livekit.io/ — projeto de homologação gratuito primeiro. Preço e quotas: https://livekit.com/pricing e https://docs.livekit.io/deploy/admin/quotas-and-limits/. Confirmar residência de dados e condições do plano; há região São Paulo. Não usar APIs de IA/telefonia desnecessárias.
- TURN para P2P: Cloudflare Realtime TURN (https://developers.cloudflare.com/realtime/turn/) ou coturn próprio em VPS com IP público e UDP/TLS. O Render Web Service não expõe as portas UDP necessárias a um SFU/coturn convencional. Não reutilizar credenciais locais, nem enviar API secret ao navegador.
- Configuração futura: endpoint SFU wss/https autorizado explicitamente na CSP, API key/secret no servidor, tokens de curta duração vinculados ao usuário, sala e sessão; integração TURN com credenciais efêmeras por participante autenticado, limites de requisição e expiração. Não registrar segredos, SDP, tokens ou mídia em logs. Os nomes das novas variáveis devem ser definidos com implementação e testes, e não são operacionais ainda.

## Sequência de implementação

1. Preparar isolamento, health check e orçamento (sem criar serviços até aprovação).
2. Separar política de transporte por sala e persistir escolha em migração; testar chat P2P com SFU disponível, reuniões P2P de 6 e SFU de 7+, agendamento/recarregamento, rejeição da sétima entrada e limites.
3. Implementar adaptador LiveKit de homologação externo atrás de configuração opt-in, com TLS, tokens e moderação; credenciais nunca no Git. Atualizar interface e CSP por sala. Testar falha do provedor.
4. Integrar TURN para P2P e verificar pares ICE direct/relay, UDP bloqueado e renovação de credenciais; manter testes locais sem tráfego externo.
5. Testar mídia real em redes distintas e aumento progressivo de salas SFU (7, 15, 25, 50, 60, 80), coletando perda, RTT, bitrate, CPU/memória, duração, GB e custo; validar a UX e recursos colaborativos.
6. Homologar restauração/rollback e operação real. Somente então promover versão e liberar produção.

## Critérios de aceite

- Nenhuma chamada de chat solicita credenciais SFU, inclusive quando SFU está configurado.
- A sala nunca mistura transportes; P2P jamais excede seis presenças.
- SFU indisponível retorna erro controlado, sem acesso indevido ou downgrade inseguro.
- 60–80 participantes é uma meta, não capacidade comprovada; medir uso real e limites do servidor, clientes e fornecedor.
- Suítes existentes SQLite/PostgreSQL/Chromium continuam aprovadas. Testes com provedores reais separados das suítes locais.
- Ambiente de homologação anterior permanece online. Sem chaves no Git, cobrança automática ou recursos pagos nesta etapa.

## 05.1.3 — primeira rodada implementada

A escolha é derivada do limite já persistido na agenda (até 6 = P2P, acima = SFU), sem migração redundante. Chat P2P tem limite fixo de 6 e TTL de 2h, independentemente do provedor. Limite SFU atual permanece 50 até homologação de capacidade; 80 é meta. O orçamento agregado P2P permanece 36 e o agregado híbrido 80, sujeitos aos limites configurados. Convidados externos continuam exclusivos do piloto P2P nesta rodada. O adaptador SFU permanece local, portanto a infraestrutura real, TURN e convidados SFU ainda dependem das próximas etapas. Testes de adaptador sintético não comprovam mídia real.

## 05.1.4 e 05.1.5 — integrações opt-in

TURN REST compatível com coturn: MEET_TURN_ENABLED=1, MEET_TURN_URLS e MEET_TURN_SECRET (exclusivo, no cofre e no coturn, nunca no Git). Credenciais de retransmissão são emitidas somente no ingresso autorizado P2P, têm validade até o fim da sala (máximo 2 h + 10 min) e não aparecem no poll. ICE conserva STUN e seleciona relay quando necessário. Não há revogação individual instantânea do TURN; dimensionar cotas por usuário, limite total de banda, bloqueio de destinos privados e multicast, monitoramento e rotação do segredo. Não ativar relay aberto. O modo externo de Cloudflare com API de emissão de credenciais é distinto e não está implementado. Testar UDP, TCP/TLS e relay real em redes diferentes.

SFU Cloud: MEET_SFU_ENABLED=1, MEET_SFU_URL=wss://<projeto>.livekit.cloud, MEET_SFU_API_KEY e MEET_SFU_API_SECRET. Dependências isoladas em infra/meetings: instalar em ambiente de homologação com npm install --prefix infra/meetings --omit=dev; gerar e revisar lockfile antes de produção. Credenciais só no ambiente, nunca no navegador; tokens de ingresso 60 s, vinculados à sala e conta, sem permissão de dados. CSP adiciona apenas o endpoint configurado em páginas SFU autorizadas. Rotação e revogação de credenciais/tokens, reconexão e remoção real devem ser testadas no provedor. Integrações desativadas por padrão; nenhum serviço comprado. O servidor demo Render atual não passa essas variáveis e não foi alterado. Não ativar antes de CI e testes de rede.

## 05.1.6 — validação de contingência

GitHub Actions: os runs 47900014995 e 47899828372 retornaram startup_failure sem jobs; reexecução de falhas foi recusada pela API com 403. Causa não confirmada. No checkout da branch, com Node 24 LTS, executar:

```sh
git fetch origin
git switch prep-producao-05-1
git pull --ff-only
npm ci --no-audit --no-fund
node --test test/meet-transport-config.test.js test/reunioes-sfu.test.js test/reunioes-convites.test.js test/reunioes-agenda-particular.test.js
npm run auditar
npm test
npm install --prefix e2e --no-save --package-lock=false --ignore-scripts --no-audit --no-fund playwright@1.56.1
npm exec --prefix e2e -- playwright install chromium
node --test --test-timeout=180000 e2e/meetings.spec.mjs
```

PostgreSQL: repetir a suíte usando banco descartável PostgreSQL 16 e TESTE_BANCO=pg-real, TESTE_DATABASE_URL de teste. Não apontar ao banco corporativo. Os dois testes unitários de configuração de mídia passaram em Node 22.16.0, em cópias dos arquivos do commit c600d41 verificadas pelos hashes de blob do Git; sem rede, sem SDK real. Isso não substitui as suítes do projeto em Node 24. Corrigida a fixture de recuperação da agenda: mantém o provedor disponível até o cenário explicitamente offline.

## 05.1.7 — piloto separado (preparado, não provisionado)

Criar manualmente Web Service gratuito separado no Render, nome sugerido zenhub-midia-hml, branch prep-producao-05-1, auto-deploy desligado, somente depois de aprovar CI/local. Não usar o Blueprint render.yaml de produção. Build: `npm ci --omit=dev --no-audit --no-fund && npm install --prefix infra/meetings --omit=dev --no-audit --no-fund`. Start: `npm run demo:render`. Health check: `/saude/`. Variáveis: NODE_VERSION=24, ZEN_HOMOLOGACAO=1, ZEN_HOMOLOGACAO_MIDIA=1, SECRET_KEY, DEMO_PASSWORD, DEMO_ADMIN_PASSWORD (valores exclusivos e fortes no painel). Não configurar DATABASE_URL: o servidor bloqueia banco externo no piloto e usa demo-midia-render.sqlite3 e media-demo-midia-render. Não usar dados reais. O sistema executa testes direcionados adicionais no startup apenas neste piloto. MEET_TURN_ENABLED=0 e MEET_SFU_ENABLED=0 inicialmente; quando houver provedores e orçamento aprovados, adicionar credenciais separadas de HML no painel e ativar um recurso por vez. Não compartilhar segredos no chat. Dependências LiveKit exigem lockfile revisado antes de produção. A branch e o serviço demo estável não devem ser substituídos por este piloto.

## Teste de aceitação com provedores reais

Registrar evidências de: P2P direto e TURN forçado por rede restritiva (confirmar candidate-pair relay em getStats, sem coletar IPs/SDP); SFU com sete participantes reais ou simuladores autorizados e mídia bidirecional; duas salas simultâneas com transportes diferentes; chamadas do chat sem tokens SFU; falha de provedor sem downgrade; desconexão/reconexão; compartilhamento, Presenter e moderação; convidados externos somente P2P até homologar SFU. Medir transferência e custo antes de ampliar a 50/80. Não declarar capacidade aprovada com mocks.

## 05.1.9 — estabilização e ensaio de mídia local

CI do commit 9f22632: auditoria lint/Knip/recursos aprovada, Chromium 6/6, SQLite e PostgreSQL 888/890 cada (1 falha idêntica, 1 skip legado). Falha: contrato estático do Presenter esperava o reset de apresentacaoOcupada no início de cleanup; a integração TURN inseriu iceRelays antes dele. Ordem restaurada e teste reforçado para limpar as credenciais e atribuí-las apenas à sessão P2P. Reexecutar as suítes completas.

### Ensaio de mídia real sem provedor comercial

Usar uma máquina de desenvolvimento isolada (preferencialmente Linux/VM ou WSL com todos os processos no mesmo ambiente), Node 24 LTS, Chromium e dependências do repositório. Não expor portas de desenvolvimento à internet. Não usar .env corporativo nem DATABASE_URL. Instalar os binários open-source do LiveKit e do Coturn conforme seus projetos oficiais; registrar versão/digest antes dos ensaios.

```sh
npm ci --no-audit --no-fund
npm install --prefix infra/meetings --omit=dev --no-audit --no-fund
npm install --prefix e2e --no-save --package-lock=false --ignore-scripts playwright@1.56.1
npm exec --prefix e2e -- playwright install chromium
```

Em terminal separado, iniciar LiveKit local com `livekit-server --dev` (endpoint 127.0.0.1:7880, chaves de dev exclusivamente locais; não abrir para a rede). Depois:

```sh
ZEN_MEET_LOCAL_SFU=1 node --test --test-timeout=180000 e2e/meetings-media-local.spec.mjs
```

O ensaio usa sete sessões independentes, dois publicadores de áudio/vídeo sintéticos e cinco ouvintes. Exige bytes RTP recebidos em todos. Não equivale a 60 participantes ou câmeras reais.

TURN: iniciar Coturn em laboratório descartável, vinculado a 127.0.0.1:3478, com relay IP loopback, autenticação REST (`use-auth-secret`), segredo aleatório descartável de pelo menos 32 caracteres, sem CLI, sem multicast e faixa de portas pequena. A permissão de peers loopback, se necessária ao ensaio, é exclusivamente para VM isolada; jamais em produção. Configurar o mesmo segredo no ambiente local ZEN_MEET_LOCAL_TURN_SECRET (não registrar, não versionar). Então:

```sh
ZEN_MEET_LOCAL_TURN=1 node --test --test-timeout=180000 e2e/meetings-media-local.spec.mjs
```

O teste força ICE relay somente no navegador de teste e comprova RTP e candidate-pair relay nos dois sentidos. A aplicação normal continua selecionando a melhor rota automaticamente. Registrar versões, duração, falhas e números de RTP sem coletar IPs/SDP ou segredos. Os ensaios não são executados por padrão; exigem servidores locais e dependências instaladas. Sem resultado real, não liberar produção ou elevar o teto de participantes. Documentação oficial: https://docs.livekit.io/transport/self-hosting/local/ e https://github.com/coturn/coturn. Nenhuma contratação necessária.

## 05.2.1 — política de qualidade adaptativa (implementação inicial)

Diretriz aprovada: miniaturas até 360p, galeria padrão 720p e foco 1080p, alvo 30 FPS. SFU captura câmera com alvo 1080p para oferecer três camadas de simulcast (360/720 e original), VP8, dynacast e limite de envio de 3,5 Mbps na camada principal. Camadas solicitadas por qualidade LOW/MEDIUM/HIGH, áudio de todos, vídeo apenas visível. Foco único com prioridade compartilhamento, fixação, orador designado e orador ativo. Câmera ou rede incapaz de 1080p pode produzir camadas inferiores; resolução/FPS efetivos e bitrate devem ser medidos em homologação, não são garantias. P2P mantém seleção manual, padrão novo 720p/30 e adaptação existente; preferências previamente salvas são respeitadas. Compartilhamento de tela solicitado até 1920x1080/30. O limite de quatro miniaturas no destaque e refino de paginação ficam na próxima etapa. LiveKit e Coturn reais adiados por decisão do responsável até aprovação da diretoria/financeiro. Testes sintéticos e CI continuam sem custo de provedor. Referência: https://docs.livekit.io/reference/client-sdk-js/interfaces/TrackPublishOptions.html.

## 05.2.2 — gerenciamento inteligente de câmeras

Paginação SFU baseada em uma lista única de participantes: galeria até nove blocos em 720p, palco com um foco em 1080p e até quatro miniaturas em 360p, painel lateral de documentos/quadro até quatro miniaturas de 360p. O foco permanece em todas as páginas sem duplicar vagas. O orador, fixação ou compartilhamento que estiver fora da página passa ao foco; ausentes são ignorados e o número da página é limitado após saídas. Modo foco de quadro/apresentação sem painel de câmeras suspende todos os vídeos remotos; o áudio continua inscrito para todos. Estado desejado das assinaturas evita alternância repetida em polls/eventos e cancela vídeos pendentes ao trocar de página, com reavaliação após reconexão. Os comandos são exclusivos do SFU; P2P segue como antes. Testes de 60/80 são da lógica de paginação e assinaturas simuladas, não carga real nem capacidade liberada. Galeria de nove vídeos 720p pode consumir mais que a média orçada de 4 Mbps; medir na homologação. A capacidade do servidor segue 50 até próxima etapa. A qualidade e consumo reais dependem de SDK, camadas, rede e dispositivos. Nenhum serviço contratado.

## 05.2.3 — capacidade configurável (60 e 80)

Variável de ambiente MEET_SFU_ROOM_MAX aceita exclusivamente 50 (padrão), 60 ou 80. O teto da sala SFU é limitado também ao orçamento agregado do processo (80 presenças por padrão, incluindo P2P; máximo P2P 36 e seis por sala). Uma sala de 80 cheia consome todas as vagas agregadas, portanto não há capacidade para outras chamadas simultâneas nesse cenário. A lista de convites permanece 100 incluindo organizador. O servidor verifica o limite na disponibilidade, criação, abertura e ingresso, inclusive reuniões agendadas recuperadas após reinício. Se a configuração for reduzida, salas SFU acima do teto ficam indisponíveis para novos ingressos, sem converter para P2P. Diagnóstico restrito exibe teto configurado e efetivo. Testes sintéticos concorrem por 60/80 vagas, verificam excesso, autorização, snapshots sem sinalização P2P, moderação e liberação. Não representam benchmark de CPU, memória, rede ou transmissão real. Não habilitar acima de 50 antes de homologação da diretoria/financeiro e medição de mídia real. Nenhuma infraestrutura paga provisionada.

## 05.2.4 — resiliência (primeira rodada)

O heartbeat HTTP e a recuperação de mídia SFU têm estados independentes: falha HTTP usa backoff existente (até 8 s), evento offline avisa de imediato e online/retorno à aba força poll. Uma resposta HTTP bem-sucedida não esconde a recuperação de áudio/vídeo. Validação do snapshot exige a mesma presença, e redirecionamento para HTML de login termina a sessão. Janela máxima de recuperação 45 s (abaixo da expiração de presença do servidor de 60 s); ao exceder, sai e libera recursos. 401/403/404/409 e desconexão definitiva do SDK encerram a sessão, sem emitir novos tokens nem contornar revogação/expulsão. LiveKit usa reconexão nativa (Reconnecting/SignalReconnecting/Reconnected), reavalia assinaturas e mantém a sessão durante falhas transitórias; não inventa reconexão após expulsão. P2P tenta ICE restart, rollback da oferta local quando a sinalização falha e nova tentativa após recuperação HTTP. Incluídos testes de lógica, rollback e interrupção HTTP no Chromium com identidade de presença preservada. Testes de mídia real e rede restritiva ficam para a homologação. Não promete recuperação de reunião após expiração, reinício do processo ou desconexão definitiva. Nenhuma contratação.
