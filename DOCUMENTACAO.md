# Zen Plus

Sistema de trabalho da Zen: demandas, agenda, projetos, arquivos e comunicação das equipes.
Reúne a operação e as informações compartilhadas em um só lugar.

## Contexto do negócio

As equipes da Zen usam o Zen Plus para organizar o trabalho e acompanhar estas frentes:

| Frente | Onde está |
|---|---|
| Demandas e anotações | quadros de cada conta (`quadro`, `lista`, `cartao`), em `backend/dominio/quadros.js` |
| Trello | importação de quadros por JSON em `dominio/importacao-trello.js`, com prévia e original preservado; a leitura por API continua em `integracoes/trello.js` |
| mLabs (agendamento de posts) | catálogo em `backend/integracoes/registro.js`; ainda sem código |
| RD Station CRM (funil de vendas) | Métricas > RD Station > Comercial (e o resumo na Visão geral), `backend/integracoes/rd_crm.js`; **só contagens**, nenhum dado de cliente |
| RD Station Conversas (atendimento) | Métricas > RD Station > Conversas, `backend/integracoes/rd_conversas.js`; geral, por setor, por atendente e o relatório do mês (canal, assunto, abertas/encerradas, transferidas, mensagens), **só contagens e tempos** |
| RD Station Marketing | Métricas > RD Station > Marketing, `backend/integracoes/rd_marketing.js`; o mês: conversões por ativo, e-mails de campanha e de automação, **só contagens** |
| Tráfego pago (Meta e Google Ads) | canal + `metrica`, busca em `backend/integracoes/` (`fontes.js` é a lista) |
| YouTube, Kwai, Podcast | canais + `metrica` |
| Agenda (Pessoal, Da equipe e Conjunta; mês, semana ou lista) | `itemagenda`, `backend/dominio/agenda.js`, `backend/web/visoes/agenda.js` |
| Influenciadores | `influenciador` |
| Corporativo (perfis dos diretores) | `perfil` |

O CRM de vendas da empresa é separado, também em Node.js. A central **não** mexe
nele. Do RD Station Conversas (`RD_CONVERSAS_TOKEN`) ela só lê contagens e tempos médios
do atendimento. Do RD Station CRM (`RD_CRM_TOKEN`) ela só **lê contagens** do mês — quantas
negociações entraram, de onde e em que etapa estão — e não guarda nada disso no banco. Leads entram num funil de SDR lá; a ligação entre os dois é um passo
futuro, ainda não implementado.

## Decisões já tomadas — não reabrir sem motivo

- **Node.js (>= 22.13) com Express e Nunjucks. Sem Django.** Decidido em
  25/09/2026, por causa do tempo real: o painel antigo perguntava ao servidor a
  cada 12 segundos o que tinha mudado, e a presença ("fulano está editando")
  dependia de "bater ponto". Agora o servidor empurra a mudança na hora, por
  Server-Sent Events. O `/admin` do Django deixou de existir: tudo que ele fazia
  tem tela própria (Administração, cadastros) ou comando (`backend/cli.js`).
- **SQLite em desenvolvimento, PostgreSQL em produção**, decidido pela variável
  `DATABASE_URL`. Vazia = SQLite (`db.sqlite3`). As tabelas mantêm os nomes de antes
  (`core_demanda`, `auth_user`...): um `db.sqlite3` criado pelo Django é adotado pelo
  `node backend/cli.js migrar` sem perder nada, e as contas antigas continuam entrando (o hash
  PBKDF2 do Django é reconhecido).
- **Destino de produção: VPS simples da HostGator (Ubuntu 22.04, data center no Brasil).**
  Decidido em 29/09/2026, no lugar da Hetzner em Ashburn: com os dados no Brasil a
  LGPD não pesa (e vai pesar quando a central encostar nos leads), e a equipe, que está
  no Brasil, sente menos atraso. A empresa já é cliente da HostGator. A hospedagem
  **compartilhada** dela continua sem servir (não roda Node atual, nem conexão longa).
  Instalação e atualização pelos scripts `.sh` de `scripts/` (ver README). A HostGator não
  faz backup desse plano: `scripts/backup.sh` faz, e a cópia precisa sair do servidor.
  **Render como alternativa** (20/10/2026): `render.yaml` na raiz sobe
  o painel com um clique (web Starter + PostgreSQL + disco para as artes, região Virgínia).
  Serve para subir rápido, mas **os dados ficam nos EUA**: a ressalva da LGPD vale aqui.
  Para isso o código ganhou `MEDIA_ROOT` (a pasta das artes, para o disco montado fora do
  projeto) e a rota `/saude/`, que responde antes da checagem de host e do HTTPS.
- **Um processo só.** A lista de "quem está com qual tela aberta" e as conexões de
  tempo real vivem na memória do processo. Para dois ou mais processos, o passo seguinte
  é propagar `hub.publicar` entre eles (LISTEN/NOTIFY do PostgreSQL); a interface do
  `Hub` não muda. Enquanto for um servidor pequeno, não precisa.
- **O Kwai não tem API** de criador. Esses números são lançados à mão.
  É por isso que `metrica` tem o campo `origem`. E um lançamento feito (ou corrigido)
  à mão vira `origem = manual` e **a coleta automática nunca o sobrescreve**.
- **A busca nas APIs roda dentro do servidor**, sozinha: enquanto alguém acompanha as
  Métricas (a cada minuto ela confere, e só vai às plataformas se o número tem mais de
  5 minutos) e às 3h da manhã (fechamento do dia). Nunca antes de 30 segundos da
  busca anterior, nem pelo botão "Atualizar agora". Ninguém olhando = nenhuma chamada.

## Acesso e cadastro

**Três níveis**, que são grupos (`auth_group`) criados pela migração, não à mão:

- `Administracao` — faz o trabalho **e** gerencia quem entra: cria conta,
  redefine senha, bloqueia acesso, exclui pessoa e conta.
- `Marketing` — lê e edita o trabalho do dia (agenda, projetos, métricas).
  Não mexe em conta de ninguém.
- `Diretoria` — só lê. Acompanha números e agenda sem risco de apagar algo. (Os quadros
  das Demandas são a exceção: são de cada conta, e a regra deles é outra — ver abaixo.)

**O setor de T.I. é superusuário** (17/12/2026, `dominio/superusuario-setor.js`): a conta com
perfil setorial em T.I. recebe `is_superuser` ao entrar no setor e perde ao sair, e vê as
demandas corporativas de todos os setores, como a Diretoria (`pleno`, em `dominio/corporativo.js`).
`core_superusuario_setor` guarda quem recebeu a marca pelo setor; as contas do
`criar-superusuario` (de socorro) não são marcadas e seguem superusuárias em qualquer setor.
Duas travas: **só um superusuário põe alguém em T.I.** (senão qualquer administrador criaria
superusuários escolhendo o setor) e **conta de exibição em TV nunca é promovida**. A migração
`0090` promoveu quem já estava no setor. Efeito a conhecer: como superusuário tem a Gestão de
TI nos chamados, as filas separadas (suporte, infraestrutura, segurança) deixam de restringir
quem é do setor.

**A fila de chamados é de todo o pessoal de T.I.** (18/12/2026, `papeisTI` em `dominio/chamados.js`):
quem tem perfil setorial em T.I. opera a fila de toda a empresa (Gestão de TI), mesmo sem concessão
por fila e mesmo antes de a conta virar superusuária. Também recebe os alertas de escalonamento
(`dominio/escalonamento-ti.js`) e, no Insights, o painel da Gestão de TI. Fora de T.I. vale a
concessão explícita de sempre (Permissões da fila). Conta de TV não opera a fila.

**Início arrumável** (18/12/2026, `static/js/inicio-ordem.js`, migração `0091`): cada conta arrasta
os cards do Início pelo cabeçalho (mouse) ou pela alça ⠿ (toque; no teclado, foco na alça e setas).
A ordem fica em `core_preferenciavisao.ordem_inicio` (`POST /inicio/ordem/`); card novo entra depois
dos arrumados; "Voltar à ordem automática dos cards" (em Personalizar início) limpa a ordem.

**Chat como no WhatsApp** (18/12/2026, migração `0092`): duplo clique no balão seleciona a palavra
(antes reagia com ❤️ e impedia copiar); ⌄ no balão e o botão direito abrem o mesmo menu (reagir,
Responder, Copiar, Criar demanda, abrir anexo, Apagar); "Responder" cita a mensagem
(`core_mensagem.responde_a`, só da mesma conversa; a original apagada vira "Mensagem apagada") e
tocar na citação leva até a original. "Copiar" funciona também fora de HTTPS. No celular,
segurar a mensagem abre o menu e o texto do balão não entra em seleção (o Copiar copia tudo).

**Homologação no mesmo servidor** (18/12/2026, `ZEN_AMBIENTE=hml`, `scripts/instalar-hml.sh` e
`scripts/atualizar-hml.sh`): num subdomínio com hml (ex.: `https://hml.central.suaempresa.com.br`),
com checkout, banco PostgreSQL (`central_hml`), pasta de arquivos (`/var/lib/central-hml/media`),
serviço (`central-hml`, porta 8001) e sessão próprios. O painel recusa subir em HML com DEBUG=True,
sem hml no endereço, no nome do banco/usuário ou no caminho dos arquivos, ou com `ZEN_PROD_DB_*`
no `.env` (o da produção copiado por engano); a produção, por sua vez, recusa tudo que tem hml.
Toda página mostra a faixa "Homologação" e `[HML]` no título, e fica fora dos buscadores. As
rotinas internas rodam; a coleta das integrações às 3h só com `ZEN_HML_COLETA=1`. A entrada
antiga de demonstração (`servidor-homologacao.js`, Render) continua bloqueada.

Superusuário gerencia a operação e é a conta de socorro; dados pessoais exigem participação
ou compartilhamento, como para qualquer conta. **Só superusuário mexe na conta de
outro superusuário**: sem isso, um administrador comum trocaria a senha da conta de
socorro e viraria dono de tudo (havia essa brecha no painel antigo).

**Redefinir senha pela Administração** (restaurado em 27/11/2026, a pedido do usuário):
em **Pessoas e acessos → ⋯ → Senha**, administradores definem uma senha nova para outras
contas comuns, inclusive de administradores; contas de superusuário só são redefinidas por
outro superusuário. A redefinição encerra todas as sessões e invalida os passes antigos da
conta, com auditoria por evento e IDs, sem registrar senha. A senha nova permite entrar
normalmente, sem troca obrigatória; quem a conhece pode entrar como o titular. A própria
senha continua no fluxo que confirma a senha atual. Contas novas mantêm a senha inicial
provisória e a escolha obrigatória da senha pessoal.

A regra de "pode editar" mora num único lugar (`backend/dominio/permissoes.js`). Botão de
editar e de excluir não é renderizado para quem não pode — **mas nunca esconda um botão
sem também barrar a rota**: o template é conveniência, a rota é a segurança
(`exigirEdicao` / `exigirAdministracao` em `backend/web/seguranca.js`).

**Usuários são criados por quem administra**, na tela Administração; a primeira conta
sai de `node backend/cli.js criar-superusuario` — que **já nasce ligada a uma pessoa da equipe**
existente (`--pessoa "Nome"`, ou a pessoa de mesmo nome do usuário que esteja sem conta), para o
painel não criar a duplicata "Nome (login)" na primeira gravação. Se a duplicata já existe (foi o
caso do "Guilherme (Guilherme)" em produção, 22/10/2026), `node backend/cli.js ligar-conta
<usuario> "<nome da pessoa>"` (`ligarContaAPessoa` em `dominio/pessoas.js`) liga a conta à pessoa
de verdade, passa para ela tudo o que apontava para a duplicata (agenda, projetos, trabalhos,
liderança e vínculos de equipe, sem repetir vínculo) e apaga a duplicata, numa transação, **sem
nunca desligar a conta**; mensagens, conversas, quadros e avisos são da conta e não mudam. A saída
diz linha a linha o que mudou; rodar de novo não faz mal. **Trocar a conta de administração**
(22/10/2026): `node backend/cli.js transferir-conta <de> <para>` (`transferirConta` em
`dominio/pessoas.js`) passa **tudo** de uma conta para outra numa transação — superusuário e
grupos, a pessoa da equipe, quadros, conversas, mensagens, reações, trabalhos, avisos e
notificações — e apaga a primeira; onde as duas apareciam juntas (o mesmo quadro, a mesma
conversa) fica a linha de quem recebe. Pede para digitar o login que sai (ou `--sim`). A conta
que recebe precisa existir antes. `renomear-conta <atual> <novo>` troca só o login. O **responsável** de um item da agenda não é
campo de formulário: é quem salva (`pessoaDoUsuario` em `backend/dominio/pessoas.js`). Conta
sem pessoa na equipe ganha uma na primeira vez que salva. 21 Live e novelinhas saíram da
central em 29/09/2026 (migração `0004`). Cada pessoa troca a própria senha (pede a
atual) e o próprio nome de usuário (pede só a senha) clicando no próprio nome, no topo. Sem
convite por e-mail e sem OAuth. **Pedido de acesso** (21/10/2026; migração
`0008`): quem não tem conta pede pela tela de entrar ("Pedir acesso": nome, e-mail e uma senha
escolhida), o pedido fica em `core_pedidoacesso` com a senha já em hash, e **nada entra até alguém da
Administração aceitar** (a seção "Pedidos de acesso" no topo da Administração, escolhendo o nível)
ou recusar. Aceitar cria a pessoa na equipe e a conta com o **e-mail como login**
(`aceitarPedidoDeAcesso` em `dominio/pessoas.js`). Quem tenta entrar com um pedido pendente, e a
senha do pedido, ouve que ainda não foi liberado; com outra senha, ouve o erro comum. O mesmo
contador de tentativas da entrada limita os pedidos por endereço.

**As Demandas são quadros de cada conta, no jeito do Trello** (05/10/2026, migração `0007`).
Recomeçou do zero, por decisão da equipe: o quadro de etapas do time (Backlog → Publicado),
o histórico, a conversa e as imagens das demandas saíram do banco; os arquivos antigos ficaram
em `media/demandas/` e podem ser apagados à mão. Agora cada conta — **inclusive a Diretoria** —
cria os próprios quadros (`core_quadro`), que nascem com as listas A fazer, Fazendo e Feito
(`core_lista`, renomeia, cria, apaga e muda de lugar). O cartão (`core_cartao`) é de um de dois
tipos: **demanda** (prazo, prioridade, "concluída" — o círculo antes do título), **anotação**
(texto livre, cor de post-it) ou **separador** (um título colorido, como MAIO e JUNHO).
Cada cartão mantém quem criou (`criado_por`) e pode ter um responsável com acesso à demanda.
O dono **compartilha** escolhendo, para cada conta, "pode editar" ou "só vê"
(`core_quadromembro`); só o dono renomeia, compartilha e apaga o quadro, e quem foi chamado
pode sair. A regra mora em `papelNoQuadro` (`permissoes.js`) e **não é a do grupo**: por isso
as rotas de `visoes/demandas.js` só exigem login e conferem o quadro uma a uma — quem não está
no quadro recebe **404** (nem a existência vaza), quem só vê recebe **403** ao tentar mexer.
**Nem o superusuário entra no quadro dos outros**: é o caderno de cada um. Ler, gravar e avisar
ficam em `backend/dominio/quadros.js` (não passam por `servicos.criar`): o aviso vai para
`quadro:<id>`, `cartao:<id>` e `meus-quadros:<conta>` de cada pessoa do quadro, e
`visoes/eventos.js` só deixa acompanhar esses assuntos quem está no quadro (a frase do aviso
leva o título do cartão). A Visão geral mostra só as demandas dos quadros de quem olha.

**Compartilhar com minha equipe** (22/10/2026): a tela de compartilhar oferece as equipes
vinculadas à pessoa da conta, com a quantidade de outras contas ativas. O dono escolhe a equipe
e leitura/edição; o mesmo POST (`destino=equipe`) inclui seus membros atuais em uma transação.
Pessoas inativas, contas bloqueadas, pessoas sem conta e o próprio dono não entram. Quem já
edita mantém esse acesso; escolher edição pode promover leitores. A ação não duplica membros
nem altera quem já entrou por convite individual fora da equipe. Novos membros podem ser
incluídos repetindo a ação; alterações futuras na composição da equipe não concedem nem retiram
acessos automaticamente. Cada acesso continua ajustável/removível na lista de pessoas.
`equipesParaCompartilhar` e `compartilharComEquipe` (`dominio/quadros.js`) conferem os vínculos
atuais no servidor, inclusive dentro da transação. Nem um administrador compartilha com uma
equipe à qual não pertence, nem o superusuário compartilha quadros de outro dono. A lista de
quadros dos destinatários atualiza pelo SSE existente; compartilhar não gera aviso no sino.
Não há migração: são acessos comuns de `core_quadromembro`.

**Demandas completas** (22/10/2026, migração `0018`). As referências são os prints do Trello
fornecidos pelo usuário e o [Kan](https://github.com/kanbn/kan), estudado como referência de
produto e interação; a implementação continua em Express/Nunjucks. O quadro tem descrição,
cor e capa enviada pelo dono; a capa identifica o quadro na lista e vira o fundo do kanban.
Os cartões mostram descrição, etiquetas, responsável, prazo e contadores de checklist e
comentários. Separadores são cartões de verdade, ordenáveis, com tipo próprio: não contam como
demandas. Busca, situação, etiqueta e responsável são filtros no servidor, preservados na URL e
nas atualizações por SSE. O formulário curto em cada lista cria uma demanda pelo mesmo POST
da página completa. Listas e cartões podem ser arquivados e restaurados; arquivados saem das
contagens e aparecem pelo filtro próprio. Nenhuma informação anterior é apagada pela migração.

**Colaboração no cartão** (`dominio/cartoes.js`, `visoes/cartoes.js`): checklists agrupados,
comentários com autor/data e atualização em tempo real, responsável limitado a contas que já acessam o cartão,
histórico de criação, edição, movimentação e conclusão. Ler não autoriza gravar: todas as rotas
conferem o cartão e a permissão; um item de checklist/comentário de outro cartão não é aceito.
Excluir comentário exige ser o autor ou o dono do quadro. Contadores e pessoas do kanban são
carregados em lote. As novas referências de conta também acompanham `transferir-conta`.

**Compartilhamento pelo chat com permissão**: ao enviar uma demanda, pelo detalhe do cartão
ou pelo seletor do chat individual, pode-se escolher leitura ou edição. Mensagens antigas
continuam concedendo só leitura (`core_mensagem.ref_edicao = 0`). Só quem edita o cartão pode
conceder edição; quem recebe edição pode alterar seus dados, checklist, comentários e imagens,
sem ver os outros cartões ou listas do quadro. Não pode mover o cartão para outra lista,
arquivar ou excluir globalmente. Um convite de edição do cartão vale mesmo se a pessoa lê
o quadro. As permissões do quadro são preservadas. Apagar o último vínculo de compartilhamento
retira o acesso concedido pelo chat; manter outra mensagem mantém a permissão que ela concede.

**Organizar quadros e compartilhar a estrutura** (22/10/2026, migração `0021`). Na tela
Demandas, arrastar o cartão de um quadro muda sua posição em **Meus quadros** ou
**Compartilhados comigo**. `core_quadroordem` salva a ordem por conta: leitores também
organizam seus convites, sem mudar a tela do dono ou de colegas. Quadro sem posição salva
(nunca arrastado) fica depois dos arrastados, **na ordem em que foi criado** (`criado_em`,
16/11/2026; antes era por nome, e um quadro novo chamado "Atendimento" nascia no topo): o
quadro novo entra sempre no fim. O menu ⋯ oferece mover
para antes/depois pelo teclado, toque e sem JavaScript. Durante a busca, limpe o filtro
para arrastar. Clique simples continua abrindo o quadro; Esc, perda de foco/captura e
soltar fora cancelam. O POST `ordenar_quadros` valida os IDs, o grupo e a ordem anterior
na transação, serializa por conta e recusa conflitos com 409. SSE avisa somente a própria
conta; novos quadros sem posição ficam depois dos organizados, por nome.

O seletor do chat agora inclui **quadros completos, listas, cartões de todos os tipos**
(inclusive concluídos, anotações e separadores) e trabalhos dos projetos. O dono pode
enviar seu quadro pelo menu ⋯ na grade ou pelo botão **Enviar no chat** dentro dele;
o menu de cada lista oferece **Enviar lista no chat**. As telas de envio permitem escolher
pessoa, leitura/edição e mensagem. Cartões mantêm o envio pelo detalhe. Falha no seletor
preserva o texto digitado e evita envio duplicado enquanto aguarda a resposta.

Em conversa **individual**, enviar um quadro cria/atualiza um convite comum de
`core_quadromembro`; enviar uma lista cria/atualiza `core_listamembro`. Mensagem e convite
são gravados na mesma transação, com destinatário ativo e dono conferidos no servidor.
Somente o dono concede esses dois escopos; editores e leitores continuam sujeitos às
regras dos cartões. Reenviar leitura preserva um convite que já edita. Os convites de
quadro/lista são permanentes até sair ou retirar o acesso: apagar a mensagem não os retira.
O dono gerencia quadros na tela Compartilhar e listas na tela Enviar lista no chat
(alterar leitura/edição ou retirar); quem recebe uma lista pode sair dela. Convites de
quadro, lista e cartão são independentes, e retirar um não apaga os outros.
Em grupos, geral e equipes, os envios continuam sendo links para quem já possui acesso;
a interface explica que o convite automático exige conversa individual.

Listas recebidas aparecem em **Listas compartilhadas comigo** e abrem em
`/demandas/listas/:id/`: somente aquela coluna e seus cartões, sem nomes/conteúdo de outras
listas, descrição/capa privadas do quadro, pessoas do quadro ou o botão de criar colunas.
Leitores só leem; editores criam e alteram cartões nessa lista, sem reorganizar colunas do
quadro inteiro. Formulários, imagens, checklist, atribuição, Visão geral e exclusões usam
o mesmo acesso. `lista:<id>` é um assunto protegido; atualizações chegam sem frases de
outras listas privadas. Exclusões removem convites/posições e referências antigas ficam
indisponíveis no chat. Transferir conta também leva as novas preferências e convites.
O seletor do chat limita a altura à tela; no celular horizontal abre sobre a página,
com botão de fechar visível e retorno do foco ao botão de compartilhar.

**Meu perfil** (`/contas/perfil/`, `visoes/perfil.js`): cada conta, inclusive Diretoria, edita
foto, nome, cargo/área, biografia de até 400 caracteres e e-mail de contato. Login e senha
continuam nos formulários próprios com senha atual. O perfil usa a pessoa da equipe da conta,
com foto também no menu e nos avatares; não cria uma segunda pessoa ao atualizar. Conta sem
pessoa ganha uma no primeiro salvamento. Campos de permissão, liderança, ativação e conta
vinculada não são aceitos pela edição de perfil. Foto usa a validação e o armazenamento
existentes; substituir/remover apaga a anterior, e conflito de versão não deixa upload órfão.

**Excluir pessoa e conta** (05/11/2026): em Pessoas e acessos, **Excluir** (macro `acao`, com a
janela de confirmação; sem JavaScript, a página `/administracao/<pessoa>/excluir/`,
`paginas/excluir_pessoa.html`, que diz quantos quadros, mensagens e equipes vão junto). É o oposto de
Bloquear: `excluirPessoaEConta` (`dominio/pessoas.js`) apaga a conta e a pessoa de vez — os quadros
de que a conta era dona (pelo `excluirQuadro` dos quadros, que avisa quem acompanhava e devolve as
imagens para apagar do disco), as mensagens dela no chat (com os anexos e as reações), as
notificações, as inscrições de push, os convites, os vínculos de equipe, a liderança e a foto. O que
ela criou para os outros (cartões em quadros alheios, trabalhos, avisos, grupos, comentários) fica sem
autor, e a agenda e os projetos dela ficam sem responsável (`O_QUE_SAI_COM_A_CONTA` e
`O_QUE_FICA_SEM_A_CONTA`, apagados à mão em vez de confiar no `ON DELETE` do banco). As mesmas cercas:
ninguém exclui a própria conta, e administrador comum não exclui superusuário (403). Pessoa sem conta
também se exclui. A sessão da conta cai antes; `equipe`, `administracao`, `chat`, `online` e `visao`
são publicados. Quem só saiu da empresa deve ser **bloqueado**, não excluído — a tela diz isso.
`test/excluir-pessoa.test.js` cobre a exclusão e a conta sem equipe.

**Lista compacta da Administração** (12/11/2026): Pessoas e acessos usa foto à esquerda do nome
(iniciais quando não há foto), perfil, setores, e-mail e data real de criação da conta. Setores
adicionais e ações ficam em menus expansíveis; permissões de superusuário e da própria conta
continuam nas rotas. O formulário GET pesquisa nome, login, e-mail, área, perfil e equipe, sem
distinguir acentos ou maiúsculas. Situação filtra todos, ativos, bloqueados, fora da equipe ou
sem acesso. A lista começa com seis pessoas por página, com opções 10/20/50, contagem e navegação;
filtros são aplicados antes da paginação e pessoas em várias equipes não se repetem. Os filtros
afetam somente a tabela, preservados na URL e ao voltar das ações com `next` seguro. Não há
migração: os dados vêm de `pessoasEContas`, e a seleção/paginação fica em `dominio/lista-pessoas.js`.

**Foto de outras pessoas pela Administração** (22/10/2026): em Pessoas e acessos, a ação
**Foto** abre `/administracao/<pessoa>/foto/` (`visoes/foto-pessoa.js`), com imagem atual,
prévia do arquivo escolhido, substituição e remoção. Aceita PNG/JPEG/GIF/WebP até 8 MB,
validado pelo conteúdo; atualiza somente `core_responsavel.foto`, sem reenviar login, nível,
senha ou outros dados de perfil. Pessoas sem conta também podem ter foto.

A rota exige Administração e aplica `podeMexerNaConta`: administrador comum não muda foto
de superusuário. POST exige CSRF e versão do perfil; conflito retorna 409, conserva a foto
atual e apaga eventual arquivo provisório. Troca/remove limpa o arquivo anterior somente
depois da gravação. SSE invalida equipe, chat, online, visão e administração. A foto é a
mesma usada pelo perfil próprio, pelos avatares e pelos organogramas. Não há migração.

**Importação do Trello** (`/demandas/importar/trello/`): um JSON completo de quadro por vez,
até 10 MB. Primeiro valida e mostra contagens; somente a confirmação cria o quadro, numa
transação. O token da prévia é vinculado à conta, expira em 30 minutos e é protegido por CSRF.
Listas, ordem, cartões, descrições, prazos, conclusão, etiquetas, checklists, comentários,
atividades e arquivamento do arquivo entram no Zen Plus; nomes dos membros e campos
personalizados ficam na ficha. Os acessos do Zen Plus são escolhidos depois, pelo dono.
**Fotos e mídias** (migração `0022_midias_trello`): a confirmação encaminha para
`/demandas/<quadro>/trello-midias/` quando há uploads para copiar; o atalho também fica no quadro.
O dono informa sua chave de API e token de leitura do Trello nessa página. Só o superusuário
pode escolher usar `TRELLO_KEY`/`TRELLO_TOKEN` do servidor; nunca se emprestam as credenciais
da integração às demais contas. Credenciais digitadas não entram no banco, sessão ou storage
do navegador; após recarregar, é preciso informá-las novamente. Autorização segue a
[documentação oficial do Trello](https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/)
e o [download autenticado de anexos](https://community.developer.atlassian.com/t/update-authenticated-access-to-s3/43681).

O navegador mantém uma fila de POSTs com CSRF, um arquivo por pedido, progresso e pausa após
o atual. Reabrir a página permite retomar só os pendentes/erros. Cada arquivo vai em fluxo para
`media/trello/AAAA/MM/`, até 250 MB, timeout de 25 s e reserva de 64 MB no disco; tipos usam a
validação compartilhada em `backend/arquivos.js`. HTTP 401/403/429 interrompe a fila com orientação;
outras falhas mantêm o link de origem e permitem continuar. Estado, tamanho e identificação
ficam em `core_cartaolink`; reserva de tentativa impede cópia concorrente do mesmo anexo e
expira em 60 s se o processo cair. Há no máximo duas transferências simultâneas por processo.
Não se baixam URLs arbitrárias do JSON: o endpoint é construído com IDs válidos da API do
Trello, redirects são restritos aos hosts do Trello/S3 e credenciais só seguem no host inicial.

Imagens entram na galeria existente (`core_anexocartao`) e a capa escolhida no Trello vira
`core_cartao.imagem`, sem substituir uma capa já escolhida no Zen Plus. Vídeos têm player,
documentos têm download, e ambos contam nos anexos do kanban. Arquivos importados exigem
acesso ao cartão, inclusive ao abrir diretamente `/media/trello/...`; leitores, listas isoladas
e cartões recebidos usam as permissões existentes. Remover imagem, vídeo ou documento impede
que uma retomada o recrie. Exclusão de cartão/lista/quadro também recolhe esses arquivos para
limpeza. Referências externas (Drive etc.) continuam links; formatos não suportados ficam
com a referência original e uma explicação.

O original completo fica em `core_importacaotrello`, disponível só ao dono em
`/demandas/<quadro>/trello-original/`. Reimportar o mesmo ID na mesma conta não sobrescreve
trabalho nem duplica cartões. Importações antigas recuperam os anexos/capas pelo original e
pela URL do cartão; não se adivinha a correspondência por títulos editáveis.
`node scripts/verificar-trello-midias.mjs` testa fila, pausa, falha, retomada e capas em cinco
tamanhos/temas, usando arquivos fictícios e banco temporário. A migração dos quadros reais
depende do JSON e da autorização da conta Trello que tem acesso aos arquivos.

**Interface e celular**: `static/css/operacional.css` reúne os ajustes de Demandas e perfil,
usando os tokens dos dois temas. Kanban ocupa a folha inteira, com rolagem horizontal do quadro
e vertical de cada lista, inclusive durante o arraste. No celular as colunas têm encaixe lateral,
os formulários ficam em uma coluna e o atalho de criar demanda no topo vira um botão compacto
com nome acessível. `node scripts/verificar-operacional.mjs` sobe um banco temporário, gera
capturas em Chrome headless e verifica overflow, arraste e recebimento por SSE. Não usa o banco
local nem altera contas reais. `CHROME_BIN` permite indicar outro executável de Chrome.

**Animações dos cartões** (22/10/2026): os tempos ficam no `:root` do `painel.css`, em
`--cartao-resposta` (100 ms no hover), `--cartao-deslocamento` (160 ms), `--cartao-entrada`
(120 ms) e `--cartao-pouso` (140 ms). `quadro.js` lê esses valores para o arraste e as atualizações
por SSE. Uma nova movimentação cancela a anterior do mesmo cartão; os destinos são medidos em
lote antes de animar. O hover não interpola sombras, e o fantasma do arraste não recebe transições
CSS. Trocar a frente da Visão geral/Métricas leva até 240 ms, contando os atrasos da sequência.
`prefers-reduced-motion` continua desativando as animações e transições.

**O cadastro do dia a dia acontece no próprio painel.** Formulário em página própria,
não em modal, e cada um aceita `?next=` e volta para a tela de origem depois de salvar
(só endereço deste site: `caminhoSeguro` em `backend/web/rotas.js`).

**Um formulário só para todo mundo.** `frontend/templates/paginas/formulario.html` serve
qualquer cadastro: o motor (`backend/web/formulario.js`) monta os campos a partir do
descritor do modelo (`backend/dominio/modelos.js`) e da definição (`backend/web/definicoes.js`).
Modelo novo = uma entrada em `modelos.js`, uma em `definicoes.js` e uma em
`cadastros.js` — nenhuma rota nem template novo. A lista de campos de cada formulário
é escrita à mão: campo de integração (`trello_card_id`, `mlabs_post_id`, `origem`) é
coisa de sistema e não aparece sozinho para quem cadastra. Um campo com `fixo: true` na
definição (16/11/2026) vai **escondido** e a tela mostra só o texto do valor (`.campo-fixo`):
é o que a rota faz com a **lista** da demanda criada pelo "+ Demanda" de uma coluna, para o
seletor com todas as listas de todos os quadros não aparecer quando a escolha já foi feita. Do
"Nova demanda" geral o seletor continua. O valor escondido é validado como qualquer outro.

**Trava de edição.** O formulário carrega a "versão" (o `atualizado_em`) que a pessoa
viu; gravar é um `UPDATE ... WHERE atualizado_em = <versão>` — uma instrução só. Se
outra pessoa gravou no meio, nada muda e a tela mostra o que foi digitado junto com o
aviso.

**O cartão dos quadros e o item da agenda têm imagens, como no Trello** (`core_anexocartao` e
`core_anexoagenda`; rotas em `backend/web/visoes/imagens.js`, bloco em `_imagens.html`). Várias por cartão; uma é a
capa (`core_cartao.imagem` aponta para ela) e aparece no topo do cartão do quadro. A
primeira que chega vira capa. Clicar no cartão abre `cartao_detalhe`: capa grande,
texto, galeria e ficha. No cartão, quem mexe nas imagens é quem edita o quadro (o `exigir`
da configuração das imagens usa a regra do quadro, não a do grupo). Clicar numa imagem abre a pré-visualização em tela
cheia (`frontend/static/js/previa.js`: setas, ← →, Esc). Anexa-se ali mesmo, escolhendo,
arrastando para a página ou colando um print (Ctrl+V). O formulário só pede imagem ao
criar. Trocar a capa não mexe em `atualizado_em`, porque a capa não está no formulário
e a trava não tem o que proteger. Abrir é leitura — quem só vê também abre. O upload aceita
PNG/JPEG/GIF/WebP, conferido pelos primeiros bytes (SVG fica de fora de propósito), até
8 MB cada e até 10 por envio; um arquivo ruim recusa o envio inteiro. Vai para `media/`,
que **não** vai para o git e precisa de backup próprio: não dá para recriar a partir do
código. Quem serve é o próprio servidor, só para quem está logado — não há link público
para as artes. O endereço tem um UUID, impossível de adivinhar, e desde 11/11/2026 **cada pasta com
dono confere o dono a cada pedido** (`podeVerMidia` em `backend/web/midia.js`): `quadros/`, `fundos/`
e `trello/` pelo quadro ou cartão, `agenda/` pelo alcance da agenda, `chat/` pela conversa,
`projetos/` e `arquivos/` (inclusive `arquivos/docs/`) pela equipe. Quem não vê o registro recebe
404 mesmo com o link. `equipe/`, `mural/` e `influenciadores/` são da empresa inteira. O cartão
carrega a imagem original (não há miniatura gerada).

**A tela Equipe tem foto e líder** (02/10/2026, migração `0005`). Cada pessoa tem uma foto só,
guardada na própria linha (`core_responsavel.foto`, arquivo em `media/equipe/`): entra, troca e
sai pelo formulário de pessoa (`imagemPropria` em `backend/web/cadastros.js`, tratada em
`visoes/crud.js`), com as mesmas regras de upload das artes; trocar ou excluir apaga o arquivo
antigo do disco. A visualização atual é o organograma da própria equipe, com foto ou iniciais,
nome, área, biografia e presença. O cartão isolado de retrato 3:4 da primeira versão foi
retirado na auditoria de 23/10/2026, pois já não era carregado por nenhuma tela.
A marca antiga `core_responsavel.lider` pertence
ao organograma anterior: a liderança atual é atribuída em cada setor, por `core_equipe.lider_id`,
na Administração. Cada pessoa tem também uma **biografia** curta (migração `0006`,
até 400 caracteres), editada no formulário e mostrada no cartão.
**A equipe viaja com o código** (20/10/2026): `node backend/cli.js exportar-equipe` escreve
`backend/banco/equipe/` (`equipe.json` e as fotos, na mesma pasta), que **vai para o git** — a única exceção a
"media/ fica fora do git", porque são cinco retratos pequenos de quem usa o painel. No servidor,
`node backend/cli.js importar-equipe` (`backend/banco/equipe.js`) acha cada pessoa pelo nome,
atualiza área/líder/biografia, só põe foto em quem não tem, liga a conta pelo nome de usuário se
ela existir lá e deixa um líder só. Mudou a equipe em desenvolvimento? Exporte de novo e suba.

**Capas pelo formulário** (22/10/2026, migração `0017`): o influenciador ganhou capa
(`core_influenciador.capa`, `media/influenciadores/`, no topo do cartão da lista) do mesmo jeito do
projeto e do arquivo (`imagemPropria`). E a causa de a capa do projeto e do arquivo "não pegar":
o leitor de multipart (`CAMPOS_DE_ARQUIVO` em `web/uploads.js`) só aceitava os campos `imagem` e
`foto`, e descartava `capa` em silêncio — agora aceita os três. `test/influenciador-capa.test.js`
cobre os três cadastros. (Demandas e agenda já pediam a imagem ao criar.)

**Visualização de influenciadores** (22/10/2026): cartões próprios em `_lista.html`, com
retrato inteiro (`object-fit:contain`) ao lado de nome, perfil, rede e status. Foto abre a
galeria existente em tela cheia, inclusive para Diretoria; sem foto, aparecem iniciais.
Seguidores e entregas por mês têm destaque e separador brasileiro; próxima entrega e contrato
ficam em linhas alinhadas. Observações completas abrem por `<details>`, com HTML escapado.
Só o botão explícito leva à edição, para expandir observações/fotos sem navegar ao formulário.
Os cartões têm rodapés alinhados na mesma linha da grade, respeitam os temas e o celular.
O bloco continua vivo por SSE, e o visual de Corporativo permanece separado. Sem migração.

**Equipes** (22/10/2026, migração `0009`, tomando o Runrun.it de referência — ver
`docs/referencia-runrun.md`): um setor ou grupo de trabalho (`core_equipe`: nome, cor, descrição,
líder) com membros em `core_equipemembro`. Membro é **pessoa** (`core_responsavel`), não conta:
quem não entra no painel também faz parte de um setor. Uma pessoa pode estar em várias equipes;
cada equipe tem um líder, que entra como membro sozinho. Quem é superusuário aparece na raiz do
**organograma** da Administração (`.organograma`, só CSS, sem SVG), com as equipes no nível de
baixo, cada uma na própria cor (`CORES_EQUIPE`, tokens `--eq-*` por tema) — e, **desde
22/10/2026, também pode estar numa equipe** (a conta de administração é a mesma pessoa que trabalha
no Marketing; antes ficava de fora de toda equipe). Ler e gravar ficam em
`backend/dominio/equipes.js` (`salvarEquipe` grava equipe e membros numa transação e ignora
inativos de fora); as rotas em `visoes/administracao.js`; o formulário usa o
campo **`multipla`** (caixas com avatar, widget `caixas` em `_campo.html`), que o motor ganhou
para isto — um campo repetido vira lista também no multipart (`uploads.js`). A equipe é a unidade
do que vem depois (agenda compartilhada, chat, quadros por equipe).

Os rodapés dos cartões do organograma usam uma grade: **Abas da equipe** ocupa a primeira
linha; **Editar** e **Excluir** dividem a segunda, inclusive após a montagem dos ícones React.
Os botões ficam dentro do cartão e têm altura mínima de 44 px no celular. Equipe sem membros
nem líder informa “Nenhuma pessoa atribuída ainda.”; “Só o líder por enquanto.” vale apenas
quando existe líder atribuído.

**Equipe sem líder de propósito** (06/11/2026, migração `0032_equipe_sem_lider`): a caixa **esta equipe
não tem líder** no formulário da equipe (`core_equipe.sem_lider`), pedida para "Fundadores". Marcada, o
líder escolhido é descartado (`salvarEquipe`) e o organograma (as duas telas) e a tela Minha equipe deixam
de mostrar a vaga "Sem líder / Definir líder do setor"; os membros continuam. Desmarcar devolve a vaga.

**Definir líderes dos setores** (22/10/2026): na Administração, clicar no bloco do líder
(ou “Sem líder”) abre a edição da equipe diretamente no campo **líder do setor**. Escolher
a pessoa e salvar a inclui automaticamente como membro; administradores e superusuários
também podem liderar, sem alteração do nível de acesso da conta. Corrigido o preenchimento
da edição: `Formulario` lê a coluna `lider_id`, mas a rota passava `lider`; por isso o
seletor voltava vazio e salvar outra informação removia a liderança. Agora recupera e conserva
a escolha. O checkbox global antigo foi retirado dos formulários de pessoa, com orientação
para gerenciar a liderança nos setores. Valores históricos continuam preservados, sem migração.

**Cada equipe só vê o que é dela: Projetos, Arquivos e Métricas** (04/11/2026, migração
`0029_alcance_por_equipe`; endurecida em 05/11/2026, migração `0030_arquivos_anexados`). A regra
mora em `dominio/alcance-equipe.js` (`alcanceDaEquipe`, `filtroDeEquipe`, `veProjeto`, `veArquivo`)
e vale para ler e para gravar. **Projeto e arquivo são sempre de uma equipe.** O **projeto** tem uma
equipe dona (`core_projeto.equipe_id`): só os membros dela o veem na lista, na esteira, na pauta,
nas etapas, nos formulários, na Visão geral e no seletor do chat (os **trabalhos seguem o projeto**:
`trabalhos` e `detalheDoTrabalho` em `dominio/esteira.js` filtram pelo projeto; trabalho sem projeto
fica só com quem administra). **Sem equipe (nulo), só quem administra vê** — é o que ficou do passado
e ainda não foi atribuído; o cartão diz "Sem equipe · só a Administração vê" até alguém editar e
escolher a dona. O **arquivo** com projeto é da equipe do projeto (se o projeto ainda não tem equipe,
vale a do próprio arquivo); sem projeto, tem a própria equipe (`core_arquivo.equipe_id`);
`EQUIPE_DO_ARQUIVO` (`COALESCE(p.equipe_id, a.equipe_id)`) é a expressão SQL dessa regra. Quem
administra (e o superusuário) vê tudo. Quem não vê recebe **404** (`podeMexer` das fichas de projeto e
arquivo em `visoes/paginas.js`; as rotas do projeto e dos trabalhos em `visoes/esteira.js`). No
formulário, o campo **equipe** só oferece as equipes da pessoa (`equipesParaEscolher`; quem administra
escolhe qualquer uma) e **todo mundo precisa escolher uma** (`exigirEquipe` em `definicoes.js`; o
arquivo pode, em vez disso, ficar num projeto); quem não está em equipe nenhuma ouve que precisa ser
incluído numa pela Administração. O campo **projeto** do arquivo (e do trabalho) só lista os projetos
que a conta vê (`projetosParaEscolher`). Excluir uma equipe deixa os projetos e arquivos dela sem
equipe (só a Administração vê, até reatribuir). A migração `0030` fez a atribuição pedida em
05/11/2026 (`atribuirAoMarketing` em `esquema.js`): **todos os arquivos sem equipe e o projeto
"Zen Cast" foram para a equipe Marketing**; os outros projetos ficaram sem equipe, para cada setor
assumir o seu. Nos testes, `app.equipeDeTeste(nome, [contas])` (`test/apoio-web.js`) cria a equipe
que quase toda suíte precisa.

**O arquivo de verdade na aba Arquivos** (05/11/2026, mesma migração `0030`): além do link, o
cadastro anexa o próprio arquivo — PDF, Word, Excel, PowerPoint, CSV, TXT, ZIP, áudio, PSD e o mais que
o chat aceita (`tipoDoAnexo` em `backend/arquivos.js`, pelos primeiros bytes e pela extensão), até
**25 MB** (`TAMANHO_MAXIMO_DO_DOCUMENTO` em `web/uploads.js`). É o campo `arquivo` do formulário
(`documento: true` no modelo → widget `documento` em `_campo.html`, com "Arquivo atual", o link de
baixar e "Remover o arquivo atual"); o leitor de multipart aceita esse campo além das imagens
(`CAMPO_DE_DOCUMENTO`; a imagem continua com o teto de 8 MB, conferido à parte) e o `crud.js` o trata
pela ficha `documentoProprio: { campo, pasta }` (`planoDoDocumento`: grava em
`media/arquivos/docs/AAAA/MM/<uuid>.<ext>`, guarda o nome original em `arquivo_nome` e o tamanho em
`arquivo_tamanho`; trocar apaga o anterior, remover esvazia, excluir o registro apaga o arquivo). O nome
do arquivo chega em UTF-8 (`defParamCharset: "utf8"` no busboy — sem isso "relatório.pdf" virava
"relatÃ³rio.pdf"). Baixa-se por **`/arquivos/<id>/baixar/`** (`baixar_arquivo` em `visoes/paginas.js`,
`res.download` com o nome original, `private, no-store`), que confere `veArquivo`: quem não vê o
arquivo recebe 404. O cartão mostra **Baixar · tamanho** (filtro `tamanho` em `templates.js`) e, se
houver, "Abrir link". `test/alcance-equipe.test.js` cobre anexar, baixar, recusar tipo, trocar,
remover e excluir.

As **Métricas** têm fontes por equipe: em Administração → Abas por equipe, a seção "Métricas: o que
esta equipe vê" lista as fontes (`FONTES_DAS_METRICAS` em `configuracao.js`: os três produtos do RD
Station e cada canal de `core_metrica`), gravadas em `core_equipefonte` pelo mesmo POST (campo
`fontes`, com `fontes_enviadas=1`; "Restaurar padrão" apaga). `fontesDaConta` devolve o que a conta
vê: sem personalização ou administrando, todas; **sem equipe, nenhuma**; várias equipes, a união. A tela de
Métricas (`visoes/paginas.js`) e a Visão geral (`montarNumeros` ganhou `fontes`) só montam o que a
conta vê: o seletor, os cartões, a soma dos canais (`metricasPorMes` aceita a lista de canais), o
funil do CRM, o Conversas, o Marketing e o YouTube somem inteiros quando a fonte está desmarcada, e
o servidor nem pede esses números às APIs para essa conta. `test/alcance-equipe.test.js` cobre tudo.

**A hierarquia do organograma** (mesma migração: `core_equipe.pai_id` e `posicao`). Uma equipe pode
ficar **dentro** de outra: `arvoreDeEquipes` (`dominio/equipes.js`) monta a árvore (ordem por
`posicao` e nome; um ciclo que apareça no banco sobe as duas para a raiz) e o macro `galho` em
`_organograma.html` desenha as filhas abaixo da equipe de cima, com o mesmo tronco, nas duas telas.
O desenho é por **níveis** (`niveisDaArvore` em `dominio/equipes.js`): cada profundidade é uma
fileira centrada e compacta (`.org-nivel`), e as ligações são **cotovelos desenhados num SVG** por
cima da árvore (`[data-org-fios]`, função `desenharFios` em `organograma.js`: de cada equipe,
`data-org-pai`, até o centro da de cima; "raiz" = o bloco de quem administra), redesenhados ao
redimensionar e quando o tempo real troca o bloco. Foi a troca feita depois de dois desenhos em
galhos (cada equipe centrada sobre a largura do próprio ramo), que empurravam as irmãs para a direita
e deixavam vazios. Raiz, tronco e níveis ficam no bloco `.org-arvore` (largura do maior nível, centrado
quando cabe; mais largo que a folha, encosta à esquerda e rola de lado — centrar um flex mais largo que
o pai cortaria o começo). No celular os fios somem, os cartões empilham e cada um diz "dentro de X"
(`.org-pai-de`).
Quem administra **arrasta a equipe pelo título** (`data-org-mover-equipe`, `organograma.js`) para
dentro de outra, ou para a raiz; ao soltar numa equipe o menu pergunta **Dentro / Antes / Depois**
dela. A rota é `POST /equipe/mover-equipe/` (`mover_equipe`, Administração + CSRF; `equipe`, `alvo`
vazio = raiz, `modo=dentro|antes|depois`) e `moverEquipe` grava numa transação, renumerando as irmãs
e recusando com 409 pôr uma equipe abaixo de si mesma. O formulário da equipe também tem o campo
**equipe de cima** (sem a própria nem as de baixo). Excluir uma equipe sobe as filhas um nível.

**Paleta de cores personalizada** (mesma migração: `core_cor`, `dominio/paleta.js`). Além das cores
fixas (`CORES_EQUIPE`), a pessoa cria cores em hexadecimal (nome + `#RRGGBB`) na seção **Paleta de
cores** da Administração (cadastro genérico `cor`, `/cadastro/cor/...`). Cada cor criada vale em
**todo campo de cor** do painel (equipe, projeto, quadro, lista e anotação: os campos `escolha` com
`paleta: true` ganham as cores criadas em `Formulario.carregar`) com o valor `p<id>`, e o
`base.html` emite num `<style>` as classes `.cor-p<id>` com os mesmos tokens das cores fixas
(`--eq`, `--eq-soft` e `--postit`, via `color-mix` com a superfície do tema), então templates e CSS
não mudam. Excluir uma cor devolve o que a usava à cor padrão do campo (`limparUsosDaCor`).
**O campo de cor é um painel de bolinhas** (05/11/2026): os campos com `paleta: true` usam o widget
`paleta` (`_campo.html`) — uma bolinha por cor fixa e por cor da paleta (rádios escondidos, a
escolhida com anel) e a bolinha **Outra cor**, que abre embaixo **o seletor de cor do Zen Plus**
(`static/js/seletor-cor.js`, no jeito do "Editar cores" do Windows, pedido em 05/11/2026: o mapa de
matiz × saturação, a régua de brilho, a prévia, o hexadecimal e os três campos RGB, as 48 **cores
básicas** e as **cores personalizadas**, que são as da paleta — o formulário as passa em
`data-cores-personalizadas`). A cor escolhida pinta a bolinha e vai no `<input type="color">`
escondido, que continua sendo o campo enviado (`<campo>_personalizada`): sem JavaScript, o seletor
nativo vale. O mesmo painel é o campo `hex` do cadastro de cor da Administração (`seletorDeCor: true`
no modelo → widget `seletorcor` em `_campo.html`): o painel fica sempre aberto e o campo de texto vira
só a mostra do hexadecimal (não se digita a cor; sem JavaScript, digita-se). `node scripts/verificar-seletor-cor.mjs` confere o painel, a bolinha, a cor salva na paleta, o Excluir e a conta sem equipe no Chrome headless. Ao salvar, `Formulario.validar`
troca `personalizada` + `<campo>_personalizada` pela cor da paleta com aquele hexadecimal, criando-a se
não existe (`garantirCor` em `dominio/paleta.js`, nome = o próprio hex, renomeável na Administração):
assim a cor escolhida na bolinha vale em todo lugar como qualquer cor da paleta, sem duplicar.

**Equipe tem duas visões, e o organograma se arrasta** (04/11/2026). Em `/equipe/`, os botões
**Minha equipe** (o padrão, descrito abaixo) e **Toda a empresa** (`?ver=empresa`): o organograma
inteiro — a raiz, cada equipe com líder e membros, e "Sem equipe" —, **visível a qualquer conta
logada**, inclusive Diretoria, sem botão de editar, excluir ou abas. É o mesmo desenho da
Administração: o macro `organograma(raiz, equipes, sem_equipe, { administrar, arrastar })` em
`parciais/_organograma.html` serve as duas telas (a Administração com `administrar: true`, que põe
os botões e o link do líder). **Quem administra arrasta as pessoas** (`static/js/organograma.js`,
carregado nas abas Equipe e Administração): pega-se um membro ou o bloco do líder e solta-se em
outra equipe ou em "Sem equipe"; vindo de uma equipe para outra, um menu pergunta **Mover** ou
**Manter nas duas** (a pessoa fica nas duas: é "clonar"); de "Sem equipe" para uma equipe, ou de
uma equipe para "Sem equipe", grava direto. Esc, soltar fora ou na própria equipe cancelam; no
celular, segure um instante antes de arrastar. A rota é `POST /equipe/mover/`
(`mover_pessoa_equipe`, em `visoes/administracao.js`, `exigirAdministracao` + CSRF: o atributo
`data-org-arrastar` só vai para quem administra, mas a rota confere de novo), com `pessoa`, `de`,
`para` (ids, vazio = sem equipe) e `modo=mover|clonar`; `moverPessoa` em `dominio/equipes.js` grava
numa transação e responde 409 se a tela estava desatualizada (a pessoa já não está na origem), 404
para pessoa/equipe inexistente e 400 sem origem nem destino. **O líder que sai da equipe deixa de
liderá-la** (`lider_id` vira nulo); clonado, continua líder. Pessoa inativa não entra. Criar,
renomear e definir líder continuam na Administração. Depois de gravar, as contas das equipes
envolvidas recebem `permissoes` (as abas por equipe mudam com o vínculo) e os assuntos `equipe` e
`administracao` são publicados: a tela Equipe é bloco vivo e recarrega sozinha; a Administração
recarrega a página. `test/organograma.test.js` cobre as visões, as permissões e a rota;
`node scripts/verificar-organograma.mjs` faz o arraste real no Chrome (menu, clonar, Esc, líder
para "Sem equipe", Administração) com 12 capturas.

**Equipe mostra o organograma da própria equipe** (22/10/2026): `/equipe/` consulta os vínculos
da conta e exibe nome/cor/descrição da equipe, líder atribuído àquela equipe e seus membros,
com foto, área, biografia e presença. Quem participa de várias equipes troca pelo seletor
`?equipe=<id>`; IDs alheios ou inválidos retornam 404. Sem vínculo, aparece a orientação para
pedir atribuição à Administração. A marca antiga `core_responsavel.lider` não escolhe o líder
do organograma: vale `core_equipe.lider_id`. O organograma completo da empresa continua na
Administração. `organogramaDaConta` em `dominio/equipes.js` faz a consulta sem expor equipes
alheias; o bloco segue SSE `equipe online` e os dois temas/mobile.

**Abas por equipe** (migração `0023_abas_por_equipe`): o superusuário abre Administração →
Abas por equipe → Configurar abas, ou o atalho no cartão da equipe. Cada equipe tem uma tela
em `/administracao/equipes/<id>/abas/`, com as 13 abas agrupadas como na navegação. Marcar
libera; desmarcar bloqueia a seção. Regras ficam em `core_equipeaba` e são relidas a cada
pedido pelos vínculos atuais da conta. Pessoas em várias equipes acessam a união das
liberações: basta uma equipe permitir. Equipes ainda não personalizadas seguem o padrão existente,
preservando acessos na migração. **Conta sem equipe não tem acesso a nada** (05/11/2026): nem o
Mural, nem Métricas (`fontesDaConta` devolve vazio), nem a Visão geral — `abasDaConta` devolve tudo
fechado com `semEquipe: true`, que `veAba` respeita antes de qualquer regra, então a raiz cai no
**Meu perfil**, que explica que falta a Administração incluir a pessoa num setor; perfil, senha e sair
continuam. Quem administra e o superusuário não dependem de equipe. Entrou numa equipe, as abas abrem
na hora (`permissoes` recarrega as telas abertas). Salvar personaliza todas as abas;
Restaurar padrão remove a personalização sem apagar equipe, pessoas ou dados.

Liberação não altera nível nem convida a quadros privados. Administração exige também nível
de administrador; somente superusuário muda a política das abas e ele nunca perde acesso.
Perfil próprio, senha e saída permanecem disponíveis, mesmo com todas as abas bloqueadas.
Se Visão geral estiver bloqueada, `/` redireciona à primeira aba permitida ou ao perfil.
CSRF e versão da configuração protegem o POST; edição simultânea retorna 409 e mostra o
estado atual, sem sobrescrever uma decisão anterior.

O bloqueio acontece antes dos uploads/ações em `web/acesso-abas.js`/`app.js`, cobrindo páginas,
formulários genéricos, aliases das esteiras e mídias por módulo. Visão geral, sino, seletor e
referências automáticas no chat omitem informações dos módulos proibidos. Assuntos/presenças
SSE também são filtrados; mudar permissões, padrão global ou composição das equipes sinaliza
`permissoes` e encerra conexões antigas, para recarregar menu/acesso sem deslogar. Dados e
convites permanecem guardados e voltam a funcionar se a aba for liberada.
`node scripts/verificar-abas-equipes.mjs` valida formulário real, duas sessões, revogação por
SSE, organogramas separados, restauração e mobile nos dois temas, com dados fictícios.

**Abas em desenvolvimento** (22/10/2026): Conexões e Corporativo nascem **escondidas** de todo
mundo, menos do superusuário, que as vê com a marca `dev` no menu. A seção
"Abas em desenvolvimento" da Administração altera o **padrão inicial**, só pelo superusuário; a escolha
fica em `core_configuracao` (`dominio/configuracao.js`, `ABAS_OCULTAVEIS`). A regra é da rota
(`exigirAba` em `seguranca.js`): quem não vê recebe **404**, como se a tela não existisse — o
menu só acompanha (`ve_aba` e `abas_liberadas` em `res.locals`). O cadastro da aba escondida
(`/cadastro/perfil/...`) some junto. Desde a 0023, regras explícitas por equipe prevalecem sobre
esse padrão; uma equipe pode receber Corporativo sem liberar para as outras. Aba nova em
desenvolvimento = uma linha em `ABAS_OCULTAVEIS` e no catálogo `ABAS_DO_PAINEL`.

**Projetos e Arquivos são abas separadas** (22/10/2026, migração `0010`). O cartão do projeto
tem a própria cara: capa em paisagem (`core_projeto.capa`, `media/projetos/`, via `imagemPropria`),
cor (`CORES_EQUIPE`), borda (`BORDAS_PROJETO`) e fonte do título (`FONTES_TITULO`) — classes
`cor-*`, `borda-*`, `fonte-*` em `_projetos.html`, valores fechados, nunca texto livre. Sem capa,
entra um bloco na cor com a inicial. A aba **Arquivos** (`/arquivos/`, `consultas.arquivos`) lista
no jeito do Drive: filtro por tipo (`?tipo=`), grupos por projeto (sem projeto por último) e cartão
com capa (`core_arquivo.capa`, `media/arquivos/`) ou o ícone do tipo. Salvar um arquivo volta para
Arquivos (`cadastros.js`: `volta: "arquivos"`); o assunto de tempo real é `arquivos`.

**A Agenda é um calendário, e cada item diz quem o vê** (22/10/2026, migração `0011`).
Três visões pela URL (`?ver=mes`, o padrão; `semana`; `lista`), com a barra Hoje / ‹ › / período /
seletor em `paginas/agenda.html` — tudo link, então funciona sem JavaScript e o tempo real pede o
mesmo endereço de volta. O mês (`_agenda_mes.html`, `consultas.mesDaAgenda`) é a grade de semanas
inteiras com cartões compactos (`.cartao-mini`, barrinha na cor do tipo) e o mesmo arrastar da
semana (`quadro.js`: `data-quadro="data"`, `data-soltar-em` em cada dia); a semana é a de sempre
(`?semana=` sozinho continua abrindo-a); a lista são os próximos 90 dias por dia. **Quem vê**
(`core_itemagenda.visibilidade`: `todos`, legado; `equipe` + `equipe_id`; `pessoal`; `conjunta`): todo mundo
vê os de todos; os pessoais só o responsável (quem criou); os de equipe só os membros da equipe —
e quem administra (ou é superusuário) vê os de **toda** equipe, mas **não** os pessoais dos outros.
A regra é uma só, `alcanceDaAgenda` + `filtroDaAgenda` em `dominio/agenda.js`, e vale para **todas** as
rotas da agenda (ver, editar, excluir, mover, imagens): quem não vê recebe **404**, pelo gancho
`podeMexer` da ficha (`visoes/crud.js`) e das imagens. No formulário, o campo `equipe` só oferece
as equipes da pessoa (quem administra escolhe qualquer uma) — é o `opcoesPara` que o motor ganhou
para listas que dependem de quem preenche; "Só uma equipe" exige a equipe, e as outras escolhas a
apagam (`validar` da definição). A Visão geral mostra só o que a conta vê (agenda de hoje, os
próximos sete dias, "suas equipes" no título) — o primeiro passo da Visão geral por pessoa.

**Três modos da agenda** (22/10/2026, migração `0024_agenda_conjunta`):
- **Pessoal** (`?modo=pessoal`): apenas os compromissos pessoais da própria conta.
- **Da equipe** (`?modo=equipe&equipes=<id>`): uma equipe atribuída, incluindo compromissos
  conjuntos compartilhados com ela. Quem administra pode selecionar qualquer equipe.
- **Conjunta** (`?modo=conjunta&equipes=<ids separados por vírgula>`): reúne os itens pessoais
  da conta e os calendários escolhidos aos quais ela tem acesso. Sem seleção, reúne tudo que
  pode ver, preservando os endereços antigos. Escolher uma equipe não abre seus itens internos.
  Os compromissos legados de todos continuam visíveis nos modos compartilhados.

Ao criar/editar, **Conjunta · equipes escolhidas** compartilha **um único compromisso** com uma
ou mais equipes, mesmo que o criador não pertença a todas. A relação `core_agendaequipe`
(`item_id`, `equipe_id`, chave composta) é gravada em transação com o evento, sem duplicá-lo.
Membros das equipes escolhidas e o criador acessam; Administração alcança os compartilhados,
mas não os pessoais alheios. O papel Diretoria continua só leitura. Editar mantém o responsável
original, para o criador não perder acesso. Excluir uma equipe remove o vínculo sem publicizar
o evento; o responsável pode corrigir o compartilhamento.

Mês, Semana e Lista continuam como apresentações separadas. Filtros, período e retorno são
preservados nos links, no formulário e no SSE. Equipes aparecem em etiquetas nos detalhes,
semana e lista, e no indicador compacto do mês. O formulário apresenta as equipes conforme o
alcance escolhido; sem JavaScript, os campos continuam utilizáveis. Novo formulário sem modo
sugerido começa pessoal; `todos` só aparece ao editar registros legados, preservando seu alcance.

Mídias em `/media/agenda/` conferem o alcance do item e usam `private, no-store`; retirar uma
equipe revoga também seus links de imagem. Assinaturas individuais de SSE/presença conferem
acesso ao item. O assunto global da agenda só invalida a leitura, sem divulgar títulos. Ao
retirar compartilhamento, as sessões afetadas recarregam e encerram assinaturas antigas.

**A esteira agora pertence ao projeto** (22/10/2026, migração `0020_esteiras_por_projeto`).
`/projetos/:id/` abre o kanban do projeto; `/projetos/:id/pauta/` mostra a lista e
`/projetos/:id/fluxo/` personaliza as etapas. As três entradas independentes saíram do menu;
`/esteira/`, `/pauta/` e `/fluxo/` redirecionam para Projetos (ou para o projeto informado).
Não há mais chaves de liberação dessas abas na Administração. Projetos e seus trabalhos são
públicos para contas autenticadas; as permissões de edição por grupo/equipe continuam iguais.

Cada `core_etapa` pertence a um `projeto_id`, com nome único **no projeto**. Criar projeto pelo
repositório cria seis etapas em transação. Nome, cor, descrição, equipe que recebe, ordem e etapa
final são independentes; administrar etapas exige Administração. Arraste e formulário recusam
etapas de outro projeto; o projeto do trabalho é fixado pelo contexto no servidor. Excluir etapa
realoca seus trabalhos somente dentro da própria esteira e preserva a última etapa de cada projeto.
Os contadores e o progresso são calculados por projeto; havendo trabalhos, o progresso do card
é a proporção de entregues. Sem trabalhos, continua valendo o progresso manual anterior.

A migração copia as etapas antigas para cada projeto existente e remapeia os trabalhos sem
alterar seus ids, títulos, descrições, responsáveis ou aprovações. Os sem projeto ficam em
**Operação geral**, criada somente quando necessária. As linhas antigas sem `projeto_id` são
modelos legados internos e não aparecem como esteira de trabalho no sistema. No SQLite, etapas
e trabalhos são reconstruídos na mesma transação para retirar a unicidade global do nome;
PostgreSQL altera a restrição. Há índices por projeto. Links antigos para trabalhos continuam
válidos. A exclusão de projeto confirma explicitamente a remoção de seus trabalhos e etapas;
arquivos vinculados são mantidos sem projeto. Nenhum outro projeto é afetado.

**Modelo original da produção (mantido abaixo como histórico)**
(22/10/2026, migração `0012`, com o Runrun.it de referência — `docs/referencia-runrun.md`). As
**etapas** (`core_etapa`: nome, cor, descrição, `entregue` = fim da esteira, `equipe_id` = quem
recebe o trabalho naquele passo; nascem seis, `ETAPAS_INICIAIS` em `migracoes.js`) e os
**trabalhos** (`core_trabalho`: tipo `TIPOS_TRABALHO`, prazo, prioridade, urgente, aprovação
`APROVACOES`, equipe, responsável, projeto, quem criou) moram em `backend/dominio/esteira.js`; as
rotas em `visoes/esteira.js`. A **Esteira** (`/esteira/`) é o kanban: uma coluna por etapa (as
entregues mais escuras, cartões apagados), cartão com barrinhas de cor (tipo, equipe, prioridade
alta), faixa de aprovação, selos em caixa alta, `#id`, avatar, prazo (vermelho vencido, laranja em
até 2 dias), bandeira de urgente e a linha de progresso embaixo; arrasta-se com o `quadro.js`
(`data-quadro="etapa"` com ordem, rota `mover_trabalho` com `de=`/`antes=`, 409 se alguém moveu
antes). A **Pauta** (`/pauta/`) é a lista, prazo mais perto primeiro e entregues no fim. O **Zen
Fluxo** (`/fluxo/`) são as etapas em sequência com a equipe que recebe e os contadores; só quem
administra cria, renomeia, move (setas) e apaga etapas — apagar leva os trabalhos para a vizinha, e
a última não se apaga. Filtros na URL (`?so=minhas|abertos`, `?equipe=`, `?responsavel=`,
`?etapa=`). **Permissão por equipe** (`podeMexerNoTrabalho`): quem administra mexe em tudo; quem
edita mexe nos trabalhos sem equipe e nos das equipes da pessoa dele (o formulário só oferece essas
equipes); a Diretoria só vê. Rota de quem não pode: 403 (mover, aprovar) ou 404 (editar/excluir,
pelo `podeMexer` da ficha). A aprovação (aprovar / reprovar / pendente / tirar) é na tela do
trabalho (`/esteira/:id/`), que mostra também a trilha das etapas. Assuntos de tempo real:
`esteira`, `pauta`, `fluxo`, `visao` e `trabalho:<id>`.

**Mural** (22/10/2026, migração `0013`): avisos (`core_aviso`: título, texto, `equipe_id` nulo =
toda a empresa, `fixado`, quem criou) em `dominio/mural.js` e `visoes/mural.js`. Todo mundo vê os de
toda a empresa; os de uma equipe só os membros dela (quem administra vê os de toda equipe). Mexer
num aviso é do autor ou de quem administra (404 para os outros); **fixar** no topo é só de quem
administra (o campo nem aparece para os demais, `somenteQuem`). Filtro `?equipe=<id>|empresa`.
Assuntos: `mural`, `visao`.

**O Mural é o portal da empresa inteira** (03/11/2026, migração `0027_mural_carrossel`; referência:
a capa do g1 e o desenho do usuário — o carrossel em cima, um retângulo grande à esquerda e três à
direita). Quatro decisões. (1) **Toda conta logada vê o Mural**, seja qual for o nível ou
a configuração das abas por equipe — ele saiu de `ABAS_OCULTAVEIS` e entrou em `ABAS_DE_TODOS`
(`configuracao.js`): `veAba` sempre responde sim, `abasDaConta` o força liberado, a tela Abas por
equipe o mostra marcado e travado, e a chave antiga `aba_mural_visivel` é ignorada; quando tudo o
mais está bloqueado, a raiz cai no Mural. (2) **Todo aviso é para a empresa inteira**: o formulário
não oferece equipe (a coluna `equipe_id` ficou no banco por histórico e a leitura a ignora — avisos
antigos de equipe passaram a ser de todos), e não há filtro na tela. (3) **Publica quem faz parte do
Corporativo** — quem vê essa aba (`perfis`), pela configuração das equipes — e quem administra
(`podePublicarNoMural`, usada pelo `exigirPublicacao` das rotas de criar, editar e excluir); o nível
de edição não entra: a Diretoria que está no Corporativo publica, o Marketing que não está, não
(403). (4) O aviso ganhou **capa** (`core_aviso.capa`, `media/mural/`, via `imagemPropria`; excluir
apaga o arquivo).

**A equipe que edita o Mural** (10/11/2026, migração `0033_equipe_edita_mural`, pedida para "toda a equipe
do Marketing"): a caixa **esta equipe edita o Mural** no formulário da equipe (`core_equipe.edita_mural`;
a migração já marca a equipe chamada Marketing, sem diferenciar maiúsculas — no banco local não há
Marketing, no Render há). Quem está numa equipe marcada **cuida do Mural** (`cuidaDoMural` em
`dominio/mural.js`), como quem administra: publica mesmo sem ver o Corporativo, edita e exclui
**qualquer** aviso e fixa (o botão Fixar da folha, a rota `fixar_aviso` e o campo "fixado" do formulário).
A marca vem em `usuario.edita_mural`, posta a cada pedido pelo `app.js` (`contaEditaOMural`), então
marcar, desmarcar ou mudar alguém de equipe vale na hora. Quem não cuida continua com os próprios
avisos (404 nos outros, 403 em fixar). `test/mural.test.js` cobre a caixa, as permissões e a migração.

**O enquadramento se divide sozinho** (`dadosDoPalco` em `dominio/mural.js`), sem ninguém escolher
"tipo": a fila é fixados primeiro e depois do mais novo ao mais velho; o primeiro é o **destaque**
(`.portal-principal`, grande à esquerda: a capa em cima se houver, o selo FIXADO que pulsa ou
"Destaque", o título grande na cor de destaque e as **chamadas** — cada linha do texto vira uma, com
bolinha, como no g1); os três seguintes são os **importantes** (`.portal-importante`, empilhados à
direita: foto ou a inicial num bloco claro, título e até duas chamadas); e **todos** os avisos (até 30) passam na
**esteira** (`.esteira`, em cima de tudo, na largura toda: cartões com miniatura, título e autor, da direita para
a esquerda sem parar — a lista repetida até encher e duplicada, o trilho andando metade do próprio
comprimento em loop, duração medida pela largura; para com o mouse em cima ou foco dentro; com
`prefers-reduced-motion` fica parada e rola à mão). Fundo claro e títulos em `--accent`, no visual
do portal; nenhuma cor fixa. As ações (fixar, editar, excluir) ficam na **folha do aviso**
(`/mural/<id>/`, `aviso_detalhe.html`), e fixar volta para ela.

**O palco é uma ilha React** (`frontend/fonte/mural.jsx` → `static/js/mural-react.js`, no
`PACOTES` do `construir.mjs` e no `knip.config.js`; `npm run build` depois de mexer;
`test/react.test.js` acusa pacote velho), a terceira do painel, pedida para as animações. O
servidor continua mandando o palco pronto em `_mural.html` (sem JavaScript tudo aparece e cada
cartão é um link); o React assume o `data-mural-react` com os dados em `data-mural-dados` (JSON
escapado no atributo — só o que a tela mostra, sem o texto inteiro) e põe o movimento: entrada em
cascata, foto que cresce no hover, a esteira andando e parando, o pulso do fixado. O tempo real
troca o bloco inteiro: o palco é desmontado em `vivo:antes` e montado de novo em `vivo:depois`.
`node scripts/verificar-mural.mjs` sobe banco temporário e Chrome headless: gera as capas como PNG
de verdade, confere o enquadramento montado pelo React, a esteira andando e parando com o mouse, a
folha, o formulário sem equipe, o SSE remontando o palco, o movimento reduzido e 17 capturas nos
dois temas e no celular.

**Ajustar o enquadramento das imagens personalizadas** (03/11/2026, migração
`0028_ajuste_de_imagem`). Onde uma arte enviada aparece recortada (a capa do aviso no destaque,
nos importantes e na esteira; a capa do projeto, do arquivo e do influenciador; a foto da pessoa nos
avatares), a pessoa escolhe o **foco** (o ponto da imagem que fica no centro do recorte, em % da
largura e da altura) e a **aproximação** (zoom de 100 a 250 %). Fica em `core_ajusteimagem`, **por
caminho do arquivo** em `media/` (`dominio/ajuste-imagem.js`): assim vale para toda imagem
personalizada sem mexer em cada tabela — o arquivo tem nome UUID e nunca é reaproveitado, então a
linha de um arquivo apagado só fica órfã. O centro sem zoom apaga a linha. A tela é
`/imagens/ajustar/?arquivo=<caminho>&next=<volta>` (`visoes/ajuste-imagem.js`,
`paginas/ajustar_imagem.html`, `static/js/ajuste-imagem.js`): a imagem no recorte em paisagem com a
mira no foco — arrasta-se a imagem (o foco anda com o ponteiro), clica-se para pôr o foco ali ou usam-se
as setas do teclado —, a régua de aproximação e três prévias (capa, miniatura, avatar); sem JavaScript
os campos numéricos continuam valendo. Chega-se por **ajustar o enquadramento**, ao lado de "Imagem
atual" em todo formulário com imagem própria (`_campo.html`), e por **Ajustar a capa** na folha do
aviso. Quem ajusta: quem edita o trabalho; nas capas do Mural (`mural/...`), também quem publica nele.
Só caminhos válidos de `media/` que existem no disco (404 para o resto); `next` passa por
`caminhoSeguro`. **Quem aplica é `static/js/enquadramento.js`**, carregado em toda tela logada: o
`app.js` põe o mapa de todos os ajustes no `<body data-ajustes>` (só em páginas inteiras, nunca em
blocos `?parcial=`), e o script dá a cada `<img src="/media/...">` do mapa o `object-position` do foco
e, com zoom, um `transform: scale` com origem no foco **mais um `clip-path: inset`** calculado para a
imagem não vazar da própria caixa nem cobrir o título embaixo; um `MutationObserver` cuida dos blocos
que o tempo real troca, e salvar um ajuste publica os assuntos das telas com imagens. As imagens dos
cartões das Demandas e da agenda (galerias) e a capa do quadro ficam de fora nesta versão.
`test/ajuste-imagem.test.js` cobre domínio, permissões, CSRF, caminhos e o mapa no body; o QA do
Mural confere o foco e o zoom aplicados no destaque e o arraste na tela de ajuste.

**Chat** (22/10/2026, migração `0013`): três tipos de conversa em `core_conversa` — a **geral**
(uma só, nasce na migração), a de **equipe** (uma por equipe, criada na primeira vez que alguém da
equipe abre o chat) e a **direta** (a dois; os membros em `core_conversamembro`). Mensagens em
`core_mensagem`; o que cada um já leu é `core_conversamembro.lido_em` (a linha nasce ao abrir).
Quem entra: na geral, qualquer conta (a Diretoria também); na de equipe, somente os membros;
na direta, só os dois — **nem o superusuário lê a conversa alheia** (404). `/chat/`
redireciona para a primeira conversa (`/chat/<id>/`), assim o endereço da página diz qual está
aberta e o tempo real pede os blocos dela (`lista` e `mensagens`). Mandar é POST em
`/chat/<id>/enviar/` (204 por fetch, redirect sem JavaScript); `static/js/chat.js` (carregado só
na aba `chat`, pelo `base.html`) envia sem recarregar, Enter envia, Shift+Enter quebra a linha,
mostra a mensagem na hora (apagada, até o bloco de verdade chegar pelo tempo real) e mantém a
conversa rolada até o fim; "Conversar com alguém" é um botão no topo da lista com busca por nome.
No celular são **duas telas** (`.so-lista` / `.mostrar-lista`): a lista e a conversa, com o botão
"Conversas" no topo para voltar. As mensagens têm separador por dia e as seguidas da mesma pessoa
se agrupam. O hub
publica `conversa:<id>` (com a frase "Fulano: texto" para quem está na conversa) e `chat:<conta>`
(somente as listas dos participantes); `visoes/eventos.js` só deixa acompanhar `conversa:<id>` quem entra nela
(`chat.podeAcompanhar`). Um bloco pedido com `?parcial=` **não** marca como lido. Tudo em
`dominio/chat.js` e `visoes/chat.js`.

**Correção do chat de equipe com histórico** (22/10/2026): `mencionaveisDaConversa`
consulta `contasDaEquipe` para limitar as menções aos membros ativos da equipe. Essa função
precisa ser importada de `notificacoes.js`; sem a importação, uma conversa vazia abria, mas
qualquer mensagem existente causava `ReferenceError` e resposta 500 ao montar o histórico.
O teste de regressão em `test/chat.test.js` cobre a página e os blocos vivos preenchidos,
acesso de membro/administrador, menções e recusa de pessoas externas. Não requer migração
nem alteração nas mensagens existentes.

**Chat rico** (22/10/2026, migração `0014`): a mensagem tem **tipo** (`texto`, `figurinha` = um
emoji grande, `imagem`, `video`, `arquivo`, `cartao` = uma demanda dos quadros, `trabalho` = um
trabalho da esteira; `TIPOS_DE_MENSAGEM` em `dominio/chat.js`), anexo (`arquivo`, `nome_arquivo`,
`tamanho`) e referência (`ref_id`); as **reações** (um emoji por pessoa por mensagem, `ehEmoji`)
ficam em `core_reacao`. **Anexos** vão por `/chat/<id>/anexar/` (multipart) e são lidos **em fluxo
para o disco** (`lerAnexosParaODisco` em `web/uploads.js`, `media/chat/AAAA/MM/`): só os primeiros
bytes ficam na memória para descobrir o tipo (PNG/JPEG/GIF/WebP; MP4/MOV pelo `ftyp`, WebM; PDF;
documentos pela extensão numa lista fechada — nada que o navegador execute). Limites
(`LIMITES_DO_CHAT`): imagem 8 MB, vídeo 40 MB, arquivo 20 MB, até 5 por envio; um ruim recusa o
envio inteiro. **Só começa a gravar depois de ver o token de CSRF** (o `_csrf` vem antes dos
arquivos no formulário, ou o cabeçalho). Cada anexo vira uma mensagem; a legenda vai com o
primeiro. **Compartilhar**: o seletor (`/chat/compartilhaveis/`, JSON) lista as demandas abertas
dos quadros da conta e os trabalhos abertos; a rota confere que o cartão é de um quadro da conta.
Nas conversas **individuais**, a mensagem também concede ao destinatário **leitura apenas do
cartão enviado** (ou edição, se escolhida por quem já pode editar), que aparece automaticamente em Demandas → **Recebidas pelo chat** e nos
números da Visão geral. O quadro e os outros cartões continuam privados. Quem já edita o quadro
mantém esse acesso. O vínculo é a própria mensagem (`dominio/demandas-chat.js`), sem cópias do
cartão nem migração: envios antigos também passam a funcionar e reenvios não duplicam a demanda.
Limpar a conversa só para mim preserva o vínculo; apagar a última mensagem que compartilha o
cartão o retira. Na geral, nas equipes e nos grupos, abrir continua exigindo acesso ao quadro.
Envio, alteração do original e exclusão atualizam `meus-quadros:<destinatário>` por SSE; esses
sinais não levam frases de outros cartões do quadro. Apagar é somente do autor
(o anexo sai do disco). `static/js/chat.js`: emojis no texto, figurinhas,
clipe/arrastar/colar com barra de progresso (XHR), barra rápida de reações, apagar. Na lista, a
prévia da última mensagem diz o que é o anexo (`previaDe`).

**Chat expandido** (22/10/2026): `.pagina-chat` ocupa a altura útil da janela (`100dvh`, com
fallback `100vh`) e toda a largura da folha, sem o limite de 1560px nem margens internas. A lista
e as mensagens rolam dentro dos seus painéis; o cabeçalho e o campo de envio ficam visíveis,
inclusive em janelas baixas. A estrutura usa flex, sem subtrair uma altura fixa do cabeçalho.
No celular permanecem as duas telas, com “Conversas” para voltar. Conferido em Chrome headless
de 390×480 a 2560×1440; regressões do recebimento e do acesso em `test/demandas-chat.test.js`.

**O balão e o sino no topo** (22/10/2026): em toda tela logada, ao lado do seletor de tema
(`base.html`, `static/js/topo.js`): o balão do chat (só para quem vê a aba) e o sino. Cada um abre
uma gaveta que é um bloco vivo (`/chat/balao/?parcial=balao`, `/notificacoes/?parcial=sino`); o
número no botão sai de `data-contador-valor` do bloco, então o tempo real o atualiza com a gaveta
fechada (assuntos `chat` e `notificacoes:<conta>`). O sino inicial vem do servidor
(`sino_nao_lidas` em `app.js`). **Notificações** (`core_notificacao`, `dominio/notificacoes.js`):
desde o pedido de 22/10/2026, guardam **somente alterações na agenda compartilhada**. Criação,
edição, reagendamento por arraste e exclusão passam por `servicos.js` e `notificarAgenda`.
Agenda de equipe avisa seus membros; agenda de todos avisa as outras contas ativas; itens pessoais
não notificam. A conjunta avisa a união das equipes escolhidas e o responsável, sem duplicatas.
O autor fica de fora, e falhas/conflitos não geram avisos. Restringir o alcance
remove títulos dos avisos de quem perdeu o acesso; a retirada avisa sem revelar o novo conteúdo.
Exclusões levam à agenda, em vez de um detalhe que já não existe. Abrir (`/notificacoes/<id>/abrir/`) marca lida e leva
ao link; "ler todas" é POST; a página `/notificacoes/` lista as últimas 100. `visoes/eventos.js` só
deixa acompanhar `notificacoes:<id>` a própria conta.

**As demandas no sino e os avisos no celular** (26/10/2026, migração `0026_push_e_demandas_no_sino`).
O sino passou a guardar também o tipo `demanda` (`TIPOS_NO_SINO` em `dominio/notificacoes.js`):
`notificarDemanda` avisa **quem acompanha a demanda** — o dono do quadro, o responsável do cartão e
quem já comentou nele (`contasQueAcompanhamADemanda`), nunca o quadro inteiro nem quem fez — quando
alguém **cria** a demanda (`criarCartao`), **comenta** (`comentar_cartao`), **conclui/reabre**
(`alternarConcluida`) ou **muda o prazo** (`atualizarCartao`, só se o prazo mudou); **atribuir**
avisa só o novo responsável ("atribuiu “X” a você"). Mover de lista e as outras edições não avisam.
O link leva ao cartão; o ícone é 📋. Cada tipo do sino só aparece para quem vê a aba dele
(`tiposVisiveis` em `visoes/notificacoes.js`: `demanda` → Demandas, `agenda` → Agenda).

**Web Push** (`integracoes/push.js`, `dominio/push.js`, `visoes/push.js`, `static/js/sw.js`): avisa
o aparelho **com o Zen Plus fechado**. Precisa das chaves VAPID no `.env` (`VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`; `node backend/cli.js gerar-chaves-push` gera; no Render vão em
Environment) e de HTTPS. Sem chaves nada quebra: o botão da gaveta do sino diz que está desligado.
Cada pessoa liga por aparelho em **📱 Avisar neste aparelho** (`topo.js`): registra o service worker
em `/sw.js` (servido pela rota, escopo `/`, sem cache), pede permissão e grava a inscrição em
`core_pushinscricao` (`POST /push/inscrever/`, até 10 aparelhos por conta; `/push/sair/` solta).
**Toda notificação do sino** (`notificar`) e **toda mensagem do chat** (`enviar`, para os
destinatários da conversa) viram push, em *fire-and-forget* (`enviarPush`: a gravação não espera a
entrega). O service worker **não mostra** o aviso se o Zen Plus já está aberto e visível naquele
aparelho (a tela já avisou); clicar abre o link. Endereço cancelado pelo navegador (404/410) é
apagado. Não há cookie novo: a inscrição é do navegador, ligada à conta logada. No iPhone só funciona
com o Zen Plus adicionado à tela inicial (limitação da Apple) — por isso o site tem
`manifest.webmanifest` (`display: standalone`, ícones `img/icone-*.png`, rota pública
`/manifest.webmanifest`) e as metas `apple-mobile-web-app-*` no `base.html`; e o pedido de permissão
é a primeira coisa do toque no botão, porque o iOS descarta um pedido feito depois de uma espera. Os testes trocam `push.transportar`
por uma função que só anota (`test/push-e-demandas.test.js`).

**Concluir → Feito** (26/10/2026): o botão no topo do cartão (`cartao_detalhe.html`) e o círculo do
kanban chamam `alternarConcluida(id, { mover })`: ao concluir, a demanda vai para o **topo da lista
"Feito"** do quadro (a lista com esse nome — ou "Concluído", "Done" —, senão a última), pelo mesmo
`moverCartao` do arraste; reabrir não a move. Quem só recebeu o cartão pelo chat conclui no lugar
(`mover: false`), porque não move cartões do quadro.

**As demandas com prazo aparecem na agenda** (`demandasEntre` em `consultas.js`): no mês, na semana e
na lista, como itens de leitura (`tipo-demanda`, borda tracejada, etiqueta com o quadro) que abrem o
cartão e **não se arrastam** — não viram compromisso, não duplicam e somem sozinhos quando o prazo
muda ou a demanda é concluída/arquivada. Entram as demandas dos quadros da conta (dona ou convidada),
das listas e dos cartões recebidos pelo chat (`alcanceDaAgenda` ganhou `conta`). No modo **equipe**
ficam de fora; a Visão geral também não as mistura (continua com a seção própria de demandas).
Cuidado com o pg-mem: `prazo IS NOT NULL AND prazo >= ?` devolve vazio no simulador; `prazo >= ?`
sozinho basta.

A leitura de formulários multipart mantém o contexto assíncrono da sessão (`AsyncResource.bind`
em `uploads.js`): envios pelo navegador, inclusive com arquivo, preservam o autor nas
notificações/histórico, assim como envios urlencoded.

O chat aparece no sino como **um único resumo da quantidade de mensagens não lidas**, sem
autores, textos ou anexos. `mensagensNaoLidas` reaproveita as regras de acesso/leitura do chat,
sem consultar prévias nem criar conversas. O contador do sino soma avisos não lidos e um resumo
quando há mensagens; o balão mantém a contagem de mensagens. `chat:<conta>` atualiza a chegada/exclusão;
`notificacoes:<conta>` também atualiza ao ler em outra aba. Marcar os avisos como lidos preserva
a leitura do chat. Tipos antigos (mensagem, menção, trabalho, aprovação, mural, comentário e
atribuição) ficam preservados no banco, fora da lista, da abertura e do contador; não são mais gerados.
O contador considera todos os avisos, mesmo que a gaveta mostre só os oito primeiros.

**Menção com @, som e aviso do navegador** (22/10/2026). `@Nome Sobrenome` ou `@login` no texto
(`contasMencionaveis` e `htmlDaMensagem` em `dominio/chat.js`; o texto da mensagem
vai para o template já em HTML seguro, `texto_html`, com `<mark class="mencao">`). Quem é
mencionado vê o destaque no próprio chat; menções não criam notificações separadas. O seletor do campo
(`chat.js`, lista de `/chat/contatos/` com quem está online) abre ao digitar `@`. **Som**: o
`tempo-real.js` dispara `vivo:mudou` para cada aviso; o `topo.js` toca (Web Audio, sem arquivo) um
som para cada coisa — "mensagem" (duas notas) quando chega mensagem de outra pessoa, "notificação"
(três notas de sino) quando chega notificação, e "enviada" (um pop curto, `window.centralZenSom`,
chamado pelo `chat.js`) ao mandar uma mensagem — e, com a aba escondida, mostra o
aviso do navegador se a pessoa permitiu. As duas escolhas ficam no navegador (`central-zen:som`,
ligado por padrão; `central-zen:avisos`, pede permissão ao ligar) e se trocam na gaveta do sino.
Um bloco com `data-vivo-silencio` (a conversa aberta) não gera o toast dos assuntos dele. A lista
do chat mostra o ponto de presença (`hub.estaOnline`) nas conversas a dois e a data da última
mensagem; o topo da conversa diz quantas pessoas há na equipe ou se a outra está online.

**"Fulano está digitando…"** (22/10/2026): o `Hub` ganhou `sinalizar(assunto, evento, dados,
{exceto})` — um evento SSE próprio, passageiro, que **não** é `mudou` e por isso não recarrega bloco
nenhum. O campo do chat manda POST em `/chat/<id>/digitando/` no máximo a cada 2,5 s enquanto há
texto; a rota confere o acesso à conversa e sinaliza a quem a acompanha, menos a quem digita.
`tempo-real.js` repassa como `vivo:digitando`; `chat.js` mostra a frase (primeiro nome; vários:
"Ana e Caio estão digitando") por 3 s depois do último sinal e a tira quando a mensagem chega.

**O chat é animado** (22/10/2026, bloco "O CHAT ANIMADO" em `area-trabalho.css`; tudo desliga com
`prefers-reduced-motion`, pela regra geral do `painel.css`). Como o tempo real troca o bloco
inteiro, `chat.js` guarda o que já estava na tela (`vistas`: id → assinatura das reações) e marca só
o que mudou: a mensagem nova entra com `.chegando` (desliza e cresce, mola), a reação que mudou
`.pulando`, a apagada sai com `.saindo` antes de o servidor responder. O emoji **voa** do botão
(`.emoji-voando`, posição fixa) ao reagir e ao mandar figurinha; a figurinha entra pulando e dança no
hover; a barra rápida entra em cascata (`--i`); seletores, menções, gaveta do topo e "digitando"
brotam do canto; o avião do botão de enviar decola (`.voando`); a bolinha de quem está online
"respira"; no topo, o número pulsa (`.pulsando`) e o sino balança (`.balancando`) quando o
contador sobe (`topo.js` compara com o valor anterior). Curvas: `--mola` (overshoot) para
entradas, `--suave` para o resto; saídas secas.

**A lista do chat no jeito do WhatsApp** (22/10/2026, migração `0015`). A ordem é a da conversa
com a mensagem mais recente (`conversasDaConta` ordena por `ultima_em`, senão pela criação) e
`/chat/` abre essa conversa (sem mensagem nenhuma, a geral). As abas **Tudo / Pessoas / Grupos**
são o `?lista=pessoas|grupos` (a dois / geral + equipes); `chat.js` troca de aba sem recarregar,
mudando o endereço do bloco vivo e animando a entrada em cascata. **Apagar ou limpar a conversa é
só para quem apaga**: `core_conversamembro.apagado_em` guarda até quando; `mensagens` e a lista só
consideram o que veio depois; a conversa a dois apagada **some da lista até chegar mensagem nova**
(e volta só com o que veio depois); na geral e na equipe é "limpar" (fica na lista, sem histórico).
**Nada sai do banco** e a outra parte continua com tudo. A rota `/chat/<id>/apagar/` (GET confirma,
POST faz) só aceita quem entra na conversa (404 para os outros); o botão usa o macro `acao` com a
janela de confirmação e aparece no menu "⋯" de cada item e no topo da conversa aberta. Mais
interação: toque duplo no balão = ❤️ (coração estourando), a pílula "Novas mensagens" quando se
está lendo o passado (não puxa a tela), e o ícone de grupo no avatar.

**O chat é da empresa inteira: grupos** (22/10/2026, migração `0016`, etapa 1 — o modelo;
`dominio/grupos.js`). Terceiro tipo de conversa, `grupo`: `nome`, `criado_por_id`, `criada_em`,
`encerrada_em` (null = ativo) e `encerra_em` (data em que encerra sozinho, o chat temporário — vale
até o fim daquele dia). Os **membros são pessoas** da equipe, em `core_conversapessoa`
(`entrou_em`/`saiu_em`); um **grupo entre equipes** liga equipes inteiras em `core_conversaequipe`,
e os membros atuais dessas equipes são registrados em `core_conversapessoa` na criação,
vinculados também ao `usuario_id` da conta. Um cadastro sem conta não concede histórico a
uma identidade criada depois. Desde a
migração **0041** (25/11/2026), alterar a equipe não adiciona pessoas ao grupo: novos membros
precisam ser incluídos pelo criador. Isso impede um administrador de se incluir na equipe para
ler um grupo privado antigo. Avulsos entram à parte; quem sai
(ou é tirado) ganha uma linha com `saiu_em`, que vale mesmo para quem estava lá pela equipe — e só
volta se for adicionado de novo. Regras-padrão: qualquer conta logada conversa (a Diretoria
também — chat não é edição de trabalho); qualquer um cria grupo; somente quem criou
gerencia (`podeGerir`); grupo entre equipes só por quem está numa delas (quem administra pode
criar um novo). Administradores e superusuários só veem grupos dos quais participam.
**Encerrado some da lista, mas o histórico fica**:
`acessoAConversa` devolve `encerrado: true`, `enviar` recusa, e `conversasDaConta(..., {arquivados:
true})` lista só os encerrados. A conversa a dois pode ser com qualquer conta ativa. Mencionáveis e
o sino de um grupo são os membros com conta. `equipesDe`/`garantirConversasDasEquipes` não
mudaram: a conversa de equipe continua uma por equipe.

**A tela do chat da empresa inteira** (etapa 2, mesma data). O painel esquerdo é **uma lista só, uma
rolagem só** (`_chat_lista.html`, `secoes` montadas em `visoes/chat.js`): em cima a busca
("Buscar conversa ou pessoa…", filtra tudo abaixo e esconde seção ou equipe que ficar vazia,
`chat.js`) e o botão "+ Novo grupo"; depois as seções fixas **Equipes** (as minhas), **Grupos** (a
geral e os grupos ativos de que faço parte) e **Pessoas** (todas as contas ativas menos a minha, por
equipe — a primeira equipe de cada uma, "Sem equipe" por último; quem não tem conversa aparece com
"sem mensagens ainda" e um clique abre a direta); mais recente primeiro em cada seção; "Arquivados"
no fim (`/chat/arquivados/`, a mesma tela com só os grupos encerrados). Não há mais abas nem
"+ Conversar com alguém". O **cabeçalho** da conversa diz quem ela é (`decorarAtual`): direta "online"
ou "visto às HH:MM" (o hub guarda na memória quando cada conta saiu, `hub.vistoEm`; some ao
reiniciar); equipe "N pessoas · M online"; grupo "N pessoas · encerra em DD/MM". O menu ⋯ do grupo:
ver membros, adicionar ou remover, renomear, encerrar (quem gerencia) e sair (qualquer membro).
**Novo grupo** (`/chat/grupos/novo/`, `chat_grupo_novo.html`): nome, equipes em caixas (as de que não
faço parte ficam desligadas, menos para quem administra), pessoas com busca e chips (`static/js/grupo.js`)
e "encerrar em"; criar abre a conversa. **Membros** (`/chat/:id/membros/`, `chat_membros.html`): cada
um com as etiquetas das equipes e "pela equipe" ou "avulso"; quem gerencia tira e adiciona ali.
Grupo encerrado abre só para ler: sem campo de escrever, com a faixa "Grupo encerrado". As rotas
dos grupos se chamam `*_do_grupo` porque `remover_membro` já era dos quadros das Demandas.
`test/chat-tela.test.js` cobre a tela; `test/chat-conversas.test.js`, a lista.

**O chat no jeito do WhatsApp** (26/10/2026, migração `0025_chat_fixadas`; referência estudada:
o clone de WhatsApp em React + Firebase em `WilliamDosSantos/App-de-Chat-com-React.js` — só a mecânica
e o visual foram aproveitados; Firebase, login Google e os componentes não servem aqui). A lista
mostra **só as conversas que já começaram** (têm mensagem), em duas seções: **Fixadas** e
**Conversas**, a mais recente primeiro; a conversa que recebe mensagem sobe para o topo, pisca
(`.chegou`) e a lista rola ao início. **Fixar no topo / Desafixar** fica no menu ⋯ (da lista e da
conversa aberta): `core_conversamembro.fixada_em`, por conta, rota `POST /chat/<id>/fixar/`
(`gravar.fixar`, JSON pelo fetch, redirect sem JavaScript). A conversa a dois ou o grupo que a conta
**nunca abriu** e já tem mensagem leva a etiqueta **nova** (`nova` em `conversasDaConta`; a geral e as
equipes não contam). O **diretório** (Equipes, Grupos e Pessoas por equipe, como antes) fica escondido
em `data-chat-diretorio` e só aparece enquanto se busca: cada pessoa leva `data-busca` com os nomes das
equipes, então buscar "marketing" acha a conversa da equipe **e** cada pessoa dela; a busca ignora
acentos e Esc a limpa. **Perfil da pessoa** (`/chat/pessoas/<conta>/`, `chat_perfil.html`,
`chat.perfilDaConta`): foto grande (abre em tela cheia pelo `previa.js`), nome, cargo, online/visto,
biografia, e-mail, equipes e "Conversar"/"Abrir conversa"; só contas ativas (404 para o resto), o
próprio leva a Meu perfil. Clicar na foto/nome no topo da conversa abre o perfil (a dois), os membros
(grupo) ou a equipe. **Aviso de mensagem nova em qualquer conversa**: `enviar` publica a mesma novidade
(mesmo id) em `conversa:<id>` e no canal de cada destinatário, `chat:<conta>` (`assuntoDaConta`;
`visoes/eventos.js` só deixa a própria conta acompanhá-lo). A página do chat o escuta por
**`data-vivo-ouvir`** (novo no `tempo-real.js`: assunto só de escuta — toast, som e `vivo:mudou`, sem
recarregar bloco); a novidade leva `silencio: "conversa:<id>"`, e a conversa já aberta (que silencia
esse assunto) não vira toast. **Fundo azul** da conversa: tokens `--chat-fundo`, `--chat-balao`,
`--chat-balao-ink` e `--chat-dia` no `painel.css` (Dia `#dbe7f8`, Noite `#15213a`); o balão de quem
fala comigo é branco (ou um passo acima do fundo, à noite), o meu continua no `--accent`.
`node scripts/verificar-chat-whatsapp.mjs` (banco temporário + Chrome headless) confere tudo isso nos
dois temas e no celular, inclusive o aviso e a subida da conversa por SSE.

**Arquivar conversa** (06/11/2026, migração `0031_chat_arquivadas`): no menu ⋯ (da lista e da conversa
aberta), **Arquivar conversa** tira a conversa da lista **só para esta conta**
(`core_conversamembro.arquivada_em`, rota `POST /chat/<id>/arquivar/`, `gravar.arquivar`, que alterna) e a
põe em **Arquivados** (`/chat/arquivados/`), junto com os grupos encerrados; o histórico continua abrindo
pelo endereço da conversa, e a outra parte não percebe nada. Mensagem nova **não** desarquiva (como o
"manter arquivadas" do WhatsApp): o que chega conta no número ao lado do link "Arquivados" e no balão do
topo. Em Arquivados o menu oferece **Desarquivar**, que a devolve à lista. Vale para qualquer tipo
(a dois, equipe, geral, grupo). `conversasDaConta(..., { arquivados: true })` devolve as arquivadas e os
encerrados; sem a opção, só o resto. `test/chat-conversas.test.js` cobre.

Com isso, **todas as abas do operacional novo têm tela**; o que decide quem as vê continua sendo
"Abas em desenvolvimento" na Administração (`ABAS_OCULTAVEIS`).

**Marca e lado** (22/10/2026): o painel se chama **Zen Plus** (desde 09/11/2026; antes, Central Zen) e o logotipo é só "Zen"
(`static/img/zen.png`, recortado do original — a palavra "Seguros" saiu de todos os nomes e
logotipos). A **barra lateral fica à esquerda e recolhe** (22/10/2026, depois de um dia à
direita): a seta na borda (`.nav-alternar`, `data-nav-alternar` em `paginas.js`; desde 10/11/2026 um
círculo azul de 36px no **meio da altura**, com a seta branca grossa e um anel na cor do fundo)
deixa só os ícones (64px, classe `.nav-recolhida` no `<html>`; cada `.aba` leva `title` para o
nome aparecer ao passar o mouse) e abre de novo. A escolha fica no navegador
(`central-zen:nav`) e `tema.js` a restaura antes de pintar, como faz com o tema. No celular a
gaveta abre pela esquerda e a seta não existe.

**O nome é Zen Plus** (09/11/2026; de 23/10 a 09/11/2026 foi "Central Zen"). Vale em todo texto
que se lê: título das abas, trilha do topo, login (HTML e React), pedido de acesso, rodapés,
manifesto de instalação, avisos do navegador e do celular, link de autorização do Trello, unit do
systemd e `package.json`; nas frases, no masculino ("no Zen Plus", "o Zen Plus fechado"). A marca
representa todas as equipes. O nome Marketing permanece quando identifica uma equipe, o grupo
interno do nível Editor ou o produto RD Station Marketing. **Ficam com o nome antigo, de
propósito**, as chaves internas que ninguém lê e cuja troca apagaria escolhas já feitas: as
preferências no navegador (`central-zen:tema`, `:nav`, `:som`, `:avisos`), a etiqueta dos avisos
(`central-zen`), `window.centralZenSom`, o nome da pasta/repositório e o endereço do Render. A carga
inicial cria o projeto "Zen Plus" e reutiliza um projeto já chamado "Central Zen" ou "Central de
Marketing", sem renomear conteúdo existente nem duplicar vínculos (o nome de um projeto é dado da
equipe: troca-se na tela do projeto).

**Quem está online** aparece no cartão da Equipe: ponto verde e "Online" para a conta que tem
alguma tela do painel aberta; "Offline" (tem conta, não está) e "Sem acesso ao painel" (sem
conta ou bloqueada) ficam com o cartão meio transparente. Sai da conexão de tempo real
(`hub.estaOnline`), então **toda** tela logada abre a conexão, mesmo sem bloco para acompanhar.
Fechar a aba só tira a pessoa depois de 8 segundos de carência (trocar de página fecha e abre
conexão; sem a folga o cartão piscaria); "Sair" e bloqueio valem na hora. A tela acompanha o
assunto `online`. Não há histórico nem "visto por último": é memória do processo, e é
indicador de painel aberto, não de ponto.

**Arrastar cartões** (`static/js/quadro.js`), na agenda (muda o dia) e nos quadros das
Demandas (muda a lista e a ordem dentro dela: o quadro tem `data-ordem`, e o servidor recebe
`antes=`, o cartão logo abaixo). O cartão fica "pendurado" onde foi agarrado, inclina e balança; os
outros deslizam, e o que muda por outra pessoa também desliza (o tempo-real avisa com
`vivo:antes`/`vivo:depois`). A rota de mover recebe o valor de antes (`de=`) e só grava
se ele ainda for o atual: senão responde 409 e a tela volta o cartão. No celular, é
preciso segurar o cartão um instante antes de arrastar. Sem JavaScript, o cartão abre o
detalhe e continua mudando de dia ou de lista pelo formulário.

**Demanda sem descrição** (16/11/2026, pedido dos usuários): o painel "Descrição" do cartão aberto
só existe quando há texto. Sem texto, quem pode editar vê uma linha "+ Adicionar descrição"
(`.cartao-adicionar-descricao`, leva ao formulário de edição, no campo do texto) e quem só lê não
vê nada. A anotação continua com o post-it em branco.

**Escrever direto na tela** (15/11/2026, pedido dos usuários; `static/js/acoes-inline.js`, em toda
tela logada). Vale para qualquer formulário com `data-envio-vivo="<chave>"`: o "+ Adicionar cartão"
de cada lista (`cartao-<lista>`), a nova lista do quadro (`lista-nova`), o comentário e o item do
checklist do cartão. Abriu o `<details>`, o cursor já está no campo; **Enter salva** (Shift+Enter
quebra linha na `textarea`; Esc fecha a caixa); o envio é de fundo e, ao salvar, o campo limpa e
fica aberto com o cursor dentro, pronto para o próximo. O quadro se atualiza pelo tempo real, que
não troca HTML embaixo de quem tem o foco: por isso o script tira o foco por um instante, pede a
conferência do bloco (`vivo:conferir`) e, quando ele volta (`vivo:depois`), reabre a caixa de mesma
chave e foca. Um campo com `data-manter` (o nome do checklist) não é limpo. O servidor pode
responder de dois jeitos: 204/422 com `{erro}` (rotas do cartão) ou redirecionar ao salvar e
devolver a página do formulário com 200 quando algo está inválido (rotas de página); nesse caso, e
sem rede, o formulário é enviado do jeito comum e a tela do servidor explica. Sem JavaScript tudo
funciona como antes. `test/acoes-inline.test.js` guarda as marcações e as respostas das rotas.

**Botão direito do mouse** (gancho em 15/11/2026, ações em 18/11/2026; `static/js/menu-contexto.js` e
`static/js/menu-quadro.js`). O HTML marca o que tem menu com `data-menu-contexto="<tipo>"`, e cada tipo
ganha um **provedor**, `window.ZenMenu.registrar(tipo, el => itens)`, que devolve
`[{ rotulo, acao, perigoso?, desativado? }]` (`acao` é função ou endereço; `"-"` é separador). **Sem
provedor, ou com a lista vazia, o menu nativo do navegador continua.** Uma janela por vez; Esc, clique
fora, rolagem e redimensionar fecham; setas andam e Enter aciona. Dentro de campo de texto o menu nativo
é preservado. Só mouse: no celular, segurar o dedo já é pegar o cartão. O visual (`.menu-contexto`,
`painel.css`) é o do menu ⋯ das listas.
**No quadro das Demandas** (`menu-quadro.js`, carregado só nessa aba): o **cartão** oferece Abrir, Abrir
em nova aba, Editar, **Duplicar**, Concluir/Reabrir, a **fileira de cores**, "Mover para <lista>" (uma
linha por outra coluna da tela), Arquivar/Restaurar e Excluir…; a **coluna** oferece Adicionar cartão (abre o campo já com o cursor) e as
mesmas opções do ⋯ dela (enviar no chat, arquivar, renomear, esquerda/direita, excluir). **O menu não cria
permissão**: o servidor só põe no cartão os endereços do que a pessoa pode fazer (`data-menu-abrir`,
`-editar`, `-concluir`, `-arquivar`, `-excluir` em `_quadro.html`; mover usa o `data-mover` do arraste),
e o da coluna aciona os botões que já estão no ⋯ — menos Renomear e Excluir, que vêm de
`data-menu-renomear` e `data-menu-excluir` da coluna (no ⋯ eles são botões que o React monta, e por um
instante depois de o quadro se atualizar ainda não estão na tela). Quem só vê recebe "Abrir" no cartão e o menu do
navegador na coluna; as rotas barram de novo (403). Concluir, mover e arquivar são as rotas de sempre,
chamadas de fundo por `ZenMenu.enviar` (204; 409 se alguém mexeu antes), e depois o bloco do quadro é
conferido (`vivo:conferir`), sem recarregar a página. **Trocar a cor** (`POST /demandas/cartoes/<id>/cor/`, `cor_cartao`): as bolinhas são as cores do cartão
e as criadas na paleta, que o servidor manda no quadro em `data-menu-cores` (só para quem edita) e a rota
confere de novo (cor que não existe: 422); a atual vem com anel. O menu ganhou para isso um tipo de item,
`{ rotulo, cores: [{ valor, rotulo }], atual, aoEscolher }`, que qualquer provedor pode usar.
**Duplicar** (`POST /demandas/cartoes/<id>/duplicar/`, `duplicar_cartao`, em `visoes/cartoes.js`): a
cópia nasce **logo abaixo do original**, com título "… (cópia)", texto, tipo, cor, prioridade, prazo,
etiquetas e o checklist desmarcado; **não vão** imagens e anexos, comentários, histórico, responsável,
"concluída" e "arquivado" — ela nasce aberta, de quem duplicou, e não avisa o sino. Quem só recebeu o
cartão pelo chat não duplica (403).
**Nas outras áreas** (20/11/2026). A mesma regra vale em todas: o servidor só marca o endereço do que a
pessoa pode fazer, as rotas conferem de novo, e excluir abre a confirmação.
- **Lista de quadros** (`menu-quadro.js`, tipo `quadro`, em `_quadros.html`): Abrir, Abrir em nova aba,
  Personalizar, Compartilhar, Enviar no chat, a **fileira de cores**, "Mover para antes/depois" (aciona os
  botões do ⋯ do quadro) e Excluir… para o dono; quem recebeu o quadro tem Abrir e **Sair do quadro…**
  (pergunta antes, com `window.confirm`). **Trocar a cor** é a rota nova `POST /demandas/<id>/cor/`
  (`cor_quadro`, `visoes/demandas.js`; gravação `colorirQuadro` em `dominio/quadros.js`): só o dono (403
  para quem edita, 404 para quem está fora), só cor das equipes ou da paleta (422). As cores vão em
  `data-menu-cores` na grade "Meus quadros". Os blocos "Listas compartilhadas" e "Recebidas pelo chat"
  têm o tipo `atalho`: só Abrir e Abrir em nova aba.
- **Esteira dos projetos** (`menu-areas.js`, tipo `trabalho`, em `_cartao_trabalho.html`): Abrir, Abrir
  em nova aba, Editar, a aprovação (Aprovar, Reprovar, Deixar pendente, Tirar a aprovação — o estado
  atual não aparece), "Mover para <etapa>" e Excluir…. Usa as rotas de sempre (`aprovar_trabalho`,
  `mover_trabalho`), chamadas de fundo. Só quem mexe no trabalho (`t.pode_mexer`) recebe mais que Abrir.
- **Arquivos** (`menu-areas.js`, tipo `arquivo`, em `_arquivos.html`): Baixar (se há arquivo anexado),
  Abrir link e Copiar link (se há link, e só `http(s)`), Editar e Excluir… (quem edita).
- **Chat** (`menu-chat.js`): na **mensagem** (tipo `mensagem`), a fileira de **reações** (as seis rápidas
  do `chat.js`; o item de cores aceita `texto` para mostrar emoji), Copiar texto, abrir a imagem / baixar
  o arquivo / abrir a demanda, e Apagar mensagem… (só para quem pode; passa pela pergunta do `chat.js`).
  Com **texto selecionado** no balão o menu do navegador aparece, para copiar o trecho. Na **conversa**
  da lista (tipo `conversa`): Abrir, Abrir em nova aba, as opções do ⋯ (fixar, arquivar, ver perfil) e
  Apagar/Limpar conversa…, que abre a página de confirmação (`data-menu-apagar`).
`menu-areas.js` carrega nas telas de projeto e em Arquivos; `menu-chat.js`, no Chat. Testes em
`test/menu-areas.test.js`; a conferência no Chrome (`scripts/verificar-menu-contexto.mjs`) cobre as quatro.
**Excluir nunca é um clique só**: o cartão e a lista abrem a página de
confirmação. `test/acoes-inline.test.js` guarda as marcações
e as rotas; `node scripts/verificar-menu-contexto.mjs` faz o clique real no Chrome (editor e leitor).
**Na Agenda** (`menu-agenda.js`, mesma data; mês, semana e lista): o item oferece Abrir, Abrir em nova
aba, Editar, **Duplicar**, a fileira **Tipo e cor** e Excluir…. O item da agenda não tem cor própria: a
cor é a do **tipo** (gravação, live, publicação…), então as bolinhas trocam o tipo
(`POST /agenda/<id>/tipo/`, `tipo_item_agenda`; tipo que não existe: 422). **Duplicar**
(`POST /agenda/<id>/duplicar/`, `duplicar_item_agenda`) cria outro compromisso no mesmo dia e hora, com
"(cópia)" no título e o mesmo tipo, canal, observações e alcance (pessoal, equipe ou as equipes da
conjunta); o responsável é quem duplicou, as imagens não vão, e a cópia avisa o sino como qualquer item
novo. As duas rotas pedem o nível de edição e que a conta veja o item (403 para a Diretoria, 404 para
quem não vê). A marcação é o macro `menu_do_item` (`parciais/_agenda_menu.html`), usado nas três visões;
a demanda com prazo que a agenda mostra só para ler ganha "Abrir" e mais nada. `test/menu-agenda.test.js` cobre.
Tipo novo = marcar o HTML e registrar um provedor; os próximos candidatos são o quadro na grade de
Demandas e o trabalho da esteira.

**Mouse nas Demandas** (22/10/2026): o cartão pode ser pego também pelo título, com cursor de
arraste. O quadro captura o ponteiro durante o gesto; Esc, perda de foco/captura ou movimento
sem o botão esquerdo cancelam e devolvem o cartão, sem POST. Um clique simples continua abrindo
o detalhe. Referência de cartão removida por SSE antes do início não arma um arraste inválido.
Além dos cartões, `demandas.js` permite puxar o fundo (`data-navegar-quadro`) para navegar
horizontalmente. Funciona também para leitores, não altera dados e ignora cartões, links,
formulários e botões. No toque continua valendo a rolagem nativa e a pressão para pegar cartões.
Durante o gesto a atualização do bloco fica segurada; a rolagem e o SSE são liberados ao soltar.

**Arrastar listas/colunas**: pegue pela alça de pontos no cabeçalho e leve para a posição desejada. A coluna
inteira acompanha o mouse, a vaga indica onde vai ficar e as bordas rolam o quadro. Esc,
perda de foco/captura, botão solto ou soltar fora do quadro cancelam sem gravar. O fundo
continua sendo navegação, sem disputar o gesto com o cabeçalho. A alça funciona também
por toque; só ela usa `touch-action:none`, preservando a rolagem nativa no restante do
quadro. Ao iniciar por toque, a captura implícita da alça passa para o quadro sem cancelar
o arraste. Clicar na alça ou ativá-la com Enter abre o menu da lista, com estado expandido
acessível; os comandos “Para a esquerda/direita” continuam disponíveis sem JavaScript.
O ícone de chat ao lado do título abre o envio daquela lista, só para quem pode compartilhá-la.
Só dono/editor recebem `data-mover-lista`. A mesma rota `mover_lista` aceita o formulário
anterior ou `antes`, `ordem` (IDs visíveis antes do gesto) e `arquivadas` (0/1), com CSRF.
`moverLista` serializa os movimentos por quadro, confere a ordem na transação e responde
409 se estiver desatualizada ou se o destino não pertencer às listas exibidas. As arquivadas
ocultas preservam suas posições; cartões e permissões não mudam. O bloco fica segurado
até a resposta, depois confirma a ordem por SSE. Falha devolve a coluna e mostra aviso.

## Áreas de trabalho: retiradas em 25/11/2026, para refazer

A aba **Áreas de trabalho** (planilhas das equipes viradas em tabela e gráfico, de 10/11/2026) **saiu do
código inteira em 25/11/2026**, a pedido: ela vai ser refeita com uma biblioteca pronta. Saíram a aba do
menu, as rotas `/areas-de-trabalho/...` (respondem 404), `dominio/areas-trabalho.js`, `dominio/planilhas.js`,
`dominio/xlsx.js`, `dominio/modelos-planilha.js`, `visoes/areas-trabalho.js`, os seis templates, `areas.css`,
`areas.js`, os dois arquivos de teste e o `scripts/verificar-areas-trabalho.mjs`. O código antigo está no
histórico do git (último commit com ele: `cd79dc6`).

**O que ficou, de propósito:**
- As tabelas `core_areatrabalho` e `core_basearea` (migração `0034_areas_de_trabalho`) e o que já foi
  importado nelas. Migração aplicada não se edita, e apagar os dados é uma decisão à parte: seria uma
  migração nova. Nada no código lê essas tabelas hoje.
- As chaves `aba_areas_visivel` (`core_configuracao`) e as linhas `areas` de `core_equipeaba`: ficam
  sem efeito, porque a aba não está mais no catálogo `ABAS_DO_PAINEL`.
- O mecanismo "aba em desenvolvimento só da Administração" (`ABAS_SO_DA_ADMINISTRACAO` em
  `dominio/configuracao.js`), agora com a lista vazia: a aba nova pode nascer trancada pondo o nome dela ali
  e em `ABAS_OCULTAVEIS`.
- O gráfico de pizza, a montanha e a ilha `graficos-react.js`, que são das Métricas e da Visão geral.

O que veio na mesma rodada de 10/11/2026 e **continua valendo**:


**Correção do pedido (10/11/2026): Evento é tipo da demanda.** O formulário de criar/editar
demanda tem **Tipo da demanda** (Geral, Gravação, Live, Publicação, Reunião, Edição, Entrega e
Evento), mostrado também no card e na ficha. Migração **0035_tipo_da_demanda** adiciona
`core_cartao.tipo_demanda`, padrão `geral` para dados anteriores e criação rápida. O `tipo`
estrutural do cartão continua demanda/anotação/separador: prazo, prioridade, conclusão,
compartilhamento e contagens mantêm as regras existentes. Editar por uma tela antiga que
omita o campo preserva o valor atual. Nenhum filtro Evento foi criado nos dashboards.

- **Evento** passou a ser uma opção de tipo da Agenda. **Cor da demanda** usa a paleta
  existente no formulário e acompanha card, ficha, descrição, recebidas e Visão geral.
  Não há mudança de esquema para esses campos.
- **Vídeos nas galerias de demandas e agenda**: MP4/MOV/WebM até 40 MB, imagens até 8 MB,
  até dez arquivos por envio (também mistos). Upload em fluxo, assinatura validada, player,
  download e remoção. Só imagens viram capa. MOV depende do codec do navegador; download
  continua disponível. Mídias em `quadros/` agora também conferem o acesso ao cartão ao abrir
  diretamente, com cache privado desativado; exclusões recolhem arquivos de ambos os tipos.
- **Build**: `frontend/fonte/construir.mjs` prepara React e Tailwind antes de publicar;
  falha de compilação mantém os bundles anteriores. Cada arquivo pronto substitui o anterior
  por rename do temporário no mesmo diretório, evitando saídas truncadas. Erro de disco durante
  a publicação não oferece transação do conjunto. Catálogo inclui o pacote de gráficos.

## Pesquisa anônima (10/11/2026, migração `0036_pesquisa_anonima`)

O botão **Pesquisa anônima** fica no canto superior direito da tela de entrar e do pedido de acesso
(`.login-pesquisa`, pílula azul por cima do céu; no celular só o ícone, com `aria-label`). Ele leva a
`/pesquisa/` (`visoes/pesquisa.js`, `dominio/pesquisa.js`, `paginas/pesquisa.html`), **pública, sem login**:
quem responde não entra com conta, e é isso que garante o anonimato. A pesquisa tem três fases:
**Ponto de partida** (satisfação 1–5, eNPS 0–10, sentimento sobre a empresa e melhorias recentes),
**Equipe** (clima, clareza da liderança e reconhecimento, mais relatos sobre ambiente de trabalho,
liderança do setor e liderança corporativa) e **Mensagem final** (melhorias gerais, pontos fortes que devem
ser intensificados e o que atrapalha o desempenho).
**O plano de saúde saiu da pesquisa em 24/11/2026**, a pedido: a pergunta, as observações, a pizza e a
lista de observações do painel, a coluna do CSV e a conquista "Bem cuidado". As colunas `plano` e
`plano_obs` **continuam na tabela** com o que já foi respondido (nada foi apagado e não houve migração);
resposta nova grava `plano` vazio (a coluna é NOT NULL) e `plano_obs` nulo, e o painel não lê nenhuma das duas.
A **Mensagem final** ganhou em 16/11/2026 a pergunta "Existe algo no setor ou na empresa que atrapalhe o seu
desempenho?" (`obstaculos`, migração `0039_obstaculos_na_pesquisa`, uma coluna de texto nula).
As oito perguntas abertas são **obrigatórias** desde 16/11/2026 (`validar` responde "Responda a esta pergunta."; os
campos levam `required`, e no React a fase só libera a seguinte com todas respondidas), com até 1.500 caracteres cada.
Respostas antigas sem texto continuam valendo; a pergunta de melhorias gerais
reutiliza o `comentario` anterior. A migração `0038_percepcoes_da_pesquisa` acrescenta seis colunas de
texto nulas, preservando respostas antigas. Sem JavaScript o formulário inteiro funciona (rádios e POST comum com CSRF);
a ilha React `frontend/fonte/pesquisa.jsx` → `static/js/pesquisa-react.js` põe por cima o mapa das fases
**como uma esteira** (uma fase por vez: volta-se às anteriores, mas as seguintes ficam travadas até
responder a atual), a barra com a contagem das perguntas obrigatórias, conquistas e a chuva de estrelas no fim — **sem XP nem
nível** (retirados a pedido em 11/11/2026) —, mandando os mesmos campos no mesmo POST. Referência visual em
`docs/pesquisa-anonima.md` (e os dois `docs/pesquisa-anonima-*-referencia`); CSS próprio em `static/css/pesquisa.css`.

**O anonimato**: `core_respostapesquisa` tem só `ciclo` (AAAA-MM) e as respostas — **sem** conta, pessoa,
IP, navegador nem data. `test/pesquisa.test.js` confere a lista de colunas: acrescentar uma que identifique
ou date a resposta quebra o teste. O envio não vai para o log. **Uma resposta por mês** é uma trava leve,
de propósito: o cookie `pesquisa_respondida=<ciclo>` (HttpOnly, SameSite=Lax, vence na virada do mês)
faz a página dizer "Você já respondeu este mês". Quem apaga o cookie consegue responder de novo; guardar
IP ou conta para impedir isso quebraria o anonimato. Contra robô, `LimiteDeTentativas` por IP só na
memória (60 envios por hora).

**Ocultar a pesquisa** (11/11/2026): em Administração → **Pesquisa anônima** (e no topo do painel de
resultados), quem administra clica **Ocultar pesquisa** / **Mostrar pesquisa** (`POST /administracao/pesquisa/`,
CSRF, `estaAberta`/`definirAberta` em `dominio/pesquisa.js`, chave `pesquisa_aberta` em `core_configuracao`,
sem migração; sem a chave, está aberta). Oculta, o botão some da entrada e do pedido de acesso e `/pesquisa/`
diz que está fechada, sem gravar nada. As respostas e os resultados continuam.

**Resultados** em `/pesquisa/resultados/` (botão "Pesquisa anônima" no topo das Métricas), só para quem
administra (`exigirAdministracao`). Filtro por mês; régua com Respostas, Satisfação média, **eNPS**
(% promotores 9–10 − % detratores 0–6) e **Índice de clima** (média das 4 notas levada a 0–100); notas
por dimensão com a distribuição 1–5; a escala 0–10. **Com menos de 3 respostas
no mês, nenhum número aparece** ("Poucas respostas para mostrar sem identificar ninguém"). Comentários
saem **agrupados por pergunta, embaralhados independentemente e sem as notas ao lado**; relatos de
perguntas diferentes não formam uma ficha de quem respondeu. O CSV (`dados.csv`) leva só as notas, embaralhadas e sem os
comentários.

## Auditoria de uso do código

Revisão de 23/10/2026 em `docs/auditoria-codigo.md`: mapeamento dos 90 módulos do backend,
servidor, CLI, templates, assets e build; limpeza de funções/exports sem uso e da tela
antiga de Equipe. `npm run auditar` repete o lint, a análise do Knip e o grafo de recursos,
sem abrir banco ou integrações. Verificações e testes devem rodar em sequência.

Os apps de `test/apoio-web.js` usam mídia temporária própria e limpam somente essa pasta,
evitando que testes de upload acumulem arquivos na `media/` real. Pastas passadas
explicitamente continuam sob responsabilidade do teste. Banco, mídias existentes e
ambientes antigos foram preservados; as pendências locais estão no relatório.

## Estrutura

```
backend/                o servidor (Node.js)
  servidor.js           liga o painel (npm start)
  cli.js                comandos de manutenção (migrar, popular-inicial, criar-superusuario...)
  config.js             lê o .env; recusa subir em produção com SECRET_KEY de exemplo
  iniciar.js            liga banco, tempo real, coleta e web (os testes usam a mesma função)
  banco/                SQLite (node:sqlite) e PostgreSQL (pg), esquema, migrações, semente
  dominio/              modelos, validação, repositório, consultas, contas, senhas, permissões
  integracoes/          fontes (Meta, Google Ads, YouTube), Trello, serviço de coleta, agendador
  web/                  app Express, segurança, formulários, uploads, rotas nomeadas
    hub.js              o canal de eventos e a presença (tempo real)
    visoes/             uma rota por assunto (demandas, agenda, administração...)
frontend/               o que o navegador recebe
  templates/            base.html, paginas/ (telas, entrada e erros) e parciais/ (blocos) — Nunjucks
  fonte/                o que o build compila: ilhas React (.jsx), construir.mjs, tailwind.mjs e visao.css
  static/               css, js e imagens
test/                   node:test, numa pasta só; `npm test` (apoio-web.js e apoio-rede.js sao os ajudantes)
scripts/                auditoria (`npm run auditar`), conferências de tela no Chrome headless (.mjs)
                        e os scripts da VPS: instalar, atualizar, backup, testar-postgres (.sh)
docs/                   referências e revisões (arquivos soltos, sem subpastas)
media/                  artes enviadas pelo time (fora do git)
```

**Pastas enxutas** (16/11/2026): saíram `backend/tempo-real/` (o `hub.js` foi para `web/`),
`backend/integracoes/fontes/` (os três módulos e a lista `fontes.js` ficam em `integracoes/`),
`backend/banco/equipe/fotos/` (as fotos ficam ao lado do `equipe.json`), `frontend/tailwind/` e
`frontend/react/` (juntas em `frontend/fonte/`), `templates/erros/` e `templates/contas/` (tudo em
`paginas/`), `test/integracoes/` e `docs/pesquisa-anonima/`. Só endereço de arquivo mudou: nenhuma
rota, URL de estático, tabela ou comando. `deploy/` também saiu: os quatro `.sh` estão em `scripts/`. **Numa VPS instalada
antes disso**, o cron `/etc/cron.d/central-backup` ainda aponta para `deploy/backup.sh`: troque para
`scripts/backup.sh` (ou rode o `instalar.sh` de novo) e atualize por `bash /srv/central/scripts/atualizar.sh`.
Na raiz ficam cinco pastas do projeto (`backend`, `frontend`, `test`, `scripts`, `docs`), mais `media/`
e `node_modules/`, que não vão para o git. Não crie subpasta nova para um ou dois arquivos. Os arquivos
da raiz são só o que as ferramentas procuram ali: `package.json`, `eslint.config.js`, `knip.config.js`,
`render.yaml`, `.env.example` e os textos (README, DOCUMENTACAO, RETOMAR); o `salvar.ps1` saiu em
16/11/2026. `.taste-skill/`, `.impeccable/` e `claude/` são rascunhos das ferramentas de design, fora do git.

Comandos: `npm start`, `npm run dev` (reinicia sozinho), `npm test`, `npm run test:pg`, `npm run migrar`,
`npm run popular`, `npm run superusuario`, `npm run coletar`.

## Como o tempo real funciona

Cada tela abre uma conexão (`/eventos/?assuntos=agenda,visao`) e o servidor a mantém
aberta. Toda gravação passa por `backend/dominio/servicos.js`, que grava e **só então**
avisa quem acompanha aquele assunto — nenhuma rota precisa lembrar de avisar. A tela,
ao ser avisada, pede de novo a própria URL com `?parcial=<bloco>` e troca só aquele
pedaço de HTML (por isso o bloco sempre reflete os filtros da URL). Qualquer página
aceita `?parcial=`; blocos são declarados em `paginaOuBloco` (`backend/web/visoes/comum.js`).

Presença ("fulano também está com esta tela aberta") sai da própria conexão: fechou a
aba, caiu a internet, desligou o PC, e a pessoa some do aviso na hora. Só quem pode
editar consta. No nginx, a rota `/eventos/` precisa de `proxy_buffering off` e
`proxy_read_timeout` alto (o servidor já manda `X-Accel-Buffering: no`).

## Convenções deste projeto

- **Tudo em português**: nomes de modelo, campo, rota, template e variável. O time que
  vai manter isso é brasileiro e não é de tecnologia. `demanda`, não `task`.
- **Nenhum segredo no código.** Chave, token e senha vêm do `.env`. O `.env` não vai
  para o git. Mensagem de erro nunca leva URL nem segredo: as chaves de Meta, YouTube e
  Trello vão na URL da API, por isso `backend/integracoes/http.js` nunca a põe em mensagem.
- **Nenhum script nem manipulador inline.** A política de segurança (CSP) só aceita
  JavaScript vindo de arquivo. Comportamento de tela vai em `frontend/static/js/` com atributos
  `data-*` (ex.: `data-auto-enviar`), não em `onclick=`.
- **Ordenar pelo significado, nunca pelo texto**: prioridade alta → média → baixa, e
  não "media, baixa, alta". Datas vazias vão para o fim.
- **Visual: "livro-razão", dois temas sobre a mesma estrutura** (21/10/2026, com o Legency
  Media e o Trafft de referência para o claro e o Vexel para o escuro).
  `frontend/static/css/painel.css` (tokens, controles, peças comuns) e
  `frontend/static/css/area-trabalho.css` (o que é de uma tela só) são o visual, e **toda cor
  sai de um token**: cor fixa no CSS quebra um dos temas.
  - **Dia (padrão):** fundo `#efeeeb`, conforme a referência do usuário, cartões brancos com borda de 1px e sem sombra, o azul
    elétrico (`--accent`, `#0004f6`) só no botão principal, no foco e na linha do gráfico;
    botões têm conteúdo centralizado e o ícone da ação, sem o quadrado decorativo com seta.
    A régua de números (`.kpis`) é o cartão preto
    (`--destaque-*`); uma grotesca só (DM Sans), título a 28px, rótulos em caixa baixa.
    Regras de tela de app: sem vidro, brilho, gradiente, mono, caixa alta espaçada ou
    numeração de seção; o login é página, não app, e mantém o céu e o degradê.
  - **Noite:** fundo `#202020`, conforme a referência, com superfícies opacas um passo acima.
    A folha, a barra lateral e o topo acompanham o fundo; estrelas ficam apenas no login.
    É o bloco `:root[data-tema="noite"]`.
  - **Botão com sol e lua no topo** alterna Dia/Noite, com rótulo acessível e escolha persistida.
    **Auto** continua sendo lido para compatibilidade com escolhas antigas (Dia das 6h às 18h).
    `frontend/static/js/tema.js` carrega no `<head>`, sem defer e antes do CSS, para a página
    não piscar, e guarda a escolha no navegador (`central-zen:tema`).
  O **esqueleto** é "moldura e folha" (*tinted frame, white sheet*, o arranjo mais comum entre
  os painéis de referência): a **barra lateral** (`parciais/_navegacao.html`, 228px, marca em cima, as
  seções em grupos com ícone SVG inline, a conta embaixo) e a **barra do topo** (`.barra-topo`, 48px,
  no `base.html`: a trilha "Zen Plus / tela", a ação principal e o
  seletor de tema) formam um L na cor do fundo, sem linha entre elas; a tela vive numa **folha**
  na cor do fundo (`main.folha`, borda de 1px, cantos de 16px, 8px afastada da direita e de baixo) que começa
  com o título a 24px e a frase do dia. As abas ficam na barra lateral porque são dez destinos:
  navegação no topo só cabe bem com cinco ou menos. No celular a moldura some, a folha é a tela
  e a barra lateral vira a gaveta do botão de menu.
- **As instruções de tela são pílulas** (06/11/2026, pedido: "minimalistas e chamativas"). O subtítulo de
  seção (`.sectionhead p`), a dica do organograma (`.org-dica`), o `.tip`, o `.hint` dos painéis e a
  `.ajuda` dos formulários usam **um estilo só** (bloco "A DICA" no `painel.css`): pílula com uma bolinha
  na cor de destaque e fundo tingido (`--pilula-fundo`, `--pilula-ink`, `--pilula-anel`, um por tema),
  larga só o quanto o texto pede. O texto é **uma frase, duas no máximo** — a regra do template; os
  parágrafos longos da Administração, Métricas, Arquivos, Projetos, Abas por equipe, Equipe e do novo
  grupo foram encurtados.
- **Barras de rolagem** (22/10/2026): finas (8px), arredondadas, sem setinhas, trilho
  transparente, cor dos tokens `--rolagem` / `--rolagem-forte` (um por tema), mais fortes no
  hover e **nunca escondidas** (quem usa touchpad precisa ver que rola). Brave/Chrome/Edge pelo
  `::-webkit-scrollbar` (`painel.css`); Firefox por `scrollbar-width`/`scrollbar-color` **só dentro
  de `@supports not selector(::-webkit-scrollbar)`** — no Chrome 121+ as propriedades padrão têm
  prioridade e anulariam o desenho do WebKit, então nunca as use soltas num elemento. A barra
  horizontal que aparecia na lista do chat era o `translateX` do hover empurrando o item para fora
  do contêiner (causa corrigida: o deslocamento é só do texto, e a lista tem `overflow-x:hidden`
  como cerca). O Chrome headless das fotos não desenha barras: confira no navegador.
- **O céu de estrelas** (`frontend/static/js/estrelas.js`, canvas) fica visível no login e no
  pedido de acesso (`.pagina-acesso`, `data-ceu="forte"`) **nos dois temas**. Essas páginas usam
  o fundo escuro `--ceu-fundo` e não herdam a preferência antiga de desligar o céu do painel.
  Campos e formulário continuam acompanhando Dia/Noite; a área de trabalho mantém seu fundo sólido.
  Respeita `prefers-reduced-motion` (estrelas paradas) e pausa com a aba em segundo plano.
- **O login é a mesma casa do painel** (refeito em 21/10/2026, `paginas/entrar.html`): a folha
  branca sobre o fundo, dividida em dois. À esquerda o cartão preto (`.login-capa`) com a marca e a
  frase "Da ideia ao resultado, tudo em um só lugar." a 40px em DM Sans 600, duas linhas, mais uma
  frase de apoio; à direita a caixa de entrar com os campos e o botão azul, de altura mínima
  de 44px e texto centralizado. O login continua sendo a frase, não o formulário. Segue os dois temas
  (carrega `tema.js`); usa as fontes e os tokens comuns, com fundo fixo para o céu. Sem degradê, sem vidro,
  sem brilho.
- **Quem já entrou neste navegador aparece na tela de entrar** (17/11/2026). A **parte branca**
  mostra a foto da pessoa (iniciais sem foto), o nome embaixo e **um botão só**, Entrar; o cartão preto
  continua com a frase. A conta mais recente vem escolhida, e as outras lembradas ficam em miniatura
  embaixo (`.login-pessoas`), para trocar. Navegador sem ninguém lembrado vê o campo de usuário, como
  antes. (A primeira versão punha as fotos no cartão preto, com um segundo botão Entrar; o usuário pediu
  a troca no mesmo dia.) A lista é **por navegador**: o cookie `lembradas` (`__Host-lembradas` em
  produção; HttpOnly, assinado com a `SECRET_KEY`, um ano, até seis contas; `selarLembradas`/`abrirLembradas`
  em `dominio/contas.js`, `lembrarConta`/`esquecerConta` em `web/seguranca.js`). Esse cookie sozinho só
  diz quem mostrar. A foto sai por `/contas/entrar/foto/<conta>/`, sem login, mas só para conta que está
  no cookie daquele navegador (404 para o resto); conta bloqueada ou excluída some sozinha. Com a pessoa
  escolhida a tela tem **só foto, nome e botão**: os textos de ajuda e "Pedir acesso" foram escondidos a
  pedido (17/11/2026). **Sair desta conta** (25/11/2026, pedido do usuário): embaixo do botão Entrar, um
  botão discreto (`.login-sair`, um formulário fora da caixa do React) faz o `POST /contas/entrar/esquecer/`
  (CSRF), que tira a conta salva deste navegador **e o passe de 24 horas dela**; a tela volta a pedir
  usuário e senha (ou mostra a próxima conta lembrada). Continua valendo, sem link na tela,
  `/contas/entrar/?conta=outra` (devolve o campo de usuário sem esquecer ninguém). Sem migração.
  **O passe de 24 horas** (mesmo dia, decisão do usuário): quem digitou a senha num navegador **entra
  direto, sem senha, pelas 24 horas seguintes** — o botão Entrar é um POST
  em `/contas/entrar/direto/` (`entrar_direto`, CSRF), e a caixa nem mostra o campo de senha (por isso o
  React não a assume). Passado o prazo, o campo de senha volta a aparecer entre o nome e o botão. O passe é o
  cookie `passes` (`__Host-passes`; HttpOnly, 24 h): por conta, `id:vence:assinatura`, com a assinatura
  feita sobre a conta, o vencimento e **o hash da senha atual** (`selarPasse`/`passeVale`). Por isso
  trocar a senha derruba o passe em todo navegador, conta bloqueada não entra, e entrar com o passe **não
  o renova** (as 24 horas contam da última senha digitada). **O "Sair" de dentro do sistema não apaga o passe**: num computador
  compartilhado, quem senta depois entra como a pessoa por até um dia, a menos que ela clique em
  **Sair desta conta** na tela de entrar. Cada entrada sem senha vai para o log (`[acesso] entrou sem senha, com o passe de
  24h`). A sessão de quem não sai continua durando o que durava (`diasDeSessao`). `test/contas-lembradas.test.js` cobre.
- **Sem framework de frontend nas telas do painel.** Templates e CSS; JavaScript só onde
  paga o custo. **As exceções são quatro ilhas React**: a caixa de entrar, os botões de ação, o
  palco do Mural (mosaico e esteira, 03/11/2026) e os gráficos das Métricas e da Visão geral (10/11/2026). **A caixa de entrar é React** (desde 01/10/2026): o fonte é `frontend/fonte/login.jsx` e `npm run build` gera
  `frontend/static/js/login-react.js`, que **vai para o git** — o servidor não precisa de
  React nem de esbuild (são `devDependencies`). O template continua mandando o formulário
  pronto: sem JavaScript ele funciona igual, e o envio segue sendo um POST comum. Mexeu no
  `.jsx`? Rode `npm run build`; um teste (`test/react.test.js`) acusa pacote velho. Levar
  React a outra tela é reescrevê-la (tempo real, trava de edição): não é troca de biblioteca.
  **O React vai num pacote só** (15/12/2026): `frontend/fonte/base.jsx` → `static/js/base-react.js`.
  As ilhas não embutem mais a própria cópia (eram uns 225 KB cada; hoje têm de 4 a 12 KB): o
  `construir.mjs` faz os `import ... from "react"` delas lerem de `globalThis.__zenReact`. Por
  isso **`base-react.js` precisa vir antes da ilha no template** — `test/react.test.js` confere a
  ordem e acusa ilha que voltou a embutir o React. Ilha nova: entre no `PACOTES`, no
  `knip.config.js` e carregue o pacote base antes dela.
- **A Visão geral é a única tela em Tailwind** (desde 07/10/2026), com o mesmo
  visual do resto. Fonte em `frontend/fonte/visao.css`: sem o reset (preflight), com prefixo
  `tw:` em toda classe e lendo só `_visao.html` e `visao_geral.html` — classe `tw:` em outro
  template não sai no CSS. As cores apontam para as variáveis do `painel.css` (`tw:text-estrela`,
  `tw:text-apagado`). As grades e linhas usam `tw:`; as peças compartilhadas (panel, kpi, pill,
  metricas-numero, montanha) continuam com as classes do painel. `static/css/visao.css`, carregado
  depois do Tailwind, compõe a inicial pessoal; `static/css/identidade.css` dá cores por área,
  hierarquia, bordas e estados aos cartões de todo o sistema, nos temas Dia e Noite.
  `npm run build` gera `static/css/visao-tailwind.css`, que **vai para o git** (Tailwind é
  `devDependency`), e `test/tailwind.test.js` acusa arquivo velho. Só a Visão geral o carrega
  (`{% block estilos %}` do `base.html`). Levar a outra tela = acrescentar o `@source` dela.
- **Os botões de adicionar, editar e excluir também são React** (desde 05/10/2026), do mesmo jeito da caixa de entrar: "ilhas", não telas. O servidor monta todos
  pelo macro `acao` (`templates/parciais/_acoes.html`) — botão novo dessas três coisas é
  sempre por ele, nunca `<a class="btn">` à mão — e o que ele gera funciona sem JavaScript
  (link, ou formulário de POST; excluir cai na página de confirmação). O
  `frontend/fonte/acoes.jsx` (→ `static/js/acoes-react.js`, carregado em toda tela logada)
  assume cada `data-acao`: ícone por tipo, excluir sempre em vermelho, "Abrindo…" que não deixa
  clicar duas vezes, e a **janela de confirmação** (`<dialog>`) para excluir e sair — com o que
  some, Cancelar em foco e, no quadro, o nome digitado para liberar. É a única janela por cima
  da tela: formulário continua em página própria. Confirmar é o mesmo POST da página de
  confirmação. Um `MutationObserver` monta os botões que o tempo real traz; com a janela
  aberta, o bloco de onde ela saiu fica `data-segurar`. O pacote tem ~70 KB comprimido.
- **Os gráficos são interativos, em React** (10/11/2026, pedido: "dashboards interativos, montanha e
  pizza", com o cartão que sobe no mouse como referência). O servidor continua fazendo a conta e o
  desenho (`backend/web/graficos.js`: `montanha` e, novo, `pizza`; macros `parciais/_montanha.html` e
  `parciais/_pizza.html`), e sem JavaScript tudo aparece, com a tabela "Ver os números". A ilha
  `frontend/fonte/graficos.jsx` (→ `static/js/graficos-react.js`, só nas Métricas e na Visão geral; o
  antigo `static/js/graficos.js` saiu do `base.html`) assume o miolo de cada gráfico:
  - **montanha**: a linha se desenha da esquerda na primeira vez, a mira segue o mouse (ou ← → Home End)
    com a caixinha do valor, e número novo do tempo real faz a linha escorregar do desenho velho para o novo;
  - **pizza (rosca)**: as fatias se abrem do meio-dia, a fatia em foco salta e o miolo mostra nome, parte e
    valor; **clicar num nome da legenda tira a parte da conta** (as porcentagens se refazem; sempre sobra uma).
    Regras em `pizza()`: só partes de um todo, da maior para a menor, no máximo cinco cores
    (`--serie-1..5`, uma escala por tema, ordem conferida para daltonismo) e o resto em "Outros"
    (`--serie-outros`, cinza, sempre por último); a legenda sempre traz nome, valor e porcentagem;
  - **números** (`.metricas-numero b`, `.chcard dd`, `.kpi .v`, destaque da montanha) contam até o valor;
    com número novo, do velho para o novo. Nomes e tempos ("1h05") ficam como estão.
  Os cartões de número (`.metricas-numero`, `.chcard`) sobem 4px no mouse e podem levar um ícone no canto
  (`.metricas-numero-icone`, com o macro `icone`). O tempo real troca o bloco inteiro: a ilha desmonta em
  `vivo:antes`, guarda o que estava na tela por chave (`data-chave`) e remonta em `vivo:depois`; a
  animação de entrada é uma vez por gráfico na visita. `prefers-reduced-motion`: tudo aparece pronto.
  Onde há pizza: CRM ("De onde vieram" por origem e "Quem vendeu quanto" por atendente), Conversas
  ("Por canal" e a origem dos contatos novos) e Anúncios ("Onde foi o investimento" e "De onde vieram os
  leads", só canais com número do mês mais recente, `pizzasDosCanais`). Pacote ~73 KB comprimido.
- **Métricas tem um seletor de integrações** (Todas, RD Station e cada plataforma de
  `CANAL_DA_INTEGRACAO`). A escolha vai na URL (`?fonte=`), a tela traz sempre todas as
  seções e o atributo `data-fonte-ativa` decide qual aparece; `static/js/metricas.js` só
  anima a troca. Plataforma nova na coleta = uma regra a mais no bloco do seletor em
  `area-trabalho.css`. O **RD Station** abre uma segunda escolha (07/10/2026): Marketing
  (`?fonte=rd_marketing`), Conversas (`rd_conversas`) e Comercial (`rd_crm`, o CRM — o
  endereço antigo continua valendo). Ela é uma seção do próprio palco (`.seletor-rd`), então só
  aparece com um deles escolhido; o item de cima leva `data-grupo` e fica aceso nos três.
- **O RD Conversas** (`RD_CONVERSAS_TOKEN`, Bearer, `api.tallos.com.br`; a chave da Zen entrou no `.env`
  local em 06/11/2026 — no Render vai em Environment) não tem lista de setores:
  eles saem da ficha de cada atendente (`/v1/employees/{id}`), e a busca pede o resumo de
  atendimentos de cada setor e de cada atendente. Mesmas regras do funil do CRM (só com as
  Métricas abertas, 5 minutos, piso de 30 s, só na memória); a equipe é relida de hora em hora.
  Avaliação, chatbot e origem dos contatos podem faltar no plano: sem eles, o resto chega.
  **`/v2/employees` responde um array puro com `_id`** (conferido com a chave em 06/11/2026); o código
  lia `r.employees[].id` e por isso setores e atendentes vinham vazios — `lerEquipe` aceita os dois.
  **Todas as métricas** (06/11/2026): a API de análise tem só quatro endpoints (resumo, nota média,
  retenção do chatbot e origem dos contatos), todos já na tela; o que faltava vem do **relatório v4**
  (`/v4/reports`, uma linha por conversa, 50 por página, `type=operators|chatbots|rejecteds`):
  `lerRelatorio` pagina até o teto (`RELATORIO_MAX_PAGINAS`) e `agregarRelatorio` **só soma** — canal,
  tabulação de encerramento (`nomeDaTabulacao` humaniza `comercial__leed_parou`), abertas/encerradas,
  transferidas, mensagens enviadas/recebidas, conversas só com chatbot e recusadas; o nome do cliente que
  vem na linha é descartado na soma e nada dela fica na memória. O bloco "O mês em detalhes" da tela some
  quando o plano não tem o v4 (`talvez`). O "Atendimentos no mês" do resumo é o número de conversas
  **encerradas**; o relatório mostra também as ainda abertas. A tabela de atendentes ganhou a espera média.
  `tmeOut` do resumo não é mostrado: a documentação não diz o que é.
  Não entra na Visão geral (seria mais uma ida à API cada vez que alguém a abre).
- **O RD Marketing** lê com um **aplicativo privado** da RD App Store (`RD_CLIENT_ID`,
  `RD_CLIENT_SECRET`, `RD_REFRESH_TOKEN`); o refresh token sai de `node backend/cli.js
  rd-marketing-token`, com a URL de callback do app exatamente `http://localhost:8765/rd` (o RD
  compara o endereço inteiro, por isso a porta é fixa). A **chave de API** do RD Marketing não
  serve: ela só envia conversões, e os relatórios respondem 401 a ela (conferido em 07/10/2026).
  O access token (24 h) fica só na memória. Mesmas regras de busca do CRM; não lê contato nenhum.
  **Limites do plano da Zen** (07/10/2026): o funil (`/platform/analytics/funnel`) responde 401
  FORBIDDEN mesmo com acesso válido, e nenhum relatório aceita período que comece mais de 45 dias
  atrás. A documentação diz que a API de Análise inteira é só dos planos **Pro e Advanced**. Por
  isso a seção é só do mês atual e o funil é opcional (`seOPlanoDeixar`): com o Pro, aparecem
  sozinhos os números e os gráficos por dia da "Análise de Canais" (visitas, conversões,
  oportunidades, vendas); sem ele, a tela diz que falta o plano. O "Conversões" do funil é o
  `contacts_count`; o relatório de ativos só conta páginas feitas no próprio RD.
- **A aba YouTube das Métricas** (`?fonte=youtube`, bloco `parciais/_youtube.html`) é a única
  seção com cor de marca: preto e vermelho do YouTube (05/10/2026),
  só dentro de `.metricas-secao.youtube`. Os números saem de `backend/integracoes/youtube_canal.js`,
  na memória e com as mesmas regras do funil do CRM (só com as Métricas abertas, 5 minutos,
  piso de 30 s). Com chave de API só se lê o que é público, então o "mês a mês" é dos vídeos
  **publicados** em cada mês; visualização por dia pede o YouTube Analytics (OAuth do dono).
  `YOUTUBE_CHANNEL_ID` aceita o ID, o @ ou o endereço do canal.
- **Quem aparece na tabela de atendentes do CRM** sai de duas listas opcionais no `.env`
  (`RD_CRM_ATENDENTES_FORA` e `RD_CRM_ATENDENTES_SEMPRE`, nomes como estão no CRM). Quem
  fica de fora some só da tabela e do "quem mais vendeu": os totais do funil não mudam.
- **A Visão geral acompanha o uso de cada conta** (22/10/2026, migração `0019_visao_pessoal`).
  `dominio/visao-pessoal.js` ordena as áreas por preferência explícita, urgência, trabalho existente
  e frequência recente; o perfil desempata. A preferência fica em `core_preferenciavisao` e pode
  ser alterada em **Personalizar → O que vem primeiro?**, com POST, login e CSRF. No automático,
  um prazo vencido pesa mais que a frequência; acessos de mais de 30 dias deixam de pesar.
  `core_usosecao` guarda só conta, área, contador (até 100) e último acesso: um incremento a cada
  meia hora por área; sem histórico de URLs ou títulos. `paginaOuBloco` só registra páginas GET
  bem-sucedidas, nunca blocos SSE, erros, anônimos ou a própria inicial. Áreas vazias ficam fora
  de **Seu dia**, disponíveis no seletor; uma conta nova vê um convite para criar seu quadro.
  A página mostra saudação, agenda e atalhos relevantes, com `data-ordem` (sem estilos inline).
  Os alcances continuam sendo os de cada área: agenda da conta, quadros próprios/compartilhados,
  cartões recebidos no chat, trabalhos visíveis, mural da conta e projetos públicos do Zen Plus.
  Cada seção só entra para quem vê a aba correspondente; escolher uma prioridade não libera
  abas. Com Métricas bloqueadas, a inicial não consulta o CRM nem revela seus números.
- **A Visão geral junta tudo** (as demandas dos quadros de quem olha, vendas do CRM, anúncios, agenda e projetos) com
  o mesmo seletor (`?ver=`) e as mesmas peças das Métricas; os números integrados das duas
  telas saem de `backend/web/visoes/numeros.js`. Abri-la pede o funil do CRM (só contagens),
  mas **não** dispara a coleta das plataformas de anúncio: isso continua sendo só da tela de
  Métricas. Número novo publicado em `canais` também avisa `visao` (`backend/iniciar.js`).
- **Não existe mais a aba Canais** (01/10/2026): ela foi para dentro das Métricas — o botão
  "Atualizar agora", o aviso de falha, o cartão do mês de cada canal e as etapas do funil.
  `/canais/` redireciona para `/metricas/`. O **assunto** de tempo real continua se chamando
  `canais`: é acompanhá-lo (ter as Métricas abertas) que faz o servidor buscar nas plataformas.
- **No celular (até 900px) as abas viram um menu lateral**, aberto pelo ☰ (`static/js/paginas.js`,
  bloco "MENU DO CELULAR" no `area-trabalho.css`). É o mesmo HTML das abas, só reposicionado;
  sem JavaScript continua a linha de abas que rola de lado.
- **Avisos de quem mexeu.** Toda gravação feita por alguém logado leva uma frase no aviso de
  tempo real ("Ana moveu “X” para Feito"), montada em `dominio/servicos.js` (nos quadros, em
  `dominio/quadros.js`); a
  tela dos **outros** a mostra num cantinho por alguns segundos (`tempo-real.js`). Quem fez não
  é avisado. O autor vem de `dominio/autor.js` (o pedido em andamento) — rota nenhuma precisa
  passá-lo. Sem Bootstrap: foi comparado e descartado em 01/10/2026 (pesava dez vezes mais).
- **Botão de adicionar fica à direita** da frase de apoio, na linha do cabeçalho da seção
  (`.sectionhead`; a classe `centro` ficou nos templates, mas hoje é o mesmo arranjo de barra).

## Cuidados

- **Privacidade de dados pessoais (25/11/2026)**: acesso usa o ID da conta autenticada na sessão,
  com participação/compartilhamento conferidos no servidor, inclusive para administração e
  superusuário. A revisão e os limites estão em `docs/seguranca-dados-pessoais.md`.
  Migração **0040_senha_inicial_provisoria**: contas novas com senha definida pela Administração
  só podem escolher sua senha pessoal (diferente da inicial) ou sair, antes de acessar dados.
  Pedidos de acesso mantêm a senha escolhida pela própria pessoa. Em 27/11/2026, por decisão
  expressa do usuário, a Administração voltou a redefinir senhas alheias; só superusuário
  redefine outro superusuário. Isso permite entrar como o titular com a senha redefinida.
  A troca da própria senha continua exigindo a senha atual. O vínculo pessoa/conta
  não pode ser removido pelo cadastro, nem substituído por formulário antigo concorrente;
  bloquear o acesso conserva a identidade. Cadastros antigos sem conta mas com agenda pessoal
  não recebem conta nova automaticamente. Logs operacionais guardam eventos e IDs, sem nomes,
  e-mails, textos, anexos, query strings ou mensagens/SQL brutos de erro. SSE revalida acesso
  antes de cada entrega; notificações também conferem o acesso atual. Arquivos desconhecidos
  ou órfãos são negados e o mapa de imagens só inclui arquivos visíveis à conta.
  **Limite:** operadores de servidor/banco/backups ainda leem o conteúdo armazenado; não há
  criptografia ponta a ponta. Senhas antigas conhecidas por terceiros precisam ser trocadas
  pelo titular; a migração não muda credenciais existentes.

- **Migrações** ficam em `backend/banco/migracoes.js`. Nunca edite uma que já rodou em algum
  lugar: acrescente uma nova no fim da lista.
- Em produção (`DEBUG=False`) o servidor liga sozinho HTTPS obrigatório (atrás do nginx,
  com `X-Forwarded-Proto`), cookie `__Host-sessao` seguro, HSTS e anti-clickjacking, e
  **não sobe** com `SECRET_KEY` vazia, curta ou de exemplo. Não desative.
- **Revisão de segurança de 11/11/2026** (skill `project-review` + auditoria de todas as rotas;
  `test/midia-acesso.test.js` e os testes acrescentados em `equipe`, `push-e-demandas` e
  `compartilhar-estruturas-chat` guardam as regras). Corrigido: (1) o cadastro genérico de pessoas
  (`/cadastro/responsavel/...`) deixava o Marketing renomear, desativar e excluir colegas e a pessoa
  do superusuário — agora é só de quem administra (`somenteAdministracao` em `cadastros.js`), e a
  pessoa ligada a um superusuário só é mexida por superusuário; (2) `/media/` confere o dono em
  toda pasta com dono (`web/midia.js`), e o ajuste de enquadramento usa a mesma regra (404 igual ao
  de arquivo inexistente, sem revelar nada); (3) projeto, arquivo, trabalho e etapa avisam o tempo
  real **sem a frase com o título** (os assuntos são globais e a frase chegava a outras equipes), e
  `projeto:`, `arquivo:` e `trabalho:` só são assinados — e a presença "editando" só conta — por
  quem vê o registro (`veORegistro` em `visoes/eventos.js`); (4) inscrição de push só para os
  serviços dos navegadores (`ehServicoDePush` em `integracoes/push.js`: FCM, Mozilla, Apple,
  Microsoft), contra o servidor ser usado para chamar endereços internos; (5) teto de 40 MB por envio
  na memória; (6) concluir uma demanda numa lista compartilhada deixa o cartão na lista. Conferido e
  sem mudança: cabeçalhos (CSP sem script inline, HSTS, frame-ancestors none, nosniff), cookie
  `__Host-` seguro, sessão trocada ao entrar, CSRF com token e origem, SQL sempre parametrizado,
  HTML escapado por padrão, `..` recusado em `/media/`, permissões de quadros, chat, agenda e
  Administração. **A conferir**: com `trust proxy = 1` (`app.js`), o IP que entra nos limites de
  tentativa é o do último proxy; confirme num log `[acesso]` do Render que aparece o IP de quem
  acessa, e não um da Cloudflare.
- **Revisão de segurança de 20/10/2026** (`test/seguranca.test.js` guarda as regras): a sessão
  de quem ainda não entrou dura 2 horas (`DURACAO_ANONIMA_MS`), não 14 dias; toda resposta
  dinâmica sai com `Cache-Control: no-store` (estáticos e artes trocam o cabeçalho);
  o HSTS vai **sem** `preload` (compromisso de anos, não entra sozinho); o limite de
  tentativas (`LimiteDeTentativas`) esquece chaves velhas, tem teto e vale também para a senha
  atual nas telas "trocar minha senha/usuário"; o scrypt usa N = 2^16 (os hashes antigos seguem
  valendo); logins, erros de senha e ações da Administração vão para o log (`[acesso]`,
  `[administracao]`), nunca com senha. No servidor, o `instalar.sh` cerca o serviço
  (`ProtectSystem=strict`, só `media/` gravável), põe `limit_req` do nginx na tela de entrar e
  liga `unattended-upgrades`. Mudou a cerca do systemd? Rode o `instalar.sh` de novo (ele
  reescreve a unit); o arquivo do nginx só é criado na primeira vez.
- **Memória e disco no Render** (22/10/2026): o plano Starter tem **512 MB de RAM** e o disco das
  artes tem **1 GB** (`render.yaml`). Os formulários com imagem ou documento passam pela memória,
  com teto de **40 MB por envio** (`TETO_DO_ENVIO_NA_MEMORIA` em `web/uploads.js`, 11/11/2026; a
  imagem acima de 8 MB é descartada enquanto chega); os anexos do chat e as galerias de demandas e
  agenda **não** (vão em fluxo para o disco). Sinais de que é hora de subir
  de plano: o serviço reiniciando com "out of memory" nos logs, ou o uso de memória passando de
  ~400 MB no painel do Render; e o disco acima de ~800 MB (vídeos de 40 MB enchem 1 GB com 25
  envios). Nesse caso: Standard (2 GB) e disco de 5–10 GB. Para vídeos maiores que 40 MB, subir
  `LIMITES_DO_CHAT.video` só depois de ter disco para isso.
- **Senha de superusuário de desenvolvimento** é fraca e existe no `db.sqlite3` local:
  trocar antes de qualquer deploy (`node backend/cli.js trocar-senha <usuario>`).
- **Integração contínua** (11/11/2026, `.github/workflows/testes.yml`, GitHub Actions): a cada push
  e pull request, o GitHub instala o projeto numa máquina limpa (Node 22, como o Render) e roda dois
  trabalhos — `npm run auditar` + `npm test` no SQLite, e `npm test` num **PostgreSQL 16 de verdade**
  (`TESTE_BANCO=pg-real`, banco descartável do próprio CI). Vermelho = algo quebrou, e o GitHub avisa
  por e-mail. O Render publica a cada push mesmo com o CI vermelho, a menos que em Settings →
  Auto-Deploy esteja escolhido "After CI Checks Pass". O sinal fica em
  https://github.com/devstationrj/central-zen/actions.
- **Testes de PostgreSQL** têm dois modos. `TESTE_BANCO=pg` usa o `pg-mem`, um
  simulador: ele não tem o escape de `LIKE`, não desfaz `ROLLBACK`, perde microssegundos
  e aceita o caractere nulo em texto (o PostgreSQL recusa). `npm run test:pg` roda a
  suíte inteira num PostgreSQL de verdade (`TESTE_BANCO=pg-real` e
  `TESTE_DATABASE_URL` no `.env.teste`, fora do git), um esquema descartável por
  arquivo de teste. Rode `npm run test:pg` antes de cada deploy.
- Dados de leads em servidor fora do Brasil são transferência internacional sob a
  LGPD. Por isso o servidor fica no Brasil: não mude o painel, o banco ou os backups
  para fora do país sem rever isso — em especial quando a central encostar no funil
  de vendas.
