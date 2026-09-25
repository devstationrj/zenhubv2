# Central de Marketing — Zen Seguros

Painel operacional do marketing: agenda semanal, quadro de demandas, projetos e
arquivos, métricas por canal, influenciadores, novelinhas e perfis dos diretores.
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
├── servidor.js             liga o painel (npm start)
├── cli.js                  comandos de manutenção
├── src/
│   ├── config.js           lê o .env (recusa subir em produção com a chave de exemplo)
│   ├── banco/              SQLite e PostgreSQL, esquema, migrações
│   ├── dominio/            modelos, validação, consultas, contas, permissões
│   ├── integracoes/        Meta Ads, Google Ads, YouTube, Trello + a coleta e o agendador
│   ├── tempo-real/hub.js   o canal de eventos e a presença ("fulano está editando")
│   └── web/                rotas, segurança, formulários, uploads
├── templates/              o HTML de cada tela (páginas, blocos e erros)
├── static/                 css, js e imagens
├── test/                   testes (npm test)
└── .env                    suas chaves. NUNCA vai para o git.
```

### Os arquivos que você mais vai abrir

| Quero… | Abra |
|---|---|
| criar ou mudar um campo | `src/dominio/modelos.js` + `src/banco/migracoes.js` (uma migração nova) |
| mudar que campos aparecem num formulário | `src/web/definicoes.js` |
| mudar o visual | `static/css/painel.css` e `static/css/area-trabalho.css` |
| mudar o que aparece numa tela | `templates/paginas/` e `templates/parciais/` |
| saber quem pode o quê | `src/dominio/permissoes.js` |

### Comandos

| Comando | O que faz |
|---|---|
| `npm start` / `npm run dev` | liga o painel |
| `npm run migrar` | aplica as mudanças de tabela que faltam |
| `npm run superusuario` | cria uma conta de superusuário (a senha é perguntada, não fica no histórico) |
| `node cli.js trocar-senha <usuario>` | troca a senha de uma conta |
| `npm run popular` | equipe, projetos, pastas e rotina da semana (pode repetir sem medo) |
| `npm run coletar` | busca os números nas plataformas agora |
| `node cli.js trello` | confere a chave do Trello (mostra os cards) |
| `npm test` | roda todos os testes, sem internet |

---

## Tempo real

- Duas pessoas no quadro: quem move ou cria uma demanda aparece na tela do outro em
  instantes, sem recarregar.
- Na tela de edição: se outra pessoa abrir o mesmo registro, aparece "fulano também está
  com esta tela aberta". Quando ela fecha a aba, o aviso some na hora.
- Se duas pessoas editam o mesmo registro e uma salva primeiro, a segunda **não**
  sobrescreve: a tela mostra o que ela digitou e explica o que aconteceu.
- Nos Canais, o número novo chega sozinho (veja abaixo).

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

**Quando o painel busca nas plataformas:** sozinho, enquanto alguém acompanha os Canais, e
uma vez por dia às 3h. Um número buscado há menos de 5 minutos não é buscado de novo, e
nem o botão "Atualizar agora" busca duas vezes em 30 segundos (as plataformas cobram cota
por chamada e só consolidam em horas). Ninguém olhando = nenhuma chamada.

**Número lançado à mão vence a busca automática.** Se alguém digitar (ou corrigir) o número
de um canal num mês, ele vira "manual" e a coleta não o sobrescreve. Para voltar ao
automático, apague o lançamento.

O Kwai e o 21 Live não têm API de criador — esses números continuam sendo lançados à mão.

---

## Subir no servidor (Hetzner, Ashburn)

Resumo do caminho:

1. Servidor CX23 com Ubuntu LTS, na região `ash`. Firewall liberando só 22, 80 e 443;
   login por chave SSH, senha desabilitada.
2. Node.js 22 (ou 24) e PostgreSQL instalados. `npm ci --omit=dev` na pasta do projeto.
3. No `.env` de produção: `DEBUG=False`, `SECRET_KEY` nova (48 bytes aleatórios — o
   `.env.example` mostra o comando; **o servidor não sobe** com chave curta ou de exemplo),
   `ALLOWED_HOSTS` com o domínio, `DATABASE_URL=postgres://...`, `HOST=127.0.0.1`.
4. `node cli.js migrar` e `node cli.js criar-superusuario`.
5. O painel como serviço (systemd), **um processo só**:

   ```ini
   [Service]
   WorkingDirectory=/srv/central
   ExecStart=/usr/bin/node servidor.js
   Restart=always
   User=central
   ```

6. nginx na frente, com o certificado do Let's Encrypt (`certbot`). A rota do tempo real
   precisa de duas linhas a mais — sem elas o nginx segura os avisos e a tela só
   atualiza de minuto em minuto:

   ```nginx
   location / {
       proxy_pass http://127.0.0.1:8000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
   }
   location /eventos/ {
       proxy_pass http://127.0.0.1:8000;
       proxy_set_header Host $host;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_buffering off;
       proxy_read_timeout 1h;
   }
   ```

7. Backup diário do banco (`pg_dump`) **e da pasta `media/`** (as artes das demandas — não
   dá para recriar a partir do código), guardados fora do servidor.

Com `DEBUG=False` o painel já liga sozinho HTTPS obrigatório, cookie de sessão seguro,
HSTS e proteção contra clickjacking. Não precisa lembrar de nada disso — mas também não
adianta subir com `DEBUG=True`.

---

## Avisos que valem dinheiro

- O `.env` **nunca** entra no git. O `.gitignore` já cuida disso, e o `salvar.ps1`
  confere antes de mandar. O `db.sqlite3` é só para desenvolvimento; em produção,
  PostgreSQL.
- **Troque a senha do superusuário de desenvolvimento** antes de qualquer deploy
  (`node cli.js trocar-senha <usuario>`).
- Os testes do PostgreSQL rodam num simulador (`TESTE_BANCO=pg npm test`), que tem
  limites conhecidos (está anotado nos testes o que ele não confere). Antes do primeiro
  deploy, rode o painel uma vez contra um PostgreSQL de verdade e passe pelas telas.
- Se um dia o painel precisar de mais de um servidor, a lista de "quem está com qual tela
  aberta" e as conexões de tempo real (hoje na memória de um processo) precisam ser
  compartilhadas — `src/tempo-real/hub.js` tem a nota de como.
