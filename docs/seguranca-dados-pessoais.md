# Segurança dos dados pessoais — 25/11/2026

Pedido: proteger chats, anexos e outros dados pessoais de administradores sem participação,
usando a chave da conta autenticada na sessão. Revisão do código e testes com bancos e mídias
descartáveis; não houve leitura de conversas reais nem alteração em produção.

**Atualização de 27/11/2026:** por decisão expressa do usuário, a redefinição administrativa
de senhas foi restaurada em Administração → Pessoas e acessos → ⋯ → Senha. Administradores
redefinem contas comuns, inclusive de outros administradores; só superusuário redefine outro
superusuário. A própria conta continua confirmando a senha atual. A redefinição encerra todas
as sessões e invalida passes antigos, com auditoria por evento e IDs, sem senha. A senha nova
permite entrar normalmente, sem troca obrigatória, inclusive como o titular por quem a conhece.
Contas novas mantêm a senha inicial provisória. Essa decisão substitui o bloqueio desta revisão.

## Resultado

- Administração e superusuário não substituem participação, propriedade ou compartilhamento.
- IDs enviados pela URL/formulário não substituem o ID da sessão.
- Participação em grupos privados é registrada explicitamente. Alterar uma equipe não concede
  entrada automática em grupos existentes. O convite inclui `usuario_id`: cadastrar uma conta
  em pessoa antiga sem vínculo não transfere histórico. Canais corporativos de equipe continuam seguindo a equipe.
- Revogação de acesso vale para mídia, referências, notificações e próximas entregas de SSE.
- A Administração pode redefinir senhas dentro da hierarquia de contas e entrar como o titular
  com a senha definida, conforme a decisão de 27/11. O vínculo pessoa/conta continua protegido.
- Logs operacionais usam eventos fixos e IDs, preservando a auditoria sem copiar conteúdo pessoal.

## Achados e correções

| Prioridade | Evidência no código | Impacto observado | Correção | Confiança |
|---|---|---|---|---|
| Alta | `backend/dominio/chat.js`, `grupos.js` | Administração tinha acesso a conversas de equipe e grupos sem participar, e podia apagar mensagens alheias. | ACL de participação, gestão do grupo pelo criador e exclusão de mensagem somente pelo autor; validação também nas operações do domínio. | Alta |
| Alta | `backend/dominio/grupos.js`, migração `0041` | Adicionar a própria pessoa a uma equipe concedia histórico de grupos privados ligados à equipe. | Membros atuais são materializados em `core_conversapessoa`; novas entradas exigem inclusão pelo criador. A migração preserva saídas explícitas. | Alta |
| Alta | `backend/web/visoes/administracao.js`, `dominio/pessoas.js`, `web/definicoes.js` | Redefinir senha alheia ou remover/recriar o vínculo pessoa/conta permitia assumir identidade ou herdar agenda pessoal. | Redefinição administrativa restaurada por decisão expressa em 27/11, respeitando a hierarquia de superusuários e encerrando sessões; vínculo permanente na web, conferido sob transação; cadastro genérico ignora campo de conta; legado pessoal sem vínculo não é atribuído a conta nova. | Alta |
| Alta | `backend/dominio/contas.js`, migração `0040`, `web/app.js` | Senha inicial definida pela Administração era suficiente para ler conteúdo posteriormente criado pela pessoa. | Contas novas com senha administrativa só acessam troca de senha e saída até escolherem senha pessoal diferente; sessão antiga e passe inicial não abrem o conteúdo. | Alta |
| Alta | `backend/web/visoes/eventos.js`, `web/hub.js` | Uma assinatura aberta antes da retirada de acesso continuava recebendo eventos privados. | Sessão, conta, abas e ACL são revalidadas antes de transmitir; perda de acesso encerra a conexão com aviso sem conteúdo. Cache desabilitado e fila limitada. | Alta |
| Alta | `backend/web/app.js`, `web/midia.js` | O mapa de enquadramento expunha caminhos privados; pastas desconhecidas e arquivos órfãos tinham autorização implícita. | Mapa filtrado por arquivo e conta; autorização negada por padrão para mídia sem proprietário/referência reconhecidos. | Alta |
| Alta | `backend/dominio/notificacoes.js` | Antigos comentaristas podiam receber novos títulos/comentários ou ler notificações após perder acesso. | Destinatários, lista, contagem e abertura respeitam o acesso atual. | Alta |
| Média | `backend/dominio/chat.js`, templates do chat | Referências mostravam títulos sem conferir a ACL atual; canal global revelava horários de atividade privada. | Referências indisponíveis sem acesso e nomes dos escopos pais ocultos quando privados; eventos de lista restritos a `chat:<conta>`. | Alta |
| Média | `backend/web/auditoria.js`, visões de contas/administração, `integracoes/push.js` | Logs copiavam logins, e-mails, nomes e URL/stack de erros, com risco de incluir conteúdo ou tokens. | Eventos fixos e IDs confiáveis; sem query string, mensagens brutas de erro, stack, corpo, nome de arquivo, senha ou endpoint de push. | Alta |

## Limites e próximos cuidados

1. **Infraestrutura:** conteúdo permanece legível no banco, disco e backups. Proteção contra quem
   controla esses recursos exige outro projeto de criptografia, inclusive gerenciamento de chaves
   e recuperação. O ID do usuário é uma identidade de autorização, não uma chave criptográfica.
2. **Credenciais antigas:** a migração não identifica quais senhas antigas um administrador conhece.
   Titulares dessas contas precisam escolher nova senha e encerrar outras sessões pelo fluxo existente.
3. **Compartilhamento corporativo:** geral é público para contas logadas; canais de equipe,
   Arquivos e Projetos corporativos mantêm o alcance documentado. Dados pessoais devem ficar em
   conversas diretas/grupos privados, quadros privados ou agenda pessoal.
4. **Navegador compartilhado:** o passe de 24 horas existente continua após o logout, por decisão
   anterior do produto. A opção “Sair desta conta” da tela de entrada remove a conta lembrada e o
   passe daquele navegador. Isso não protege um aparelho ou uma sessão já comprometidos.
5. **Dados já recebidos:** retirar acesso bloqueia novas leituras; não apaga cópias que um
   participante autorizado já tenha baixado, recebido por push ou fotografado.
6. **Publicação:** alterações e migrações aguardam o fluxo de deploy. Nenhum banco real foi migrado
   nesta revisão. Ao iniciar a versão publicada, `0040` e `0041` são aplicadas pelo fluxo normal.

## Validação

Testes de regressão principais: `chat-privacidade.test.js`, `privacidade-contas.test.js`,
`privacidade-eventos.test.js`, `senha-provisoria.test.js` e `midia-acesso.test.js`.
Cobrem administradores/superusuários externos, IDs forjados, vínculos antigos, mídia privada,
perda de acesso, logs sem conteúdo e obrigatoriedade de senha pessoal.

Resultado: **727 testes passaram na suíte completa SQLite**, além de build e `npm run auditar`
(ESLint, Knip e auditoria de recursos/rotas). **89 cenários distintos** foram validados nas
áreas afetadas com PostgreSQL simulado. O teste de migração/idempotência encontrou uma
limitação do pg-mem com `CREATE TABLE IF NOT EXISTS` em tabela existente; a fixture foi
ajustada para permitir essa sintaxe, e o arquivo passou novamente com 8/8 testes.

PostgreSQL real não foi exercitado nesta revisão; continua sendo uma verificação necessária
do CI antes da publicação. O registro de retomada está em `RETOMAR.md`.
