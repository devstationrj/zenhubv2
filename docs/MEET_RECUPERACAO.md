# Zen Meetings — recuperação e chaves (04A.3)

## Regras operacionais
- Produção: PostgreSQL persistente, cópias criptografadas fora do servidor, controle de acesso mínimo e chave armazenada separadamente em cofre. Não salvar chaves no Git, logs, tickets ou junto ao dump.
- Proposta a aprovar: RPO 24 h, RTO 4 h, backup diário, retenção 7 diários/4 semanais/12 mensais, exercício mensal de restauração; validar capacidade e LGPD. Esses números são metas, não garantias.
- Backup completo inclui banco, mídia necessária, versão do código e configuração não secreta; chaves e credenciais em cofre separado. Cópias de banco contêm metadados, sessões e outros dados sensíveis não cobertos pela cifra dos originais. Criptografar o dump completo antes de armazenar/transferir.
- Render gratuito com SQLite temporário não é armazenamento durável. Não usar dados reais no piloto.

## SQLite local
Node 24 LTS. Em diretório de acesso restrito, execute:
```sh
npm run meet:backup:sqlite -- caminho/origem.sqlite3 caminho/pasta-nova
```
A API SQLite de backup captura o banco incluindo estado WAL consistente; o script não sobrescreve destino e executa quick_check. Para ensaio, use outra pasta nova e o snapshot como origem do mesmo comando. Nunca aponte o servidor de testes para o banco original. Proteja o snapshot com criptografia de backup aprovada; quick_check não prova recuperação funcional.

## PostgreSQL
Use ferramentas PostgreSQL compatíveis com a versão do servidor, conexão TLS verificada e credenciais por mecanismo seguro (PGSERVICE/PGPASSFILE com permissões restritas). Em área protegida:
```sh
pg_dump --format=custom --no-owner --no-acl --file=central-zen.dump --dbname=service=zen_backup
pg_restore --list central-zen.dump
pg_restore --exit-on-error --no-owner --no-acl --dbname=service=zen_restore_isolado central-zen.dump
```
Crie um banco vazio e isolado previamente; não use --clean nem banco de produção. Proteja o arquivo com criptografia antes de retenção/transporte. Verifique contagens, migrações, amostras de documentos fictícios, SHA-256 e disponibilidade das chaves. Não liberar acesso ao ambiente restaurado sem invalidar sessões/tokens e controlar integrações externas.

## Rotação e migração de originais
Gere cada chave aleatória localmente com Node crypto.randomBytes(32).toString("base64url"), guarde no cofre e configure MEET_FILE_KEYS_JSON (mapa id -> chave) e MEET_FILE_ACTIVE_KEY. Não compartilhe valores. Preserve chaves antigas; não derive de senha/SECRET_KEY/MFA_KEY. 
Após backup verificado, parar o serviço, apontar DATABASE_URL explicitamente ao banco autorizado, garantir migração 0060 aplicada e executar:
```sh
npm run meet:criptografia
npm run meet:criptografia -- --aplicar --confirmar=BACKUP-VERIFICADO
npm run meet:criptografia
```
Primeiro comando verifica integridade e conta pendências sem escrita. Segundo converte legados e versões com chaves antigas em transação. Terceiro deve indicar zero pendências. Testar download autorizado e recusa sem chave, manter chaves antigas enquanto existirem backups que dependam delas. Não remover a chave antiga até validar a recuperação. Backups antigos, páginas livres do SQLite e WAL podem conter versões plaintext; avaliar descarte seguro e retenção com TI.

## Critérios de aprovação
Registro de data, versão do código, tamanho/checksum do backup, sucesso de restauração em destino isolado, tempo real, checagem de permissões, integridade dos documentos e responsáveis. Em falha, não publicar, preservar origem, investigar. Não houve backup/restore de dados reais nesta entrega.

## Cópia SQLite criptografada e ensaio de recuperação (05.3)

Novo comando opt-in: `npm run meet:backup:seguro -- backup origem.sqlite3 pasta-nova` e `npm run meet:backup:seguro -- restore pasta-backup/snapshot.zenbackup pasta-restaurada-nova`. Node 24 LTS; chave aleatória de 32 bytes em base64url pela variável ZEN_BACKUP_KEY, exclusiva de backups e guardada separadamente no cofre. Não imprimir, enviar por chat, versionar ou passar a chave na linha de comando. O backup usa snapshot consistente, quick_check, AES-256-GCM e nonce aleatório; o restore autentica antes de publicar o arquivo, recusa destino existente e valida SQLite. O snapshot plaintext temporário fica em diretório restrito e é removido; isso não equivale a apagamento seguro em SSD. Não executar em produção sem política aprovada. O restore é isolado, não inicia aplicação, não invalida automaticamente sessões e não inclui arquivos de mídia externos. Antes de liberar serviço restaurado, invalidar sessões e passes (inclusive rotação de SECRET_KEY), desligar integrações, conferir arquivos e chaves, validar ACLs. O script legado backup.sh segue sem criptografia e não deve ser adotado como procedimento de produção; sua substituição e operação PostgreSQL/armazenamento externo dependem de aprovação. Não houve cópia de dados reais.

## 09.7 — Arquivos PostgreSQL e mídia
A ferramenta offline `npm run backup:arquivo -- selar arquivo pasta-nova` cifra um dump custom ou arquivo de mídia já criado. `npm run backup:arquivo -- abrir pasta-nova/arquivo.zenbackup pasta-restauracao-nova` autentica e recupera o arquivo, sem iniciar serviço nem conectar ao banco. Chave ZEN_BACKUP_KEY separada em cofre, 32 bytes base64url. Não é o formato SQLite ZENBAK01. O destino deve ser novo e restrito; arquivos incompletos não são publicados. O CI usa a ferramenta em dump sintético PostgreSQL 16, mídia fictícia, chave errada e adulteração. Não envia cópias reais para GitHub. Ver FASE_09_7_CONTINUIDADE.md para limites e procedimento corporativo.
