# Usuários da equipe, "online" e biografia

Criado em 02/10/2026. Vale para o **banco local** (`db.sqlite3` desta máquina). Em produção
nada disto existe ainda — ver "Produção", no fim.

## Contas criadas

Cada cartão da tela Equipe agora está ligado a uma conta de acesso. É a conta que permite
saber se a pessoa está online.

| Pessoa | Usuário | Nível | Situação |
|---|---|---|---|
| Matheus Passos (líder) | `matheus` | Editor | criada agora |
| Erichris | `erichris` | Editor | criada agora |
| Matsui | `matsui` | Editor | criada agora |
| Thais | `thais` | Editor | criada agora |
| Guilherme | `Guilherme` | Superusuário | já existia, não mexi |

- **Senhas iniciais**: estão em `docs/senhas-iniciais.local.md`, que fica **fora do git**.
  Foram sorteadas, uma por pessoa. Repasse cada uma em particular e apague o arquivo.
- **Trocar a própria senha**: em Meu perfil → Trocar senha, confirmando a senha atual.
- **Redefinir a senha de outra pessoa** (restaurado em 27/11/2026): em Administração → Pessoas e
  acessos → ⋯ → Senha. Administradores redefinem contas comuns, inclusive de administradores;
  só superusuário redefine outro superusuário. A redefinição encerra as sessões e invalida os
  passes antigos da conta. A senha nova permite entrar normalmente, sem troca obrigatória;
  quem a conhece pode entrar como o titular, conforme a decisão expressa do usuário.
  Contas novas continuam exigindo a troca da senha inicial provisória pela senha pessoal.
- **Nível**: todos entraram como Editor (criam e editam demandas, agenda e projetos, mas não
  mexem em conta de ninguém). O Matheus é líder da equipe na tela, mas **não** virou
  administrador do painel: se ele deve gerenciar contas, mude o nível dele em Administração.
- Ninguém entrou ainda com essas contas. Até entrarem, os quatro aparecem como "Offline".

## Como o "online" funciona

Em cada cartão aparece uma destas três situações:

| No cartão | O que quer dizer |
|---|---|
| ponto verde, **Online** | a conta da pessoa está com alguma tela do painel aberta agora |
| ponto vazio, **Offline**, cartão meio transparente | a pessoa tem conta, mas não está com o painel aberto |
| ponto vazio, **Sem acesso ao painel**, cartão meio transparente | a pessoa não tem conta, ou a conta está bloqueada: nunca vai aparecer online |

Passar o mouse sobre um cartão transparente devolve a nitidez. A tela se atualiza sozinha
quando alguém entra ou sai; não precisa recarregar.

### O que ele não é — para ninguém ler mais do que está ali

- **Online é "painel aberto", não "trabalhando".** Uma aba esquecida em segundo plano conta
  como online. Quem está trabalhando no Canva, no Trello ou no celular, sem o painel aberto,
  aparece offline.
- **Sair não é instantâneo em todos os casos.** Clicar em "Sair" tira a pessoa na hora.
  Fechar a aba leva uns 8 segundos (é a folga que evita o cartão piscar a cada troca de
  página). Fechar a tampa do notebook ou perder a internet pode levar alguns minutos, até o
  servidor perceber que a conexão morreu.
- **Não há histórico.** O painel não guarda horário de entrada, de saída nem "visto por
  último". Só sabe quem está com a tela aberta neste momento, e isso vive na memória do
  servidor.
- **Reiniciar o servidor zera tudo por um instante**: todos ficam offline até a tela de cada
  um reconectar sozinha, o que leva poucos segundos.
- **Todos os que entram no painel veem**, inclusive quem só lê (Diretoria).
- Vale combinar isso com o time antes de usar: é um indicador de quem está por perto no
  painel, não um controle de ponto.

## Biografia

Cada pessoa tem agora um campo **biografia** (até 400 caracteres), em branco para todos.
Para preencher: tela Equipe → clicar no cartão (ou em "Editar") → campo "biografia" → Salvar.
O texto aparece no cartão, embaixo do nome; em branco, não aparece nada. Quebra de linha é
respeitada.

Quem pode editar: Editores e Administradores, a de qualquer pessoa. Quem só lê não edita.

## Produção

- As duas mudanças de banco (foto/líder e biografia) são aplicadas sozinhas quando o servidor
  sobe com o código novo.
- **As contas, as fotos, o líder e as biografias não vão junto**: estão só no banco local.
  Em produção, crie cada pessoa em Administração (com usuário, senha inicial e nível), envie a
  foto em "Editar pessoa" e marque o líder.
- Não reaproveite em produção as senhas iniciais do arquivo local.
- O "online" depende de o painel rodar num processo só, como hoje (ver `DOCUMENTACAO.md`, "Um
  processo só").
