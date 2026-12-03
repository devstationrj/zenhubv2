# Zen UX/UI 2.0 — demonstração independente

Branch pessoal: demo-ux-ui-2.0, derivada de demo-expansao-corporativa. Não fazer merge nem publicar na produção sem homologação.

## Entregue nesta primeira etapa
- Camada de identidade visual usando os tokens atuais e preservando tema, rotas e permissões.
- Comandos Ctrl/Cmd+K: navegação e ações já disponíveis para a conta; não é pesquisa de registros.
- Favoritos e densidade por conta e navegador, sem guardar conteúdo pessoal.
- Atalhos na página inicial corporativa; navegação e administração existentes preservadas.
- Foco visível, responsividade e preferência de movimento reduzido.

## Pendente
Busca de registros com autorização no servidor; página Meu dia consolidada entre setores; revisão de notificações e formulários; refinamento de chamados, chat, reuniões, agenda, demandas, arquivos; integração entre módulos; auditoria de acessibilidade e testes de usabilidade. Não marcar essas etapas como entregues antes de testes.

## Render isolado
Serviço sugerido central-zen-ux-ui, branch demo-ux-ui-2.0, runtime Node 22, build npm ci --omit=dev --no-audit --no-fund, start npm run demo:render, health /saude/. ZEN_HOMOLOGACAO=1. Para demonstração temporária não definir DATABASE_URL: o servidor usa SQLite local efêmero; não usar o banco existente. SECRET_KEY, DEMO_PASSWORD e DEMO_ADMIN_PASSWORD exclusivos e configurados como segredos, jamais no Git. Não conectar integrações reais. Para persistência, criar banco exclusivo e adaptar explicitamente a validação de identidade do banco no servidor de homologação. Não executar o Blueprint corporativo da raiz.

## Validação necessária
npm run auditar; npm test; npm run test:pg; testes em navegador com colaborador e administrador, permissões revogadas, celular, teclado, temas claro/escuro. Verificar que favoritos de módulos revogados deixam de aparecer e que o banco de demonstração permanece separado.

## Segunda entrega — fluxos
- Filtros locais de registros já autorizados: chamados, demandas internas, arquivos e convidados (sem modificar as seleções).
- Notificações não lidas e histórico separados; eventos do chat por conta.
- Meu dia corporativo: cabeçalho e atalhos, ainda sem consolidação de agenda e tarefas pessoais.
- Feedback de tamanho e proteção de saída nos formulários de nova demanda interna e chamado; sem rascunho persistente.
- Pendente: busca universal no servidor, foco individual completo, DND/push, painéis laterais, anexos e tópicos de chat, apresentação em reunião, cronograma, versões de arquivos, integrações e testes de UX. P2P tem 6 vagas simultâneas; 100 convites não equivalem a 100 participantes simultâneos.

## Terceira entrega — produtividade prioritária
- Meu dia em /meu-dia/: agenda pessoal e reuniões convidadas, próximos compromissos, prazos dos quadros acessíveis, demandas internas atribuídas, chamados próprios e contadores de comunicação. Mantém área setorial separada.
- Busca em /busca/, acessível pelo menu e Ctrl+K: demandas internas, chamados, agenda dos próximos 90 dias, cartões e trabalhos (recorte da consulta existente), projetos, arquivos e pessoas. Reusa escopos e verifica acesso a cartões; não inclui mensagens ou texto interno de documentos. Limite de 20 resultados por grupo.
- Testes adicionados para normalização e isolamento por setor/permissões. Ainda requer execução da suíte, testes de integração e homologação de navegador. Sem migração e sem mudança de credenciais ou infraestrutura.
- Próximas prioridades: chat/reuniões, agenda e disponibilidade, painéis laterais, integração de módulos, testes de segurança e usabilidade.

## Quarta entrega — comunicação
- Chat: filtros Todas, Não lidas, Fixadas, Pessoas e Grupos; atalhos de reuniões imediatas e agendadas. Mantém a busca de diretório existente.
- Painel de inspeção de mensagens, anexos e registros compartilhados já carregados na conversa autorizada, com salto para mensagem. Não é pesquisa histórica de todo o banco; não inclui threads novas.
- Hub de reuniões por abas (salas, criação, agendadas), modos explícitos de criação imediata ou agendamento e seleção global esclarecida. Mantém convites e permissões existentes.
- Palco de apresentação: redução de espaço ocupado por participantes e controles, sem substituir zoom, ferramentas de anotação e seleção de dispositivos existentes.
- Ainda necessário: testar em navegador com múltiplas contas, dispositivos e compartilhamento; capacidade simultânea continua 6 P2P/até 50 SFU configurado. Nenhuma mudança na infraestrutura de mídia.

## Quinta entrega — Agenda 2.0
- Atalhos para Meu dia, compromisso pessoal e reunião agendada; filtro de itens na visão Lista, reaplicado após atualização ao vivo.
- Disponibilidade de reuniões internas: consulta autenticada restrita a convidados elegíveis da conversa, com identificação de conflito por sobreposição de intervalos e sugestões de até três alternativas no mesmo dia. Retorna apenas ID da conta e indicador de conflito, sem títulos nem detalhes de outras reuniões.
- Antes de enviar o agendamento no navegador, consulta ou reutiliza o resultado do intervalo e convidados selecionados; conflito exige confirmação. É uma advertência, não bloqueio transacional de concorrência. Sem JavaScript, o fluxo original continua.
- Escopo deliberado: não lê compromissos privados, agendas externas nem assume jornada de trabalho; convite registrado não é garantia de presença. Testes unitários adicionados, homologação de integração/navegador pendente. Sem alteração em banco ou mídia.

## Sexta entrega — painéis laterais de trabalho
- Consulta lateral por clique no chamado, demanda interna ou compromisso (lista, mês e semana). Diálogo nativo com foco contido, Escape e retorno à página completa; links continuam normais sem JS.
- Reutiliza formulários e rotas originais de classificação, atendimento, comentários e transições; na agenda reutiliza edição validada com versão do registro e formulário de visibilidade. Prévia de agenda exige o mesmo acesso do detalhe; anexos abrem em separado.
- Salvamento pelo painel com CSRF e allowlist local de ações; o servidor continua responsável pela autorização e validação. Feedback de falhas, aviso de alterações não enviadas e atualização da região de listagem ao fechar após salvar. Não introduz novas permissões nem muda as regras de acesso existentes.
- Limites: exclusão e operações de anexar imagens ficam na página completa; reuniões e cartões de quadros da agenda continuam com navegação própria. Contadores agregados de páginas não são atualizados pela troca da lista. Não há homologação em navegador nem execução da suíte completa confirmada.

## Sétima entrega — integração entre módulos
- Chat → demanda: ação na mensagem abre rascunho com referência da conversa e ID da mensagem. Verifica acesso e corte de histórico. O conteúdo não é copiado; colaborador descreve a ação e escolhe lista autorizada.
- Chamado → reunião: verifica acesso ao chamado, prepara título com protocolo e sugere solicitante e responsável elegíveis; organizador revisa convidados e horário.
- Demanda interna/cartão → agenda: prepara compromisso pessoal com prazo quando disponível e referência de origem, sem copiar descrição. Agenda permite abrir referência sob permissão original.
- Reunião → demanda: formulário em outra aba, com referência da reunião e campos de decisão/próximos passos. Exige convite registrado; não é ata automática nem transcrição.
- Arquivo/trabalho → outros módulos: copiar endereço interno protegido para compartilhar manualmente; não concede novas permissões. Arquivos externos sem anexo continuam com a ação original de abrir link.
- Sem novas tabelas ou migrações; referências são textuais, não relações persistentes com sincronização bidirecional. Testes unitários adicionados; suíte completa, testes de navegador e revisão de segurança pendentes.

## Oitava entrega — consolidação executiva
- Camada `zen-executive.css` reaproveita tokens da marca; unifica raios, espaçamento, hierarquia de títulos, cabeçalhos de painéis e tabelas, formulários, estados vazios e tipografia de indicadores. Layout compacto aplica densidade também a tabelas e painéis. Ajustes específicos em telas até 1100px e 700px; preserva o palco de reunião.
- Modo escuro: contraste dos botões principais, navegação lateral e estados. Tabelas de chamados e demandas com região nomeada e foco para rolagem por teclado. Respeita preferência de movimento reduzido.
- Revisão de fluxo: reuniões no menu principal, ícone de busca, Ctrl+K não abre sobre outros diálogos. Busca e Meu dia não exibem nome de quadro ao receber cartão/lista de acesso restrito. Reconsulta conflitos antes de enviar agendamento no navegador.
- Homologação visual e funcional ainda não concluída. Nenhuma alteração de banco, credenciais, mídia, produção ou regras de acesso. A melhoria é incremental, não redesenho total dos módulos.

### Matriz de homologação (executar antes de promoção)
| Cenário | Resultado esperado |
|---|---|
| Tema dia/noite, compacto/confortável | Contraste legível, estados e densidade coerentes |
| 1920×1080, 1366×768, 390×844 | Sem rolagem horizontal de página; tabelas/quadros rolam internamente |
| Teclado, Tab, Esc, Ctrl+K | Foco visível; diálogo fecha e devolve foco; sem empilhar diálogos |
| Conta sem acesso e cartão recebido | Busca, Meu dia e rotas não expõem registros ou nomes de quadros restritos |
| Chamados/demandas/agenda no painel | Edição autorizada, erro preserva formulário, lista atualiza após salvar |
| Chat, anexos e mensagens | Filtros após atualização ao vivo e acesso somente à conversa permitida |
| Reunião imediata/agendada | Consulta de conflito atualizada, convites elegíveis e cancelamento |
| Apresentação PDF vertical e slides | Zoom, anotações, janela flutuante e controles de mídia funcionais |
| Integração entre módulos | Referências não concedem acesso; criação exige revisão e confirmação |
| Testes automatizados | Executar npm test, npm run auditar e, se houver banco de teste isolado, npm run test:pg |

Não considerar deploy bem-sucedido como aprovação de homologação.

## Nona entrega — homologação: estabilidade da sessão (prioridade crítica)
- Diagnóstico em 30/11/2026: logs de dez inicializações com SQLite temporário entre 15h45 e 15h59 (Brasília). A sessão é armazenada em tabela do banco; o sistema não tem timeout de minutos (14 dias). O disco efêmero do serviço gratuito pode perder banco, arquivos e sessões em deploy/recriação. Não mascarar isso com autenticação sem revogação ou bypass do login.
- Corrigida a renovação conjunta do cookie e da linha de sessão. Mantém 14 dias, renovação após uma hora, assinatura, HttpOnly, SameSite=Lax, Secure em produção e revogação por logout/senha/conta.
- Endpoint leve /sessao/status/ confirma a autenticação antes de recarregar após falha de tempo real; reconexão progressiva em queda temporária. Alteração de permissões e sessão comprovadamente inválida continuam forçando atualização. Nenhum keep-alive para impedir suspensão do Render.
- Testes unitários de renovação adicionados. Homologação de navegador e suíte completa pendentes. Mudanças agrupadas em branch de correção e publicadas juntas para evitar um deploy por arquivo.
- Bloqueio de infraestrutura: para manter sessões e dados entre reinícios, usar PostgreSQL exclusivo da nova homologação, com SECRET_KEY estável, e armazenamento persistente para anexos. Não reutilizar o banco da demo anterior nem a produção. Não alterar plano/contratar serviços sem aprovação; o modo SQLite atual continua explicitamente descartável. Reduzir frequência de deploys durante teste.

## HML — segurança de autenticação / Argon2id
- Auditoria estática: o sistema já armazenava scrypt com salt aleatório e aceitava PBKDF2-SHA256 legado. Nunca aceitar texto puro. Não foi feito acesso aos hashes reais nem a senhas dos usuários.
- Branch isolada hml/seguranca-argon2id: Argon2id nativo Node >=24.7 (recomendado 24 LTS atualizado), PHC v19, m=19456 KiB, t=2, p=1, salt aleatório de 16 bytes e tag de 32 bytes. Parâmetros iniciais OWASP; aferir custo no Render antes de aumentar. Limita concorrência a 2 operações e fila a 32, limita parâmetros de hashes legados. Não altera esquema varchar(128).
- Novos cadastros, pedidos de acesso e alterações passam a usar Argon2id. Login com senha válida migra hashes antigos via atualização condicional, sem sobrescrever troca concorrente; passes antigos de 24h podem deixar de funcionar após rehash. Login direto por passe não migra hash sem senha. Contas inativas e formatos desconhecidos não autenticam. Não exportar hashes em logs ou relatórios.
- Pré-requisito de implantação: atualizar Node do ambiente HML para 24 LTS, rodar npm ci, npm test e npm run auditar, validar login antigo/novo, concorrência, troca de senha, sessão e seed. O servidor HML recusa runtime sem Argon2. Não promover a produção; manter rollback capaz de verificar Argon2, pois versão antiga não autentica hashes novos. Banco persistente exclusivo e SECRET_KEY estável continuam pendentes. A branch não foi publicada no Render.
- 2FA posterior: TOTP RFC 6238 com QR de cadastro, confirmação antes de ativação, segredo cifrado com chave separada do banco, códigos de recuperação de uso único armazenados por hash, proteção contra replay e limite de tentativas. Sessão plena e passe de 24h somente após segundo fator; revogar passes anteriores na ativação/revogação. Piloto em administradores, recuperação auditada, expansão gradual; avaliar WebAuthn/passkeys para resistência a phishing. Não implementado nesta entrega.

### HML — gestão de sessões e recuperação da publicação Argon2id
- O deploy 41a1a23 falhou com SyntaxError no servidor de homologação, antes da abertura do banco; a versão anterior permaneceu live. Corrigidos servidor e CLI, com consultas parametrizadas para identificar formatos. Testes obrigatórios de Argon2id, renovação e gestão de sessões antes da abertura do banco HML.
- Migração 0048 adiciona descrição aproximada do dispositivo à sessão e versão revogável do passe de 24h. Acesso em /contas/sessoes/: somente sessões próprias ativas, sessão atual preservada, revogação POST com CSRF, identificador opaco HMAC. Não guarda IP nem agente bruto. Sessões anteriores sem descrição aparecem como não identificadas.
- Ao revogar uma ou todas as demais sessões, invalida todos os passes lembrados da conta, encerra conexões SSE no servidor atual e registra evento de auditoria. Passes anteriores ao novo formato deixam de funcionar; login com senha gera novo passe. Não garante desconexão imediata de mídia P2P já estabelecida, nem impede novo login com senha conhecida.
- 2FA ainda não implementado. Banco SQLite temporário continua sendo bloqueio de persistência. Não promover produção; validar login e troca de senha e revogação em dois navegadores. Rollback de código deve manter leitura de hashes Argon2id caso gravados.

### SEC-06 / SEC-07 — TOTP e recuperação (piloto condicionado)
- Implementação voluntária, vinculada à sessão: senha primeiro, desafio de 5 minutos, segundo fator antes de emitir sessão autenticada. Conta protegida não pode usar passe de 24h, mesmo se ainda tiver cookie antigo. Ativação exige senha atual e TOTP, revoga demais sessões e passes.
- TOTP RFC 6238, SHA-1/6 dígitos/30 segundos, tolerância de um passo antes/depois, último passo aceito registrado para impedir replay. Cinco falhas por conta provocam bloqueio de 15 minutos; desafio também limitado a cinco tentativas. Segredo de 160 bits cifrado AES-256-GCM com chave exclusiva MFA_KEY de 32 bytes e AAD por conta.
- QR gerado localmente por qrcode-generator (MIT, blob upstream df13f829bf41f36b82f0ed85751ed3b4c39cfeb8, licença em backend/vendor), sem chamadas externas. Chave manual alternativa. Oito códigos aleatórios de 128 bits, armazenados somente como SHA-256 com domínio separado; mostrados uma vez, consumidos atomicamente. Rotação exige senha e TOTP ou código de recuperação restante; invalida conjunto anterior e outras sessões. Sem recuperação via e-mail ou SMS.
- Teste sintético com SQLite em memória, RFC 6238, cifra vinculada à conta, geração QR, desafio anônimo, replay, uso único, rotação e bloqueio. Testes incluídos na barreira de inicialização HML. Não declarar aprovação antes dos logs; teste em PostgreSQL e navegador ainda necessário.
- Ativação real exige MFA_PILOTO=1, MFA_KEY e banco PostgreSQL persistente (SQLite só em debug local). Não configure chave no Git; backup seguro da chave fora do banco, restauração validada, ambiente dedicado. O ambiente Render Free atual tem SQLite descartável; manter piloto desativado. Antes de obrigar administradores, definir recuperação auditada em caso de perda de todos os fatores, testar troca de autenticador e revisar fluxos de autenticação alternativos. WebAuthn/passkeys posterior.

### SEC-08 — dispositivos reconhecidos e troca de autenticador
- Deploy 44f1e89 confirmado live: testes RFC 6238, cifra, QR local, integração SQLite e recuperação aprovados nos logs; 17/17 contas demo em Argon2id. Ativação real ainda condicionada à persistência e MFA_KEY.
- Reconhecimento voluntário de navegador somente após TOTP válido (não após código de recuperação). Cookie opaco aleatório de 256 bits, HttpOnly, Secure em produção, SameSite=Lax, 30 dias sem renovação automática; apenas hash no banco, até 10 registros por conta. Nome aproximado do navegador, último login, expiração, revogação individual/todos e auditoria. Não autoriza login, não substitui senha/TOTP e não é impressão digital do hardware. Alterações de senha, versão dos passes e segredo TOTP invalidam registros anteriores. Remover reconhecimento não encerra sessão; isso continua na seção de sessões. Um cookie por navegador, ao registrar outra conta substitui o cookie anterior.
- Troca de autenticador exige senha atual e código do autenticador existente ou recuperação. Desafio vinculado à sessão por 5 minutos; segredo anterior permanece válido até confirmação do novo. Um código de recuperação usado para iniciar a troca é consumido mesmo se abandonada. Confirmação invalida códigos antigos, demais sessões, passes e reconhecimento, gera oito códigos novos de uso único. Sem desligar 2FA. Bloqueio por conta e proteção de replay mantidos.
- Teste automatizado adicional em SQLite isolado verifica reconhecimento pós-TOTP, impossibilidade de login só por reconhecimento, expiração, isolamento, revogação, troca em duas fases e invalidação dos códigos. Testes de navegador e PostgreSQL pendentes. Não habilitar obrigatoriedade antes de recuperação administrativa auditada e backup/restore de banco e chave. Sem alterações corporativas.

### MTG-01 — Zen Meetings 2.0 em P2P (piloto de desenvolvimento)
- Branch hml/meetings-2-p2p a partir de 6a769e9; não inclui a branch WebAuthn pendente. Sem servidor de mídia, mudança de custos ou infraestrutura. Limite P2P de 6 simultâneos incluindo organizador e externos; reserva de vaga para organizador ausente. Convites internos continuam até 100, não representam vagas.
- Link externo opcional por reunião normal, gerado pelo organizador em Convites externos, inclusive agendadas. Token aleatório de 256 bits, hash SHA-256 no banco, link exibido uma vez. Modos manual (recomendado) e auto; desativar ou gerar novo invalida link e identidades anteriores. Identificação declarada por nome/empresa opcional, não verificada. Não cria usuário corporativo nem atribui req.usuario ao convidado. Rotas públicas separadas, sessão anônima + CSRF, ID temporário negativo, HTML independente, no-store/no-referrer, autorizações verificadas em cada ação. Espera até aprovação (manual), horário, organizador presente e vaga. Ações externas limitadas à mídia, chat, mão e consentimento; sem administração, anexos internos ou rotas corporativas. Apresentação da sala disponível após admissão e entrada. Sala de espera no painel Pessoas e na página de configuração. Revogação interrompe sinalização e remove participante do estado compartilhado; mídia direta pode continuar brevemente até clientes fecharem peers; P2P não permite garantia de expulsão imediata de clientes modificados, mute coercitivo, fonte de vídeo ou impedir gravações locais. Somente homologação/debug e P2P; não usar links em reuniões reais/confidenciais até revisão e teste.
- Identidades e fila em memória (até 100 por sala/500 total), perdem-se em reinício; link/política dependem do banco. A sessão anônima existente expira em 2h; reentrada por link se necessário. SQLite Render temporário segue sendo bloqueio. Links são credenciais bearer, não publicar; conferir logs de proxy e acesso, aplicar rate limiting por IP/convite antes de produção. Sem coorganizadores/relatórios persistentes ainda.
- Diagnóstico P2P: número de conexões e RTT médio de pares quando disponível, botão de reconexão, até duas tentativas automáticas por peer em estado failed, intervalo 15s, negociação pelo menor ID. Sem TURN novo, portanto redes restritivas podem falhar. Testar em Chrome/Edge/Firefox/Safari, rede externa/4G, reconexão, compartilhamento, consentimento e remoção. Os testes HTTP automatizados verificam autorização, link, CSRF e limite; não verificam mídia WebRTC real. Não homologar 60–100 simultâneos sem SFU.

### MTG-02 — UX/UI do Zen Meetings
- Tema visual dedicado, palco com galeria e orador (estimativa local dos níveis de áudio quando disponíveis; compartilhamento de tela e participante fixado têm precedência), busca e estado dos participantes, chat acessível sem apresentação, pré-entrada com dispositivos recolhíveis, identidade pública e hub renovados. Preserva P2P, apresentações, ferramentas de anotação e controles existentes.
- Deploy anterior be05c24 falhou no teste HTTP por resposta 403 à criação da reunião; renovado token CSRF do navegador de teste após login. Não alterar a proteção do servidor. Nova execução necessária para confirmar correção. Testes visuais, dispositivos, janela flutuante e mídia real pendentes.

### Zen Presenter 2.0 — PRES-01 a PRES-11 (piloto P2P)
- PRES-01/02: palco flexível, painéis recolhíveis, miniaturas locais (janela de cinco páginas), salto direto por número, ajuste à largura/página e orientação do arquivo. PRES-03: biblioteca local do apresentador até oito arquivos de 20 MB cada; páginas rasterizadas já exibidas armazenadas em cache transitório de até 4 MB por sala, com descarte de páginas antigas; anotação separada por documento. Arquivos e notas locais não sobrevivem à recarga da aba. Não é biblioteca corporativa persistente.
- PRES-04/05: modo apresentador com prévia da próxima página, notas privadas locais e cronômetro existente; navegação independente opcional de colaboradores nas páginas ainda em cache do documento ativo; convidados externos só recebem página atual, não podem consultar histórico. Transferência de controle e navegação integral pelo original não implementadas. PRES-06: post-it/comentário, autor, permissão individual, ferramentas anteriores, marcações preservadas na troca de documento. Sem camada de revisão persistente.
- PRES-07: prévia vertical de documentos Word e texto/Markdown (texto simples); alternativa de conversão isolada Office→PDF em tools/presenter-office (Docker, sem rede), ainda manual e não implantada/testada. Fidelidade integral, conversão automática e edição interativa de planilhas pendentes. PRES-08: Google Slides, Docs, Sheets exportáveis por link permitido, sem OAuth privado. Não alterar permissões de arquivos confidenciais.
- PRES-09: MP4/WebM local de até 200 MB, captura do elemento de vídeo via captureStream/mozCaptureStream no navegador do apresentador, controles centralizados e áudio misturado à voz quando há trilha capturável. Vídeo via P2P, não é distribuição sincronizada de arquivo por cliente; suporte e qualidade dependem do navegador/rede. Sem upload integral ao Render. PRES-10: PNG anotado da página atual e PDF raster integral até 150 páginas/32 MB, com snapshot de anotações e renderização do arquivo local no navegador do organizador; não inclui notas privadas, texto selecionável ou metadados de autoria. PRES-11: histórico no banco, últimos 100 registros visíveis por organizador, somente título, nome, quantidade e horário, sem arquivos; persistência real exige banco permanente.
- Testes acrescentados: sintaxe JS, motor de cache, autorização individual, preservação por documento, URLs Google, estrutura PDF/xref, HTTP com autorização/navegação/histórico/exportação. Incluídos na barreira de inicialização HML; ainda precisam executar. Homologação visual e mídia real, compatibilidade de arquivos e OAuth pendentes. Nenhuma alteração de produção, serviço pago ou infraestrutura; P2P limitado a seis.

### Zen Meetings — conforto visual e moderação
- Convidados presentes deixam a fila; recusados e convidados que já ingressaram não aparecem como pendentes. Reentrada com autorização válida preservada. Contador de solicitações no botão Pessoas.
- Mãos levantadas com ordem temporal, indicador na galeria e painel de pessoas. Organizador pode passar/retirar a palavra e baixar a mão de qualquer participante presente, inclusive externo; não ativa microfone nem concede privilégio. Bastão liberado ao sair, ser removido ou expirar a presença. Palco segue orador designado por padrão; compartilhamento e fixação local têm precedência, galeria opcional.
- Painéis de pessoas, chat e dispositivos sobrepostos, menus compactos, ferramentas de anotação recolhíveis, biblioteca/notas alternáveis e apresentação com trilha de vídeo recolhida inicialmente. Teste HTTP ampliado para fila, mão, autorização do bastão e remoção; validação visual e mídia real ainda pendentes. Mantém P2P e seis vagas. Sem alteração corporativa.

### Zen Presenter Studio — revisão visual 3
- Área editorial clara para documentos, moldura escura discreta, cabeçalho de arquivo e barra inferior única (páginas, escala e anotações). Ajuste por tamanho real da área útil, retrato em largura automática limitada inicialmente a 920px, paisagem em página inteira, opções manuais e zoom local.
- Importação em painel sobreposto, estado vazio dedicado, biblioteca/notas sob demanda, ferramentas flutuantes com seleção persistente e retorno rápido ao modo navegação. ESC recolhe as ferramentas. Vídeos opcionais e modo foco continuam disponíveis. Permissões de exportação e anotação mantidas; somente colaboradores autorizados visualizam ferramentas de desenho.
- Mantém P2P, os recursos do Presenter 2 e a infraestrutura existente. Testes HTTP verificam o template e a distinção entre organizador e participante. Validação visual e interação em navegador real ainda necessárias.

### Quadro branco — calibração
- Paleta de quatro cores rápidas e seletor personalizado de 32 px; área de desenho separada, sem borda ou letterboxing interno. Proporção lógica 1000×550 mantida, redimensionamento pela área disponível e bitmap até 2× DPR. Coordenadas normalizadas pelo retângulo real do canvas, não pela área do painel; preserva os traços existentes no protocolo P2P.
- Captura de ponteiro por ID, cancelamento seguro, pontos de clique e amostragem limitada a 200 pontos por traço. Testes de proporção e normalização em várias dimensões/escalas incluídos na suíte Presenter. Validação de clique real, caneta e toque em navegador pendente. Sem alteração de infraestrutura ou permissões.

### Quadro branco — fluxogramas colaborativos
- Caneta livre preservada. Formas: processo, decisão, início/fim, entrada/saída e texto. Arrastar para inserir; selecionar para mover, editar rótulo/cor ou excluir. Conectar clicando origem e destino; setas acompanham os blocos, rótulos editáveis no seletor de objetos. Exclusão de bloco remove conexões associadas. Paleta compacta preservada.
- Estado efêmero compartilhado pelo protocolo existente, máximo de 250 traços/objetos por sala. Autor ou organizador edita/exclui seus objetos, com revisão por objeto para detectar conflitos. Convidados externos continuam sem acesso ao quadro. P2P sem alterações de infraestrutura. Testes unitários e HTTP incluídos na suíte de homologação. Validação de interação e renderização em navegador real pendente. Sem auto-organização, persistência ou exportação do fluxograma nesta etapa.

### Chat da reunião — gaveta vertical
- Gaveta sobreposta à direita, sem alterar as dimensões do palco, responsiva e recolhível pelo botão do dock, seta ou Escape. Mantém apresentação e quadro branco abertos; Pessoas e Dispositivos continuam mutuamente exclusivos com o chat. Mensagens próprias à direita, demais à esquerda, horário, estado vazio, contador de não lidas limitado ao histórico atual em memória (60 mensagens), envio protegido contra cliques duplicados. Foco e atributos acessíveis, movimento reduzido respeitado.
- Sem alteração de permissões, mídia P2P ou armazenamento. Teste HTTP de estrutura incluído; comportamento visual em navegador real ainda precisa ser validado.

### Zen Meetings — seleção e gestão de participantes
- Criação organizada em detalhes, participantes e revisão. Diretório por setores recolhíveis, busca por nome/setor, seleção individual/global/setorial, resumo lateral com remoção individual e organizador automático. Limites de convite e mídia separados, mesmos campos de formulário e validação original.
- Gaveta Pessoas com métricas, filtros de presença, abas Na reunião, Espera, Autorizados e Convites (últimas três no piloto do organizador), cartões legíveis, ações de passagem de palavra e moderação, estados vazios, contadores e acesso a convite externo. Convidados autorizados ainda não presentes separados da espera; entradas efetivadas não retornam à fila.
- Novas reuniões sem origem restrita recebem marca persistente de ampliação de convites (migração 0054). Rotas internas exclusivas do organizador consultam contatos elegíveis e permitem adicionar internos à lista/agenda, sem alterar vagas P2P. Reuniões anteriores e originadas de conversa não ampliam o escopo. Convites externos continuam com política existente; não há e-mail, moderadores ou histórico de presença nesta entrega. Testes HTTP de autorização, idempotência, seleção e abas acrescentados; teste visual e confirmação de deploy pendentes.

### Chat — abertura padrão e aba persistente
- Chat abre automaticamente após ingresso em reunião coletiva. A preferência de recolher permanece durante a participação; aba vertical na borda direita permite reabrir sem acessar o dock. Apresentação e quadro mantêm o chat. Pessoas/Dispositivos e janela flutuante ocultam temporariamente a gaveta, restaurada ao retornar; chamada particular mantém comportamento anterior. Contador de não lidas considera visibilidade real. Sem alteração de mídia ou permissão. Validação visual em navegador pendente.

### Presenter — acesso às anotações
- Botão Anotar e caneta rápida na esquerda da barra inferior, paleta ancorada à esquerda sem herdar recorte dos painéis de importação; seletor de cor compacto. ESC fecha a paleta antes do chat. Mensagem contextual para participantes sem autorização e slides de texto (anotações continuam limitadas a arquivos rasterizados). Permissões originais preservadas. Teste de estado da paleta por papel e revogação e estrutura HTML adicionados; verificação visual no navegador ainda pendente.

### Zen Meetings — padrão visual desde a pré-entrada
- Identidade compartilhada com a sala ao vivo: superfícies grafite/azul, controles de mídia com estados consistentes, tipografia, bordas e espaçamento. Prévia local separada dos dispositivos; níveis de microfone, seleção de saída e teste preservados. Ganho/volume em configurações avançadas recolhíveis, ação de ingresso principal, aviso de privacidade e layout responsivo. Entrada externa e espera com o mesmo cabeçalho e superfícies; sem mudança no fluxo de autorização ou transmissão. Testes de estrutura e preservação dos controles acrescentados; verificação visual e dispositivos reais pendentes.

### Zen Meetings — palco livre, fila de fala e propriedades do quadro
- Cabeçalho de marca/título preservado na pré-entrada e ocultado durante a chamada. Nome, capacidade, modo de mídia, voltar e janela flutuante no menu Mais. Gravação indicada no dock. Grade adapta-se à contagem de câmeras visíveis (1 a 6 no P2P), com última linha equilibrada e modo orador/fixação preservado; em desktop o chat aberto reserva espaço, em telas menores sobrepõe-se ao palco.
- Fila de fala com ordem temporal monotônica no servidor, ícone de mão e número circular ao lado do nome na câmera e em Pessoas; total compacto no dock e no chat. Os indicadores levam ao filtro de mãos levantadas. Organizador pode passar a palavra ao primeiro da fila em ação atômica, preservando autorização e baixando a mão desse participante; não ativa microfone.
- Fluxogramas: tamanho de fonte 10–40, negrito, alinhamento e cor de texto independentes do preenchimento, contorno e espessura 1–8. Conectores preservam estilo/rótulo. Inspetor flutuante; ajuste automático por medição de texto no navegador ao aplicar, com quebra de linha, limites da área do quadro e tamanho manual por largura/altura percentuais. Textos muito grandes ainda podem ser truncados no limite físico do quadro. Propriedades validadas no servidor e sincronizadas com revisão por objeto; compatibilidade com objetos anteriores. Testes de permissão, ordem, estilo, dimensões e estrutura adicionados. Validação visual em navegador e chamada real pendente. P2P, seis vagas, nenhum serviço novo ou ambiente corporativo alterado.

### MTG-DS — Design System e temas da Central Zen
- Uma paleta semântica em frontend/static/css/meet-theme.css, com 53 tokens e variantes dia/noite; os dez módulos de estilos existentes conservam suas responsabilidades de layout e usam os tokens. Cores fixas restantes nos módulos são as quatro amostras do quadro e sombras/backdrop, deliberadamente independentes do tema. Superfície de edição do Presenter acompanha o tema, mas páginas, vídeo, sobreposições de mídia e cores do conteúdo não são invertidos. Whiteboard mantém papel branco para preservar contraste das anotações existentes.
- Um parcial de estilos e um de escolha de tema são compartilhados por hub, pré-entrada, sala, convite externo, espera, gestão de convidados e histórico. Claro/Escuro/Auto usa central-zen:tema em localStorage e o data-tema existente; Auto conserva Dia das 6h às 18h, conforme hora do navegador. Mudanças em outras abas são refletidas e a janela flutuante replica os atributos do tema. Menu Mais contém o seletor ao vivo; não reintroduz cabeçalho na sala.
- Verificação estática: todas as referências --mt-* definidas; 14 pares de cores essenciais em cada tema atingem contraste >=4.5:1. Isso não equivale a auditoria de acessibilidade completa. Testes unitários de tokens/preferência e HTTP de templates adicionados à barreira de startup HML. Validar visualmente desktop/mobile, dispositivos e janela flutuante nos navegadores suportados.
- Escopo desta entrega: fundação visual. Não inclui novos recursos de mídia, IA, TURN/SFU, persistência, atas ou editor de quadros avançado. Sem mudança de custos ou produção.

### MTG-CORE — Etapa 02, estabilidade e dispositivos
- Perfis locais de câmera 180p/15, 360p/24 (padrão), 720p/30 solicitados ao navegador; resolução real variável. Eco, ruído e AGC nativos configuráveis, com preferências locais, sem prometer processamento avançado ou qualidade garantida. Volume por participante multiplicado pelo volume geral; somente recepção local na reunião coletiva.
- Heartbeat continua durante operações de mídia; timeout HTTP e backoff limitado de 2–8s, recuperação por até 45s desde última resposta válida, botão tentar agora e evento online. 401/403/404/409 encerram acesso local sem contornar autorização; não reingressa automaticamente. Saída local funciona sem servidor. Dispositivo removido informa e desativa a mídia, sem ativar outro microfone automaticamente; mudanças de dispositivos debounced.
- Diagnóstico P2P com RTT, perda por diferença de contadores, jitter e qualidade indicativa (não MOS), amostras indisponíveis exibidas como —, qualidade por pior conexão. ICE restart em falha/desconexão prolongada, três tentativas automáticas com intervalo mínimo 10s, reset quando conectado; negociação em estado estável. Sem TURN, não garante recuperação em redes restritivas. Orador ativo com limiar e histerese, precedência da tela, pin e bastão preservada. Novo CSS segue tokens dos dois temas.
- Testes de funções puras, sintaxe e estrutura adicionados ao conjunto de homologação. Testes reais de áudio/vídeo, desconexão, múltiplos navegadores, dispositivos USB e concorrência ainda pendentes; não certificar qualidade de mídia nem produção. SFU/TURN corporativos, fundos virtuais, legendas, IA e gravações persistentes continuam no roadmap. Sem novos custos.

- Complemento MTG-CORE: perfil Full HD 1920×1080 a 30 fps, selecionável antes e durante a chamada, persistido na preferência local. Mantém 360p/24 como padrão. A resolução de captura é solicitada por constraints ideais, sem garantia da resolução transmitida (adaptação WebRTC, câmera, CPU e banda); diagnóstico atual informa a captura local. Sem alterações de capacidade, SFU/TURN ou custos.

- Correção de alinhamento da fila de fala: indicador ancorado no canto superior direito de Pessoas, ícone e número contidos no mesmo espaço; contador do lobby usa o canto inferior direito quando ambos estão visíveis. Preserva tema, ação de abrir fila e demais indicadores. Validação visual em navegador pendente.

- Refinamento da fila de fala: a posição individual (1, 2, 3…) aparece como sobrescrito sem círculo no próprio ícone de levantar mão, nas câmeras e na lista de participantes; o indicador solto em Pessoas foi removido. Chat mantém total de mãos e acesso à fila. Posição recalculada quando alguém baixa a mão, recebe a palavra ou sai; sem posição quando não estiver na fila. Testes de ordem e estrutura atualizados; revisão visual em navegador pendente.
