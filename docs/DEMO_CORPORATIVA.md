# Zen Plus — expansão corporativa / protótipo funcional

Branch pessoal `demo-expansao-corporativa`, derivada de `demo-chamados-atual`. Referência: proposta técnica v0.2 de 27/11/2026. Sem alteração na produção.

## Rodar no Windows

Pare o servidor anterior (Ctrl+C). Use um banco novo e não reutilize credenciais de produção. Em PowerShell:

```powershell
cd C:\projetos\central-zen
git fetch origin
git switch demo-expansao-corporativa
git pull origin demo-expansao-corporativa
npm.cmd ci
$env:DEBUG = "True"
$env:DATABASE_URL = "sqlite:///demo-corporativa.sqlite3"
$env:HOST = "127.0.0.1"
$env:PORT = "8000"
$env:DEMO_PASSWORD = Read-Host "Senha de demonstração"
npm.cmd run demo:corporativa
Remove-Item Env:DEMO_PASSWORD
npm.cmd run demo:servir
```

Acesse http://localhost:8000. O servidor dedicado não carrega o .env, não agenda coletas, recebe ambiente vazio para integrações e usa mídia local separada. O seed cria somente registros fictícios, 17 contas (dez setores, Diretoria, Desenvolvimento, Administração, três prestadores adicionais e gestor TI) e 50 demandas sintéticas. Executar novamente restaura perfis de demonstração sem duplicar demandas. A senha informada é usada por todas, com hash nativo; nunca usar em produção. O seed bloqueia PostgreSQL, Render, DEBUG desativado ou banco diferente.

Logins setoriais: demo.sucesso, demo.marketing, demo.financeiro, demo.comercial, demo.cadastro, demo.cac, demo.sinistro, demo.faturas, demo.rastreamento, demo.ti. Perfis especiais: demo.diretoria, demo.dev, demo.admin, demo.suporte, demo.infra, demo.seguranca, demo.gestor.

## Entrega

- Área de trabalho nativa após login: visão geral, demandas da equipe, encaminhamentos, nova demanda.
- Origem e destino veem somente o registro compartilhado; destino e papéis plenos operam atribuição, estados e validação. Comentários compartilhados, histórico com autor, reabertura, cancelamento, atualização com verificação de versão.
- Insights calculados no servidor a partir dos registros: backlog, prazo, entregas, mediana, retrabalho, dependências, categorias/estados. Filtro setorial para Diretoria e Desenvolvimento e período de conclusão/criação. Estados atuais são fotografia atual, não série histórica.
- Acesso pleno explícito na área corporativa e Insights. Perfis de teste Diretoria/Desenvolvimento também usam superusuário nativo para funções gerais. A operação global de chamados é acessível pela área global; menu lateral continua exigindo autorização de prestador efetiva. A administração geral não ganha escopo corporativo só pelo nível legado.
- Menu de audiência (métricas/Influenciadores/Corporativo legado) restrito para perfis corporativos comuns fora do Marketing. Recursos nativos de agenda, demandas pessoais, projetos, arquivos, chat e mural são preservados; regras de registros privados, quadros pessoais e grupos de chat continuam vigentes. Não habilita leitura indiscriminada de mensagens privadas.
- Migração aditiva 0043, sem CRM/carteira/SGA novos. Não reescreve integrações legadas de Marketing. Não há integração com ZenTracking nesta etapa.

## Limites / antes de homologar

MVP usa um setor principal por conta e papéis explícitos sem tela de gerenciamento desses perfis (seed). A tabela corporativa ainda é independente das equipes nativas; sincronização e administração granular devem ser projetadas. O controle de permissão legado de arquivos, projetos, pesquisas, APIs e exportações requer auditoria integral antes de qualquer adoção corporativa. Não substituir as Demandas pessoais já existentes; decidir convergência após avaliação. Aprovação especializada, anexos, checklist, notificações de encaminhamento, exportação e configuração granular de métricas ficam para etapas seguintes. Acesso pleno do protótipo não concede credenciais de terceiros, nem quebra a privacidade do chat. Não fazer deploy com o Blueprint da produção.

## Homologação

Teste demo.cac criando demanda para Cadastro, demo.cadastro atualizando o estado, demo.financeiro tentando abrir a URL de terceiro (404), demo.diretoria/demo.dev consultando todos os setores e Insights, demo.admin sem fila automática. Teste chamado pelo cabeçalho, fila no menu só para suporte, e valide os cálculos de Insights com as demandas reais. Rode `node --test test/corporativo.test.js`, `npm.cmd test` e a suíte PostgreSQL em ambiente isolado. Não confundir exemplos fictícios com dados de negócio.

## Organograma hierárquico

O organograma usa um único nó Zen, os vínculos `pai_id` e a ordem das equipes, cartões compactos com liderança em destaque, membros e conectores compartilhados. A demonstração cria Fundadores, Corporativo/Diretoria, os setores e Administração (equipe de teste adicional). Cadastro/CAC aparecem sob Sucesso do Cliente; Sinistro/Faturas/Rastreamento sob Financeiro, como exemplo visual do print, não como confirmação de subordinação real. A hierarquia não altera permissões. Lideranças e membros adicionais são fictícios, sem login. Em bancos já populados, pare o servidor e execute `npm.cmd run demo:organograma` no ambiente local configurado. Esse comando reordena somente equipes marcadas da demo, acrescenta pessoas fictícias e mantém contas, senhas, demandas e chamados. Ele pode sobrescrever a ordem e cores de teste; não apaga equipes. Novos bancos recebem a hierarquia no seed. O modo Minha equipe apresenta pai e filhos; Toda a empresa exibe a árvore completa. O arraste e as rotas de administração nativas permanecem.

## Editor da estrutura e delegação

Em Equipe > Toda a empresa, administradores, Diretoria e Desenvolvimento (perfis explícitos) e contas delegadas editam a árvore, criam níveis/equipes, definem líderes, membros, cores, descrições, subordinação, ordem e identidade da raiz. A visualização simples está disponível pelo botão Somente visualizar. Administradores de contas concedem/revogam a autorização em Permissões, inclusive para fundadores com conta ativa. A associação a uma equipe chamada Fundadores ou Diretoria não concede autorização por si só. As rotas de administração de contas e configurações de acesso permanecem protegidas. A exclusão pela estrutura bloqueia projetos, arquivos e agenda vinculados; a edição de membros pode alterar os acessos nativos herdados da equipe. Não altera perfil corporativo explícito, permissões de chamados ou senhas. A migração 0044 é aplicada no startup; não execute demo:organograma após personalizar, pois esse comando repõe a hierarquia fictícia inicial. Novo comando não é necessário para atualizar dados existentes. Logs de auditoria registram ações de edição/delegação com identificadores de conta.

### Arraste direto

Na visão Toda a empresa, arraste pelo título do setor. Solte no centro ou imediatamente abaixo de outro setor para subordiná-lo; nas laterais para ordenar no nível do destino; no topo Zen para retirar a subordinação. Pessoas e líderes podem ser arrastados para outro setor ou para Sem equipe. Alt+arraste mantém também o vínculo anterior. O indicador aparece apenas durante o gesto e não há menu de confirmação. O lápis discreto abre a edição de nomes, cores e liderança. A hierarquia e as autorizações permanecem no banco; não repopule a demonstração.

### Organização dos ramos

Os cards mantêm a largura uniforme e o espaço reservado por ramo, mas a altura agora depende apenas do próprio pai (48 px de separação). Isso elimina fileiras de altura global. Conexões curvas acompanham o ramo. Arraste o fundo para navegar; os controles discretos de zoom e Enquadrar ajudam a visualizar árvores grandes. Na tela Equipe, a confirmação do servidor solicita atualização do bloco vivo, preserva o deslocamento horizontal e anima os cards; durante o arraste o bloco fica protegido contra substituições por SSE. Na Administração, a recarga normal permanece como alternativa. O zoom é apenas da visualização atual. Não há posicionamento livre persistido nem mudança nas permissões, no banco ou nos vínculos existentes.

## Chat rápido e reuniões (protótipo local)

O botão de chat foi transferido do cabeçalho para o canto inferior direito. O painel rápido usa as conversas e histórico existentes; os grupos das equipes aparecem mesmo vazios. A busca permite iniciar conversas diretas entre contas ativas. Chat é ferramenta comum para perfis corporativos, sem liberar leitura de chats privados alheios. Contas legadas mantêm suas regras anteriores. Grupos setoriais seguem a associação às equipes nativas (não o perfil corporativo isoladamente). Anexos e recursos avançados ficam no chat completo.

Acesse /chat/reunioes/ para criar salas temporárias com convidados explícitos. Até seis contas, duas horas, um processo de servidor; não há persistência de salas após reiniciar. A sala exige login e convite e usa a autorização existente. WebRTC P2P sem STUN/TURN externo, áudio/vídeo desligados ao entrar, compartilhamento da tela substitui a câmera durante a apresentação, sem áudio do sistema. Whiteboard sincronizado por traços, slides de texto sincronizados pelo organizador; PowerPoint/PDF são apresentados via compartilhamento de tela. Seleção de dispositivos, ganho digital do microfone, volume de reprodução e seleção de saída se suportada pelo navegador. Moderador envia comando de mute individual ou geral; o cliente coopera e pode reativar voluntariamente (não há unmute remoto nem bloqueio SFU). Gravação experimental composta de vídeos e áudio no navegador do organizador com aviso e consentimento de todos, download local, limite aproximado de 150 MB; não inclui whiteboard e slides nativos no arquivo. Nenhuma gravação em servidor, nenhuma gravação automática; novas entradas bloqueadas durante pedido/gravação. Para produção, avaliar SFU (LiveKit), TURN, HTTPS, gravação server-side, políticas de retenção/auditoria e testes de carga. Demonstração local restrita ao localhost; para testar múltiplas contas use perfis separados do Chrome/Edge e permita câmera/microfone. Não exponha o servidor de demo na rede.

## Salas maiores: SFU local opcional

Ative o LiveKit local para salas de 10, 25 ou 50 vagas, com duração máxima de 8h. A capacidade é um limite de admissão, não um benchmark. O modo P2P continua limitado a 6 e 2h. O SDK fica instalado separadamente em infra/meetings, sem alterar as dependências do Zen Plus. O servidor de mídia local usa credenciais públicas de desenvolvimento exclusivamente em loopback. Não exponha portas ou credenciais na rede.

Em um terminal, com Docker Desktop iniciado:
```powershell
docker run --rm --name zen-meetings -p 127.0.0.1:7880:7880 -p 127.0.0.1:7881:7881 -p 127.0.0.1:7882:7882/udp livekit/livekit-server --dev --bind 0.0.0.0 --node-ip 127.0.0.1
```

Em outro, na raiz do projeto, com as variáveis da demo corporativa configuradas:
```powershell
npm.cmd install --prefix infra/meetings
$env:ZEN_MEET_SFU = '1'
npm.cmd run demo:servir
```

O frontend solicita token curto, exclusivamente para a conta convidada; moderação usa a API de mídia e o sinal de mute existente. Áudio de todos os inscritos, vídeo paginado em 9 pessoas, priorizando qualidade baixa para reduzir decodificação. O whiteboard só é devolvido no polling quando a versão muda. A gravação permanece experimental e local, incluindo as câmeras da página atual e o áudio recebido. Não há Egress, armazenamento centralizado, TURN público, persistência de salas ou implantação de produção. Para produção, homologar CPU/rede, HTTPS/WSS, TURN, credenciais fortes, Egress e política de retenção. Para retornar ao modo básico, remover ZEN_MEET_SFU e reiniciar. Não use a configuração --dev fora da máquina local.

## Sala em tela cheia, contatos de setor e agendamento

A sala tem palco de vídeo, controles circulares em dock inferior, participantes e configurações em painéis laterais e quadro/slides no palco. SFU mantém até nove câmeras da página, podendo acrescentar apresentador ou participante fixado; o compartilhamento ganha destaque. Em SFU, há destaque do orador ativo. A câmera continua substituída pela tela durante a apresentação. A chamada particular mostra o contato em destaque e a própria imagem em janela menor, sem quadro, slides, mão, gravação ou moderação. É iniciada por uma conversa direta; somente os dois têm acesso. O convite chega por mensagem e aviso visual consultado a cada três segundos enquanto o Zen está aberto; o destinatário aceita/recusa. Expira em 90 segundos se não aceita. Não há toque sonoro ou push específico de ligação, nem entrega fora da aplicação além das notificações nativas do chat.

Contatos por setor: os dez setores corporativos são listados. Enviar mensagem ao setor cria um grupo privado separado, com o solicitante e os colaboradores ativos do setor no momento da criação. Isso não libera o histórico do grupo interno. Os convites são individuais e seguem as regras dos grupos nativos; mudanças posteriores na composição não atualizam automaticamente aquele contato. Cada colaborador também pode ser selecionado para abrir uma conversa direta e ligar. O contato exige perfil de pessoa ativo.

Marcar reunião pelo chat ou pela central de reuniões: título, convidados, data/hora de Brasília, duração e capacidade. Convites individuais chegam pelo chat; o link é protegido por convite. O banco guarda a reunião e os convidados (migração 0045), inclusive após reinício; a sala de mídia é criada na entrada no horário marcado e o estado efêmero não sobrevive ao reinício. O organizador pode cancelar na central. Não há sincronização com Google Calendar ou com a Agenda nativa nesta etapa, nem lembretes automáticos. O agendamento usa horário UTC-03 explicitamente, até 90 dias. As limitações de mídia, gravação e capacidade SFU anteriores permanecem. Atualize a branch e inicie a demonstração normalmente para aplicar a migração.

### Setores fixos no chat

Os dez setores ficam na própria lista, no chat completo e no botão flutuante. A primeira abertura cria um contato privado; os próximos cliques reutilizam a mesma conversa (migração 0046). O grupo interno não é exposto. O solicitante não pode desfazer o atalho, arquivar ou encerrar esse contato; seus participantes iniciais são os membros ativos do setor naquele momento. Os destinatários veem o contato recebido quando há mensagem. Setores sem outro colaborador ativo permanecem visíveis, desabilitados até haver contato disponível. Contatos antigos continuam no histórico. Não existe mais a navegação obrigatória para a página de setores.

A seção Setores fixados inicia recolhida, com + para expandir e − para recolher. O total de mensagens não lidas permanece no título. A preferência de abertura é preservada na aba do navegador, separadamente no chat rápido e completo, inclusive durante atualizações dos blocos vivos. A busca expande os resultados setoriais automaticamente. Não há alteração no banco.

O controle Setores fixados usa um único símbolo: + fechado, − aberto. A altura e a opacidade da seção são animadas em 280 ms; cliques rápidos revertem a transição sem saltos. O botão é acessível via teclado, com aria-expanded e itens inativos quando fechados. A preferência de redução de movimento é respeitada. Atualizações de mensagens restauram o estado sem reanimar a abertura.

## Homologação pessoal no Render

Build: npm ci --omit=dev --no-audit --no-fund. Start: npm run demo:render. Runtime Node 22. Variáveis ZEN_HOMOLOGACAO=1, SECRET_KEY aleatória de pelo menos 32 caracteres, DEMO_PASSWORD e DEMO_ADMIN_PASSWORD distintas. Usa HTTPS e cookies seguros, sem credenciais corporativas, sem coletas. A base inicial usa SQLite descartável, repopulado ao reinício; para persistência, configure DATABASE_URL com a URL interna do PostgreSQL pessoal central-zen-demo-db (banco e host explicitamente validados). O seed roda uma única vez e recusa banco não vazio sem marcador. Não há cópia de dados locais. O plano free perde arquivos locais e pode dormir. Modo P2P de até 6 participantes, STUN em HTTPS; TURN/SFU externo não incluído neste deploy. Nunca exponha dados reais neste ambiente.

## Reuniões imediatas e calendário integrado

Iniciar agora é explícito e ignora data/hora preenchida; Marcar reunião exige data futura. Ambas persistem reunião, convidados e equipes vinculadas (0047); a agenda mês/semana/lista mostra o evento sem duplicação. Os convidados veem o título e podem abrir a sala; outros membros das equipes envolvidas veem somente bloqueio genérico, sem acesso à sala. Reuniões encerradas permanecem no histórico. Videochamadas particulares espontâneas não geram compromisso. A abertura da sala usa uma janela independente quando o navegador permite pop-ups; em Chrome/Edge com Document Picture-in-Picture, o controle Janela flutuante reduz a chamada mantendo os dispositivos e controles básicos. Ao fechar essa janela, volta para a janela original. Não navegar para outro endereço na janela que mantém a chamada. Se o navegador bloquear pop-ups, abre na mesma aba. Não há teste real de PiP/mídia neste commit.

## Central de apresentações

Na reunião (organizador), abra Slides > Escolher arquivo ou apresentação. PDF, imagens, PPTX, DOCX, XLSX, CSV e TXT locais, até 20 MB e 150 páginas de prévia. Google Slides por URL de leitura sem login: exportação PDF no servidor até 10 MB, com host e redirecionamentos restritos. Documentos Google privados permanecem privados; baixar PDF ou compartilhar a aba autenticada. Não há OAuth Google neste estágio. PDFs são renderizados com PDF.js, Office com leitor OOXML e canvas: texto, imagens/posições básicas em slides, texto/tabelas simples do Word, valores de células das planilhas (sem executar fórmulas, gráficos, macros, layout complexo ou temas completos). Use PDF para fidelidade visual; compartilhamento de tela para edição, animação ou formatos antigos. Somente a página atual rasterizada JPEG fica no servidor em memória; convidados presentes recebem imagem por rota autorizada e navegação sincronizada. A fonte permanece no navegador do apresentador. Parar apresentação ou encerrar sala libera a página. Não inclui as páginas de arquivos na gravação local. Build npm ci instala os importadores locais via postinstall. Para desenvolvimento já instalado execute npm run preparar:apresentacoes. Não há armazenamento permanente dos arquivos.

### Visualização e preparação de dispositivos

Documentos verticais abrem ajustados à largura (até 1100 px de base, com rolagem); horizontais abrem em página inteira. Ajuste de largura/página inteira, zoom local 50–300% e restauração da visualização são independentes para cada participante. PDFs verticais são rasterizados com resolução maior, sujeitos à compressão do JPEG. Pré-entrada de reuniões e chamadas particulares: seleção de câmera, microfone, saída de áudio, prévia local, medidor de entrada, teste de saída e controles de ganho/volume. Câmera e microfone desligados por padrão, só transmitidos após entrada; escolha de saída depende do suporte e das permissões do navegador. Dispositivos podem ser alterados na reunião. Não há teste de mídia real nesta revisão.

### Seleção coletiva de convidados

Marcar todos, desmarcar todos e seleção por setor na criação e no agendamento de reuniões. As caixas de setor e geral refletem o estado parcial das pessoas. Cada conta aparece uma única vez, agrupada pelo perfil corporativo (contas sem setor em Outros colaboradores). A capacidade inclui o organizador; seleção acima do limite bloqueia o envio sem desmarcar pessoas silenciosamente. Reuniões iniciadas pelo chat continuam limitadas aos participantes elegíveis da conversa.

### Convites de reuniões maiores

Até 100 pessoas por lista de reunião (99 convidados e organizador), inclusive por seleção coletiva de setores. Convite e capacidade simultânea são independentes. No Render sem SFU, a sala continua com seis vagas simultâneas; seleções maiores geram aviso não bloqueante. A agenda e os convites são gravados para todas as contas selecionadas. Se a sala lotar, convidados podem tentar entrar novamente quando uma vaga liberar. Reunião com 80 pessoas simultâneas exige infraestrutura SFU ampliada e homologação de carga; não habilitada nesta alteração.

### Palco de apresentação e anotações

Arquivo apresentado ocupa a coluna principal à esquerda; os vídeos continuam na lateral direita, recolhível, com chat temporário da reunião. Ampliar palco oculta a lateral e compacta os controles. A importação fica recolhida durante a apresentação. PDF portrait abre pela largura disponível, sem o antigo teto de 1100 px. Ferramentas vetoriais por página: caneta, marca-texto, linha, seta, retângulo, círculo/elipse, texto, borracha, desfazer/refazer, limpar, laser temporário. Coordenadas normalizadas preservam posição em zoom e tamanhos diferentes. Organizador controla autorização de coanotação; convidados presentes recebem atualizações por polling. Até 80 marcações por página e 300 por documento, 12 estados de histórico por página; troca de arquivo/encerramento/reinício libera o conteúdo. Chat da reunião (60 mensagens, 500 caracteres) separado do chat corporativo, sem armazenamento permanente. Sem exportação de PDF anotado ou gravação dessas marcações nesta fase. Testar em navegadores reais.

### Contas individuais de homologação

No Render pessoal, entre como administrador, abra Administração > Pessoas e acessos > Pessoa. Informe nome, usuário, senha inicial individual, setor corporativo, equipe correspondente do organograma e nível Editor (recomendado para avaliadores). E-mail opcional. O cadastro grava pessoa, conta, perfil colaborador e vínculo de equipe na mesma transação. A senha inicial exige troca no primeiro acesso. Não concede papel de diretoria/desenvolvimento pelo setor; níveis administrativos devem ser usados apenas por responsáveis autorizados. Para encerrar o teste, use Bloquear no menu da pessoa. Contas criadas não são redefinidas pelo seed e ficam no PostgreSQL de homologação. Os campos novos estão limitados à criação no ambiente config.homologacao; edição de perfis corporativos existentes não faz parte desta alteração.

### Administração por abas

A Administração abre em Pessoas e acessos. Solicitações, Equipes e organograma, Permissões e Configurações têm URLs próprias via `?secao=` e apenas a aba escolhida é renderizada. Busca, paginação, edição de pessoas, alterações de equipe, solicitações e configurações retornam à seção pertinente. Restrições existentes de superusuário continuam vigentes. Links antigos por âncora são encaminhados à seção correspondente. Nenhuma mudança de banco ou de permissões.
