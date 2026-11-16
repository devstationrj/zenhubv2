# Zen Plus

O sistema de trabalho das equipes da Zen: agenda semanal, quadros de demandas e anotações (de cada conta, compartilháveis), projetos e
arquivos, métricas por canal, influenciadores e perfis dos diretores.
Tudo **em tempo real**: quando alguém muda algo, a tela dos outros muda na hora.

**Node.js (22.13 ou mais novo) + Express + Nunjucks. SQLite em desenvolvimento,
PostgreSQL em produção.**

---

## Rodar na sua máquina

No PowerShell, dentro da pasta do projeto:

```powershell
node --version                 # 22.13 ou mais novo
npm install

copy .env.example .env         # só na primeira vez; o .env de antes continua valendo
npm run migrar                 # cria/atualiza as tabelas
npm run superusuario           # a primeira conta (pergunta usuário e senha)
npm run popular                # opcional: equipe, projetos, pastas e a rotina da semana

npm run dev                    # http://127.0.0.1:8000 — reinicia sozinho ao salvar arquivo
```

Já tinha um `db.sqlite3` da versão em Django? `npm run migrar` o **adota**: as tabelas e
as contas continuam como estavam (a senha antiga continua valendo), e só se acrescentam
as tabelas novas. Nada é apagado.

Para uso normal (sem reiniciar a cada mudança): `npm start`.

---

## Como o projeto está organizado

```
central-zen/
├── backend/                o servidor (Node.js)
│   ├── servidor.js         liga o painel (npm start)
│   ├── cli.js              comandos de manutenção
│   ├── config.js           lê o .env (recusa subir em produção com a chave de exemplo)
│   ├── banco/              SQLite e PostgreSQL, esquema, migrações
│   ├── dominio/            modelos, validação, consultas, contas, permissões
│   ├── integracoes/        Meta Ads, Google Ads, YouTube, Trello + a coleta e o agendador
│   ├── tempo-real/hub.js   o canal de eventos e a presença ("fulano está editando")
│   └── web/                rotas, segurança, formulários, uploads
├── frontend/               o que o navegador recebe
│   ├── templates/          o HTML de cada tela (páginas, blocos e erros)
│   ├── static/             css, js e imagens
│   ├── react/              as ilhas React (npm run build gera static/js/*-react.js)
│   └── tailwind/           o CSS da Visão geral (npm run build gera static/css/visao-tailwind.css)
├── test/                   testes (npm test)
├── scripts/                conferências manuais e a auditoria (npm run auditar)
├── deploy/                 instalar, atualizar e fazer backup no servidor
├── docs/                   revisões e notas de apoio
├── media/                  artes enviadas pelo time (fora do git)
└── .env                    suas chaves. NUNCA vai para o git.
```

### Os arquivos que você mais vai abrir

| Quero… | Abra |
|---|---|
| criar ou mudar um campo | `backend/dominio/modelos.js` + `backend/banco/migracoes.js` (uma migração nova) |
| mudar que campos aparecem num formulário | `backend/web/definicoes.js` |
| mudar o visual | `frontend/static/css/painel.css` e `frontend/static/css/area-trabalho.css` |
| mudar o que aparece numa tela | `frontend/templates/paginas/` e `frontend/templates/parciais/` |
| saber quem pode o quê | `backend/dominio/permissoes.js` |

### Comandos

| Comando | O que faz |
|---|---|
| `npm start` / `npm run dev` | liga o painel |
| `npm run migrar` | aplica as mudanças de tabela que faltam |
| `npm run superusuario` | cria uma conta de superusuário (a senha é perguntada, não fica no histórico) |
| `node backend/cli.js trocar-senha <usuario>` | troca a senha de uma conta |
| `npm run popular` | equipe, projetos, pastas e rotina da semana (pode repetir sem medo) |
| `npm run coletar` | busca os números nas plataformas agora |
| `node backend/cli.js trello` | confere a chave do Trello (mostra os cards) |
| `npm run build` | refaz os pacotes React e o CSS Tailwind a partir das fontes em `frontend/` |
| `npm test` | roda todos os testes, sem internet |
| `npm run test:pg` | roda os mesmos testes num PostgreSQL de verdade (endereço no `.env.teste`) |
| `npm run lint` | confere nomes inexistentes, imports/variáveis sem uso e erros estáticos no backend e scripts do navegador |
| `npm run auditar` | confere o lint, arquivos/exports/dependências sem uso e a ligação do backend com templates, rotas e assets |

A auditoria só lê código e não abre o banco nem as chaves de integração. Veja o escopo,
as correções e as pendências da revisão em [docs/auditoria-codigo.md](docs/auditoria-codigo.md).

---

## Tempo real

- Duas pessoas no mesmo quadro (compartilhado): quem move ou cria um cartão aparece na
  tela do outro em instantes, sem recarregar.
- Na tela de edição: se outra pessoa abrir o mesmo registro, aparece "fulano também está
  com esta tela aberta". Quando ela fecha a aba, o aviso some na hora.
- Se duas pessoas editam o mesmo registro e uma salva primeiro, a segunda **não**
  sobrescreve: a tela mostra o que ela digitou e explica o que aconteceu.
- Nas Métricas, o número novo chega sozinho (veja abaixo).

## Quadros, perfil e importação do Trello

Em **Demandas**, crie um quadro e escolha cor, descrição e uma imagem de capa. Dentro dele,
use demandas, anotações e separadores (como MAIO/JUNHO), com texto no kanban, etiquetas,
checklist, responsável, comentários e histórico. O botão **Compartilhar no chat**, no cartão,
envia para uma pessoa com leitura ou edição apenas daquela demanda. Ela aparece automaticamente
em **Recebidas pelo chat**. As opções de leitura/edição do quadro continuam independentes.

No menu, **Meu perfil** permite editar foto, nome, área, biografia e e-mail de contato. Login e
senha têm ações próprias na mesma página. As telas acompanham os temas Dia/Noite e o celular.

Para trazer um quadro do Trello:

1. No Trello, abra o menu do quadro → **Imprimir e exportar** → **Exportar como JSON**.
2. Na Central, abra **Demandas → Trazer do Trello** e envie o `.json` (um quadro por vez, até 10 MB).
3. Confira a prévia e confirme. A importação nasce privada na sua conta; compartilhe depois.

Listas, cartões, descrições, etiquetas, prazos, checklists, comentários e arquivados presentes
no arquivo são preservados. Membros e campos personalizados também ficam registrados. Os
anexos ficam como **links para a origem**; esta etapa não copia seus arquivos binários.
O JSON original pode ser baixado pelo dono do quadro. Reenviar o mesmo quadro abre a cópia já
importada, preservando as alterações feitas na Central. [Instruções oficiais de exportação](https://support.atlassian.com/trello/docs/exporting-data-from-trello/).

QA visual com dados fictícios: `node scripts/verificar-operacional.mjs` (requer Chrome;
`CHROME_BIN` pode indicar o executável). Capturas são salvas numa pasta temporária.

---

## Ligar as integrações

Cada uma é independente: preencha as chaves no `.env`, reinicie o servidor e ela passa a
funcionar. As que estiverem em branco são simplesmente puladas. A tela **Conexões** mostra
o que está ligado e o que falta.

| Integração | O que preencher no `.env` | Onde pegar |
|---|---|---|
| Meta Ads | `META_ADS_TOKEN`, `META_ADS_ACCOUNT_ID` | Business Manager → Configurações → Usuários do sistema |
| Google Ads | `GOOGLE_ADS_CLIENT_ID`, `_CLIENT_SECRET`, `_REFRESH_TOKEN`, `_DEVELOPER_TOKEN`, `_CUSTOMER_ID` | Google Ads → Centro de API (o developer token demora dias) |
| YouTube | `YOUTUBE_API_KEY`, `YOUTUBE_CHANNEL_ID` | Google Cloud Console, com a YouTube Data API v3 habilitada |
| Trello | `TRELLO_KEY`, `TRELLO_TOKEN`, `TRELLO_BOARD_ID` | https://trello.com/power-ups/admin |

**Quando o painel busca nas plataformas:** sozinho, enquanto alguém acompanha as Métricas, e
uma vez por dia às 3h. Um número buscado há menos de 5 minutos não é buscado de novo, e
nem o botão "Atualizar agora" busca duas vezes em 30 segundos (as plataformas cobram cota
por chamada e só consolidam em horas). Ninguém olhando = nenhuma chamada.

**Número lançado à mão vence a busca automática.** Se alguém digitar (ou corrigir) o número
de um canal num mês, ele vira "manual" e a coleta não o sobrescreve. Para voltar ao
automático, apague o lançamento.

O Kwai não tem API de criador — esses números continuam sendo lançados à mão.

---

## Subir no servidor (HostGator, VPS simples, Brasil)

O servidor é um **VPS simples da HostGator** (sem cPanel) com **Ubuntu 22.04 LTS**, em
data center no Brasil — os dados ficam no país (LGPD) e o painel responde rápido para
a equipe. A HostGator **não** faz backup desse plano: o backup é nosso (passo 5).

Os scripts da pasta `deploy/` fazem o trabalho. Na primeira vez:

1. No computador: envie o código para o GitHub (`git push`).
2. No servidor, como root, baixe e rode o instalador, com o domínio do painel:

   ```bash
   curl -fsSLO https://raw.githubusercontent.com/pooscam/central-zen/master/deploy/instalar.sh
   bash instalar.sh central.suaempresa.com.br
   ```

   Se o repositório for privado, o `curl` não baixa: copie o arquivo para o servidor
   (por exemplo, `scp deploy/instalar.sh root@IP-DO-SERVIDOR:`) e rode do mesmo jeito.

   Ele instala Node 22, PostgreSQL, nginx e o firewall; cria o usuário `central`, o
   banco com senha nova e o `.env` de produção com uma `SECRET_KEY` nova; baixa o
   código (pede para cadastrar uma *deploy key* de leitura no GitHub); aplica as
   migrações; liga o painel como serviço e agenda o backup diário.
3. Aponte o domínio para o IP do servidor (registro A) e ligue o HTTPS:
   `certbot --nginx -d central.suaempresa.com.br --redirect`.
   Em produção o painel **só abre por HTTPS**.
4. Crie a primeira conta: `sudo -u central node /srv/central/backend/cli.js criar-superusuario`.
5. Backup: `deploy/backup.sh` roda todo dia às 02:30 e guarda 14 dias do banco e da
   pasta `media/` (as imagens dos cartões e da agenda — não dá para recriar a partir do código) em
   `/var/backups/central`. **Leve essas cópias para fora do servidor.**
6. Antes de liberar para a equipe, rode a suíte contra o PostgreSQL de verdade (num banco
   de teste separado): `bash /srv/central/deploy/testar-postgres.sh`.

Depois, para cada versão nova: envie para o GitHub e rode no servidor
`bash /srv/central/deploy/atualizar.sh` (faz backup, baixa, aplica migrações e reinicia).

O painel roda como **um processo só** (`systemctl status central`); o nginx aceita
envios de até 90 MB (10 imagens de 8 MB) e não segura o tempo real (`/eventos/`).

Com `DEBUG=False` o painel já liga sozinho HTTPS obrigatório, cookie de sessão seguro,
HSTS e proteção contra clickjacking. Não precisa lembrar de nada disso — mas também não
adianta subir com `DEBUG=True`.

---

## Subir no Render (alternativa, dados nos EUA)

O `render.yaml` na raiz descreve tudo: um serviço web (plano Starter), um PostgreSQL
(Basic) e um disco de 1 GB para as imagens, na região Virgínia. **O Render não tem região
no Brasil**: só use sabendo que os dados ficam fora do país (ver LGPD em "Avisos").

1. No Render: **New → Blueprint**, escolha este repositório e confirme. Ele cria o banco,
   o serviço, o disco, gera a `SECRET_KEY` e liga a `DATABASE_URL`.
2. Em **Environment** do serviço, cole as chaves das integrações que tiver (as mesmas do
   `.env.example`). As que ficarem vazias são puladas.
3. Espere o primeiro deploy (ele já aplica as migrações ao subir) e crie a primeira conta
   pelo **Shell** do serviço:
   `node backend/cli.js criar-superusuario`
4. A Equipe (pessoas, fotos, líder, biografia) cadastrada em desenvolvimento vai junto com o
   código, em `backend/banco/equipe/` (gerada por `node backend/cli.js exportar-equipe`). No
   **Shell** do serviço, `node backend/cli.js importar-equipe` grava tudo no banco e no disco.
   Pode rodar de novo: acha cada pessoa pelo nome e só põe foto em quem ainda não tem.
5. Domínio próprio: adicione em **Settings → Custom Domains** e acrescente-o em
   `ALLOWED_HOSTS` (separado por vírgula do endereço `.onrender.com`).

Cada `git push` na branch escolhida faz um deploy novo. Backup: o Render guarda cópias
diárias do banco (plano pago) e permite snapshots do disco; confira os dois antes de confiar.
O health check é `/saude/`.

---

## Avisos que valem dinheiro

- O `.env` **nunca** entra no git. O `.gitignore` já cuida disso. O `db.sqlite3` é só
  para desenvolvimento; em produção, PostgreSQL.
- **Troque a senha do superusuário de desenvolvimento** antes de qualquer deploy
  (`node backend/cli.js trocar-senha <usuario>`).
- Antes de cada deploy, rode `npm run test:pg`: a suíte inteira contra um PostgreSQL de
  verdade. O simulador (`TESTE_BANCO=pg npm test`) tem limites conhecidos, anotados nos
  testes.
- Se um dia o painel precisar de mais de um servidor, a lista de "quem está com qual tela
  aberta" e as conexões de tempo real (hoje na memória de um processo) precisam ser
  compartilhadas — `backend/tempo-real/hub.js` tem a nota de como.
