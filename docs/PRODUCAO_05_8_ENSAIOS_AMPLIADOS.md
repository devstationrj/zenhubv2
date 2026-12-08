# Ensaios ampliados — 05.8
Branch auxiliar pre-hml-ensaios-05-8, derivada de 4957939f19869bc392ec15295c1b4749195a0abe. Apenas workflow, teste e documentação; nenhum arquivo do produto modificado. Mantém as validações da RC2 sem cancelamento. Não é nova release nem aprovação de produção.

## Evidências da base RC2 (4957939)
- Lockfiles versionados, npm ci e auditoria das três raízes aprovados, zero vulnerabilidades reportadas.
- Carga de 80 contas comuns: 560 navegações, 63 redirects esperados, 623 requisições, zero erros, 30,534s; p50 466,24 ms, p95 664,83 ms, p99 866,47 ms; RSS 370→469 MiB, heap 63→68 MiB (pico 109). Sem prova de ausência de vazamento.
- Reuniões HTTP: 4 salas, 24 presenças, 480 polls; zero erros, p95 18,70/19,18 ms, payload incremental 75% menor, salas e recursos lógicos liberados. Sem áudio/vídeo.
- SQLite 912/913, um skip e zero falhas; ensaio corporativo e auditoria aprovados.
- Chromium 10 testes normais e 1 teste raster (skip opt-in na primeira execução), todos aprovados. PDF raster 103152535 bytes, 1000 páginas, importação/publicação 446ms, recepção inicial 1142ms, cache/publicação 71ms e recepção 980ms, salto/publicação 93ms e recepção 983ms. Testes isolados, não garantia de rede real.
- PostgreSQL e smokes Firefox/WebKit ainda pendentes na consulta. Links: runs 48098807418, 48098807692, 48098807444.

## Complementos
PDF raster 250 e 500 MiB aproximados; artefatos de tempos separados. Auditoria visual com 17 telas/rotas, 3 larguras (1920,390,320), dois temas e cinco perfis fictícios; coleta de overflow de documento, contagem de landmarks main e controles sem nome heurístico. Capturas em 1920/390. Relatório de DOM não equivale a revisão manual ou certificação WCAG; overflow e nomes devem ser revisados individualmente, não suprimidos. Navegação inválida, exceções JS e telas não visitadas falham o teste. O template base tem branches condicionais mutuamente exclusivas para main; não há duplicação comprovada apenas pela busca textual. Aferir DOM renderizado.
Carga adicional 80 contas por 120s. O ensaio de duas horas permanece local e requer máquina disponível. Nenhuma ativação de provedor, serviço pago ou alteração no Render. Uso dos runners já existentes, sujeito às cotas GitHub. Não publicar dados reais.

## 05.8.7 — refinamento estrutural (rodada de 08/12/2026)
- Auditoria anterior: 102 estados, 18 ocorrências de overflow nos dois temas, sem erro JS ou main duplicado. A origem em Chamados e Trabalho é o dimensionamento intrínseco do grid e das abas/tabelas; na agenda, o seletor de modos.
- Controles sinalizados em Visão geral e Chat tinham texto, mas estavam em details fechados; a heurística baseada apenas em geometria era insuficiente. Agora exclui conteúdo fechado e inspeciona controles com o menu aberto, restaurando seu estado.
- Trabalho e Chamados: grid com faixa minmax(0,1fr), regiões de tabela contidas e roláveis, abas lineares com estado ativo e foco, redução de adornos nos painéis/cartões, hierarquia tipográfica e espaçamento coerentes. Agenda: seletor com três colunas flexíveis e rótulos textuais, sem glifos redundantes.
- Escopo deliberadamente restrito; não oculta overflow do documento, não altera permissões, rotas, mídia ou lógica do produto. Teste ampliado para 170 combinações (320/390/768/1440/1920, ambos temas). Gate estrito passa a bloquear overflow, landmarks incorretos e nomes ausentes. Capturas mantidas em 390 e 1920.
- Diretriz de design: ações primárias inequívocas; navegação secundária discreta; cor semântica para estado, não decoração; tabelas sem perda de dados; consistência de foco e densidade. Não declarar conformidade WCAG nem aprovação visual humana sem revisão.
- Resultado da nova rodada pendente no momento do commit. Manter Render estável e RC principal intactos até integração revisada.

## 05.8.7 A–G — consolidação do produto
- A: 170 estados, zero overflow, main duplicado, controles sem nome ou falhas de navegação (run 48114258832). SQLite/PostgreSQL aprovados (48114258981).
- B: tokens compartilhados de espaçamento, tamanho de texto, altura de controle, foco e movimento, aproveitando as cores semânticas existentes; sem criar um segundo tema.
- C: ações textuais inequívocas, estados de foco e selecionado uniformes, limpar busca com nome acessível; preservar ícones e menus funcionais existentes, sem substituir todos indiscriminadamente.
- D: formulários e filtros operacionais com alinhamento e tipografia consistentes, cabeçalhos de tabela com scope, feedback de resultados sem anúncios redundantes; botão limpar restaura lista e foco. Não muda autorização nem consulta servidor.
- E: skeleton apenas durante requisição real do drawer, aria-busy na região e remoção inclusive em erro/cancelamento; estado vazio sem bordas decorativas, preferência por movimento reduzido; corrige confirmação de salvamento que poderia aparecer após recarga falhar.
- F: estados de ferramenta e foco de Presenter e quadro alinhados ao tema de reunião. Sem modificar coordenadas do canvas, mídia, geometria ou importação. CI E2E integral e smokes Firefox/WebKit habilitados nesta branch para esta revisão.
- G: gate de 170 estados, mais interações de busca e drawer; teste verifica limpeza de busca, retorno de foco, skeleton e aria-busy. Capturas existentes continuam disponíveis. Resultado do novo commit ainda a confirmar; inspeção humana, zoom real, leitor de tela e teste de dispositivos físicos permanecem pendentes.
- Não é reescrita do design system nem redesign completo de todos os módulos. Mantém estabilidade e consistência; não há deploy, contratação nem tag.

## Refinamento do chat — 05.8.7-C/F
- Chat principal: lista mais legível, superfícies discretas, mensagens próprias com contraste semântico, ações de busca e anexos em SVG com rótulo acessível, compositor preservado e cabeçalho compacto no mobile. Atalho flutuante oculto apenas quando o chat completo está aberto para não cobrir o compositor.
- Chat rápido: painel compacto desktop e tela inteira até 700px, viewport visual via visualViewport com fallback, áreas internas flexíveis e rolagem somente da lista/mensagens, campo de composição de 16px e alvos de toque de 44px no mobile. Cabeçalho fixo e ações de retorno/expandir/fechar; remoção do cabeçalho repetido no fragmento.
- Foco retorna ao atalho ao fechar e à lista ao voltar. Corrige fechamento involuntário quando um botão é removido durante o clique (composedPath). Envio e atualização mantêm rotas e permissões existentes; preserva texto quando falha, evita escrever status de uma conversa antiga na nova.
- Teste Chromium de abertura real, navegação, composição sem enviar dados, 390/320 e viewport curta de 400px, retorno e fechamento. Simulação de viewport não equivale a teclado físico Android/iOS. Revisão manual e resultado de CI do commit pendentes. Nenhuma alteração no Render ou contratação.

- Ajuste de navegação: o atalho de chat rápido deixa de ser renderizado quando o item Chat está ativo, incluindo páginas internas com aba chat. Reuniões e materiais de reunião permanecem distintos, conforme a navegação existente. O CSS de proteção permanece. Gate verifica ausência no DOM do Chat e presença em Visão geral e Reuniões. Sem alteração de permissões, chamadas ou Render.
