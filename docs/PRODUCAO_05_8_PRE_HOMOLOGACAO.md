# 05.8 — Pré-homologação empresarial sem contratação

## Baseline e separação
RC1 em prep-producao-05-1 (1ce7b77): SQLite 911/912, PostgreSQL 911/912, Chromium 10/10 e WebKit 1/1 aprovados; Firefox ainda em instalação na última consulta. Preservada a branch para não cancelar a validação. A nova branch pre-homologacao-05-8 recebe a versão 1.0.0-rc.2 em preparação. Não é release publicada. Render estável https://central-zen-ux-ui.onrender.com (7d434e7) não alterado.

## Execução e evidências
| Fase | Entrega nesta rodada | O que falta |
|---|---|---|
| 05.8.1 | Workflow resolve lockfiles de infra/presentations e infra/meetings via npm, artefato e auditoria de alta/crítica; auditoria de código existente | Incorporar locks autênticos após resultado e migrar instalações para npm ci; tratar achados; não inventar lockfile |
| 05.8.2 | Falhas de encerramento de mídia passam a ser auditadas inclusive em retornos 503 e caminhos de descarte; teste mock preserva sala se encerramento falhar | CI, revisão manual e revogação/token no provedor real; revisão independente |
| 05.8.3 | Fixture raster de 1000 páginas próxima de 100 MiB no Chromium; opção 250/500 MiB ou arquivo real local; mede importação, cache, salto e recepção | CI, arquivos reais complexos 500 MiB, Office reais |
| 05.8.4 | Carga HTTP de 80 contas comuns por 30s, rotas de operação, coleta de latência/CPU/RSS; 4 salas x 6 presenças x 20 polls (480) | Executar 2h em máquina local; redes e mídia reais; não confundir HTTP com videoconferência |
| 05.8.5 | CI usa PostgreSQL 16 descartável, migração e dados demo, pg_dump/pg_restore autenticados por envelope AES-GCM de ensaio, contagens e hashes, anexo sintético separado e teste de adulteração; SQLite cifrado já coberto | CI; backup operacional de anexos, política, offsite, restore completo em produção; não usar script de ensaio como ferramenta de backup |
| 05.8.6 | Reexecução Chromium/Firefox/WebKit e smokes existentes (320/390/768/1440, ambos temas) | Edge, Safari, iOS, Android e telas físicas/zoom/NVDA/VoiceOver |
| 05.8.7 | Roteiro visual de plataforma inteira, sem alteração estética às cegas | Inspeção humana e ajustes após resultados |
| 05.8.8 | Branch isolada; instruções para demo local com dados fictícios; senhas admin separadas opcionais no script demo | Executar na máquina do responsável; sem novo serviço Render |
| 05.8.9 | Teste end-to-end HTTP com seed corporativa, 50 demandas, chamado suporte/solicitante e permissões dos perfis, Insights e Monitoramento | CI e ensaio humano |
| 05.8.10 | Changelog, guia e registro dos portões | CI verde no SHA, lockfiles, correções, aceite; tag apenas após validação completa |

## Guia de execução local (Windows PowerShell, clone separado)
Não executar em repositório com alterações não salvas ou banco real. Node >=24.7; Git; nenhuma credencial de integrações.
```powershell
git clone --branch pre-homologacao-05-8 https://github.com/masamune4k/zenhub.git zenhub-pre-hml
cd zenhub-pre-hml
npm ci --no-audit --no-fund
$env:DEBUG="True"
$env:HOST="127.0.0.1"
$env:DATABASE_URL="sqlite:///demo-corporativa.sqlite3"
$env:DEMO_PASSWORD=[Net.NetworkCredential]::new("",(Read-Host "Senha fictícia forte" -AsSecureString)).Password
$env:DEMO_ADMIN_PASSWORD=[Net.NetworkCredential]::new("",(Read-Host "Senha fictícia administrativa forte" -AsSecureString)).Password
npm run demo:corporativa
Remove-Item Env:DEMO_PASSWORD,Env:DEMO_ADMIN_PASSWORD
npm run demo:servir
```
Acessar http://127.0.0.1:8000. Dados fictícios; sem .env de produção. Não abrir porta pública. Contas demo.marketing, demo.financeiro, demo.suporte, demo.diretoria, demo.dev e demo.admin. Senhas administrativas distintas. O seed é somente para clone novo. Durante ensaio usar apenas dados sintéticos. Desligar com Ctrl+C.

### Carga longa (terminal separado, clone de teste)
```powershell
node e2e/pre-hml-carga.mjs --users=80 --seconds=7200
npm run meet:benchmark -- --rooms=4 --participants=6 --rounds=20
```
Não executar contra URL real: script cria aplicação local com SQLite em memória, sem mídia. Não configurar TESTE_BANCO/TESTE_DATABASE_URL. Observar p95/p99, erros e tendência RSS/heap; não afirmar ausência de vazamentos apenas com 30s.

### PDF grande
```powershell
npm install --prefix e2e --no-save --package-lock=false --ignore-scripts --no-audit --no-fund playwright@1.56.1
npm exec --prefix e2e -- playwright install chromium
$env:ZEN_LARGE_PDF_MIB="500"
node --test --test-timeout=300000 --test-name-pattern="05.8.3: PDF volumoso" e2e/meetings.spec.mjs
Remove-Item Env:ZEN_LARGE_PDF_MIB
```
Gerador mantém o arquivo abaixo do teto, usa imagens distintas em cada uma das 1000 páginas, sem padding. Mede tempos de publicação/recepção e cache; não representa todos os PDFs complexos. Para PDF real fictício/não confidencial de pelo menos três páginas, definir ZEN_PDF_TEST_FILE com caminho local (não publicar arquivo, não enviar a terceiros). A leitura integral e a fidelidade mantidas. Medir memória no navegador via gerenciador de tarefas. 500 MiB pode exigir RAM e disco significativos; interromper se máquina ficar instável.

## Roteiro de revisão manual e demonstração
Em 320, 390, 768, 1440, 1920 CSS px e zoom 200%: login, dashboard, organograma, chamado, demanda, agenda, arquivos, chat, reunião e monitoramento. Nos temas claro/escuro: navegação por teclado, foco visível, contrastes de estados, menu, feedback de carregamento/erro/sem dados e responsividade. Registrar tela, browser/OS e passos; não declarar WCAG completa. Verificar em dispositivos reais disponíveis sem contratar.
Ensaio: marketing abre chamado; suporte classifica, assume, resolve; marketing confirma; financeiro não vê chamado alheio; diretoria/dev acessam Insights; admin vê Monitoramento; realizar reunião P2P com 2–3 pessoas em rede de teste; importar PDF, salto, anotações, quadro, mão, saída; documentar eventual limitação de NAT. Abrir conta fictícia de cada setor para revisar escopo; não usar todos como admin.
Para diretoria mostrar fluxo; líder técnico recebe IDs de CI, arquitetura, métricas e riscos; financeiro recebe proposta anterior identificada como estimativa. Não demonstrar SFU como ativo, não afirmar 80 participantes de mídia, não usar o Render estável para mostrar recursos exclusivos da RC.

## Portões e riscos
CI de todos os jobs nesta nova branch, locks presentes e auditáveis, zero falha crítica não tratada, ensaio de demonstração local, critérios de aceite por perfil. Aprovação de serviços, mídia em escala e produção durável permanecem fora desta fase. Não provisionar, não taguear, não alterar deploy estável. Ensaio de backup no CI não é recuperação de dados reais e não prova RPO/RTO. Guia de rollback existente continua válido.

## Evidências confirmadas e correções complementares
- RC1 (1ce7b77) terminou integralmente verde: 911/912 em cada banco, Chromium 10/10, Firefox 1/1, WebKit 1/1. 1.834 aprovados, dois skips, zero falhas.
- 05.8.1: job 147590126254/run 48098233342 gerou lockfiles via npm e executou auditoria das dependências de produção: zero vulnerabilidades reportadas nas três raízes, na data da consulta. Locks recuperados do log, conferidos com manifestos, origem npm e campos de integridade, versionados. Instalação de apresentações passa a usar npm ci. Para adaptador SFU futuro, usar npm ci --prefix infra/meetings --omit=dev --no-audit --no-fund; não instalar/ativar provedor agora. Nova auditoria deve ser executada em alterações futuras. npm audit não é garantia de ausência de vulnerabilidades desconhecidas.
- 05.8.3: gerador reproduzido localmente; pdfinfo confirmou 1.000 páginas em todos os arquivos: 103152535, 259785535 e 522144535 bytes (98,4/247,8/498,0 MiB). Poppler renderizou a última página dos três sem erro. Não comprova a importação pelo Presenter; teste Chromium ainda necessário.
- 05.8.4: primeiro job 147590126565 falhou em 9/80 navegações, todos HTTP 302 do /chat/ para a conversa inicial conforme código da rota; nenhuma outra falha reportada. Teste segue somente destino local /chat/<id>/ e exige resposta final 200, contabiliza redirecionamentos; não ignora erros de autorização. Reexecução necessária.
- WebKit passou no primeiro commit RC2; restante em andamento. A nova revisão exige CI no SHA atual. Sem alteração do ambiente estável. Não há tag publicada.

## Atualização 08/12/2026 — ambiente de demonstração e 05.8.9
O serviço https://central-zen-ux-ui.onrender.com é demonstração/homologação, não produção. A branch demo-ux-ui-2.0 integrou o código de pré-homologação no commit d82ef44, deploy ativo confirmado; Testes 48119029466 e Reuniões Chromium 48119029272 aprovados; auditoria ampliada na branch auxiliar 48118002715 aprovada. As referências anteriores a Render estável são históricas. A produção oficial será outro ambiente; não ativar TURN/SFU sem aprovação.
Na etapa 05.8.9, complementar o chamado já coberto com demanda intersetorial (incluindo versão obsoleta e acesso por função), chat direto (inclusive bloqueio de leitura/marcação para terceiros e administradores) e agenda pessoal, usando dados descartáveis e os mesmos perfis da demonstração. Roteiro de aceite em docs/DEMONSTRACAO_05_8_9.md. CI da nova rodada pendente. O workflow ampliado também roda no branch da demonstração, para testar o SHA integrado. Sem tag RC2 ou aprovação de produção.
