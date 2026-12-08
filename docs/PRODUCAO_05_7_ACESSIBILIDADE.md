# 05.7.1–05.7.2 — Acessibilidade e navegação por teclado (primeira rodada)

## Evidências anteriores
Commit 3163f60: 908/909 SQLite, 908/909 PostgreSQL, 8/8 Chromium; zero falhas, dois skips. PDF sintético (134151 bytes, 1000 páginas): importação/publicação 212 ms, página em cache 47 ms, recebimento visível 950 ms, salto para última 60 ms, recebimento 983 ms. Benchmark HTTP loopback: 120 polls, 12 presenças, p95 completo 15,14 ms/incremental 9,31 ms, redução de payload mediano 75,01%, zero consultas decorativas, recursos lógicos liberados. Não é teste de 500 MiB nem de rede corporativa.

## Alterações
Estados iniciais aria-pressed para controles, regiões identificadas e aria-expanded no quadro/apresentação, foco visível em controles e teclado nos dois temas, alvos mínimos de 24px nos controles selecionados, identificação de fixação de câmera, anúncio da mudança de página somente quando o número muda. Diálogos nativos preservam Escape; abertura remota de apresentação não rouba foco deliberadamente; fechamento manual de palco devolve foco ao controle; saída devolve foco ao botão de entrada quando estava na reunião. Teste E2E de teclado, estados, temas e saída.

## Limites da auditoria
Revisão parcial dos critérios WCAG 2.2 AA de foco/teclado/nome-estado/área de alvo; não é declaração de conformidade. Ainda faltam contraste computado em todos os estados, inspeção da árvore acessível, leitores de tela NVDA/VoiceOver, zoom e reflow completos, alternativas à interação gráfica do quadro, legendas de mídia e testes Firefox/WebKit. Não há novos serviços, nem deploy no ambiente estável. Nova validação CI pendente. PDF integral, resolução e limites permanecem intactos.

## 05.7.3–05.7.4 — consistência e responsividade

CI de 8ba31e1: Chromium 8/9; único erro em foco do palco vazio (data-slide estava oculto). Correção de produto: focar Adicionar conteúdo ou título da mensagem vazia para participante; teste atualizado para comportamento esperado, não simplesmente removido. PDF sintético e benchmark aprovados novamente (publicação cache 33 ms, recepção 655 ms, salto 73 ms/987 ms). Banco ainda em execução na consulta inicial.

Melhorias: botão de fixar câmera visível em dispositivos sem hover e quando fixado; reforço do contraste de borda do salto de página; menu secundário contido em telas de até 480px; barra do Presenter quebra linhas sem remover ferramentas; redução de movimento nos painéis e placeholders. Sem alteração de resolução, leitura integral, componentes principais ou permissões. Teste estático de 12 pares de tokens por tema (24 combinações) com limiares 4,5:1 para texto e 3:1 para componentes. Não cobre todos os fundos, sobreposições, estados e elementos renderizados.

Smoke Chromium: 320/390/768/1440 CSS px, dois temas, menu, controles, toque e movimento reduzido. Firefox/WebKit: opção manual no workflow existente, somente teste de interface (sem exigir dispositivos falsos ou transmissão de mídia); execução depende de instalação do navegador e disponibilidade de CI. Não ativa automaticamente os dois jobs adicionais em pushes. Não é homologação Safari/iOS, Chrome/Edge/Firefox reais de usuários, nem teste de mídia; leitores de tela e zoom/reflow completos pendentes. Sem deploy ou serviços contratados.

Correções complementares: SQLite de 8ba31e1 907/909, uma falha na guarda estática que exigia a limpeza de apresentacaoOcupada e iceRelays no início da função. Ordem original restaurada sem eliminar a recuperação de foco. Workflow de 31764f7 falhou antes de criar jobs; corrigido escalar YAML do comando com dois-pontos e espaço. O cálculo direto dos tokens encontrou contraste 2,71:1 para borda/hover no escuro; borda escura reforçada para #899aa2. Novo CI necessário. Não foram disparados jobs extras nem alterado o Render.

## Revalidação solicitada
Commit 1e5093a: SQLite e auditoria aprovados; PostgreSQL em execução na consulta; Chromium 9/10. Smoke responsivo aprovado nos quatro tamanhos/temas. Única falha: helper requestFor lia response.text() incondicionalmente, inclusive HTTP 204 em sair, causando erro de protocolo do Chromium. Corrigido para ler corpo apenas em erro HTTP, mantendo as asserções de sucesso, retorno ao prejoin, foco no botão de entrada e ausência de erros JS. O CI adicional Firefox/WebKit é opt-in por dispatch ou marcador [validar-navegadores] no commit da branch de preparação, usado nesta rodada para executar os smokes já preparados, sem ativação em pushes comuns. Não é homologação de mídia nesses navegadores. Nenhum deploy/contratação. Resultados a confirmar no CI do commit de correção.

## Validação multibrowser — d2e8973
SQLite 909/910, PostgreSQL 909/910, Chromium 10/10, WebKit 1/1 aprovados. Firefox 0/1: timeout de 20 s aguardando resposta de entrada, sem causa de produto comprovada no log. Nova tentativa com aba em primeiro plano e espera explícita por handler instalado, visibilidade e enumeração concluída antes do clique; diagnóstico em caso de falha (estado do botão, preparação e erros JS). Sem aumentar o timeout HTTP, dispensar entrada real ou remover asserções. A causa é hipótese; validação do novo commit necessária. Nenhum deploy.
