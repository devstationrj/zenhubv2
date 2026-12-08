# 05.7.1–05.7.2 — Acessibilidade e navegação por teclado (primeira rodada)

## Evidências anteriores
Commit 3163f60: 908/909 SQLite, 908/909 PostgreSQL, 8/8 Chromium; zero falhas, dois skips. PDF sintético (134151 bytes, 1000 páginas): importação/publicação 212 ms, página em cache 47 ms, recebimento visível 950 ms, salto para última 60 ms, recebimento 983 ms. Benchmark HTTP loopback: 120 polls, 12 presenças, p95 completo 15,14 ms/incremental 9,31 ms, redução de payload mediano 75,01%, zero consultas decorativas, recursos lógicos liberados. Não é teste de 500 MiB nem de rede corporativa.

## Alterações
Estados iniciais aria-pressed para controles, regiões identificadas e aria-expanded no quadro/apresentação, foco visível em controles e teclado nos dois temas, alvos mínimos de 24px nos controles selecionados, identificação de fixação de câmera, anúncio da mudança de página somente quando o número muda. Diálogos nativos preservam Escape; abertura remota de apresentação não rouba foco deliberadamente; fechamento manual de palco devolve foco ao controle; saída devolve foco ao botão de entrada quando estava na reunião. Teste E2E de teclado, estados, temas e saída.

## Limites da auditoria
Revisão parcial dos critérios WCAG 2.2 AA de foco/teclado/nome-estado/área de alvo; não é declaração de conformidade. Ainda faltam contraste computado em todos os estados, inspeção da árvore acessível, leitores de tela NVDA/VoiceOver, zoom e reflow completos, alternativas à interação gráfica do quadro, legendas de mídia e testes Firefox/WebKit. Não há novos serviços, nem deploy no ambiente estável. Nova validação CI pendente. PDF integral, resolução e limites permanecem intactos.
