# Design system ZenHub — linguagem institucional
Data: 08/12/2026. Escopo: portal e reuniões (inclui convidados), claro e escuro. Direção de design proposta para Zen Seguros, não um manual de marca oficial. Nenhum logo, imagem, filtro de marca ou arquivo de identidade gráfica alterado.

| Papel | Claro | Escuro |
|---|---|---|
| Fundo | #f3f5f7 | #171b22 |
| Superfície | #ffffff | #202630 |
| Superfície secundária | #f1f4f8 | #272f3b |
| Texto | #192435 | #f1f4f8 |
| Texto secundário | #526174 | #b3bfd0 |
| Ação primária | #2454b5 | #416bcb |
| Seleção | #e6eefb | #283c5b |

DM Sans existente, hierarquia de títulos, painéis 8 px, espaçamentos consistentes; menos marcadores decorativos e sombras só para sobreposições. Azul institucional de interface para ações, foco e seleção. Cores de equipes, status, gráficos, dados, SLA e alertas permanecem semânticas. Preservar contraste e rótulos textuais. Não mudar logo, nomes, rotas, permissões, canvas, papel de documentos, vídeo ou geometria das reuniões.
Tokens de reuniões alinhados com portal (valores explícitos para os testes de contraste), com exceções de contraste de controles, mídia e documento. O chat usa superfícies comuns, não outro fundo azul. O menu mantém base azul-marinho e tratamento existente do logo em ambos os temas. Nenhum novo ativo ou dependência. Validação automatizada de correspondência de tokens e contraste, além da auditoria de 170 estados, é complementar a revisão humana e não certificação WCAG. CI e inspeção do novo deploy pendentes.

## Menus contextuais — refinamento soft enterprise
- Kebab de reunião: trigger discreto, painel de 12px com sombra suave e borda de baixo contraste decorativa, opções em linhas sem contornos internos; ícones SVG para convites e cancelamento. O único botão destacado de perigo é a confirmação explícita. Nenhuma nova ação, rota ou permissão.
- Menus de lista, chat, quadros e menu contextual de áreas/arquivos compartilham raios, espaçamento, hover, foco e alvos de toque. Não aplicar indiscriminadamente aos seletores de cor, diálogos ou controles de mídia.
- Fechamento externo existente preservado; Escape com retorno ao trigger, fechamento de outros menus de reunião e reset de confirmação ao fechar. Sem papel ARIA menu artificial: preserva navegação nativa por Tab e ativação de details/summary.
- Corrigido escape duplicado na expressão regular do teste de tokens (falhou em SQLite e PG no commit 2294ff3); pares de contraste recalculados nesta rodada antes de versionar. CI integral ainda precisa executar.

## Filtros, seletores, formulários e modais — Soft Enterprise
- Campos operacionais: superfície secundária, raio 9px, espaçamento de rótulo consistente, borda funcional preservada; foco, inválido e desabilitado continuam distintos. Seletor nativo e controles de arquivo/cor/range, checkbox e radio não foram substituídos.
- Filtros de reuniões: sem card interno, apenas divisor horizontal; ação Filtros discreta, expansão e reset nativos. Filtros de arquivos e seletores segmentados usam estado ativo azul suave, em vez de inversão preto/branco.
- Formulários intersetoriais, chamados, agenda, pesquisa e administração herdam o padrão; campos mobile de 16px e ações principais com alvo de 44px nos agrupamentos tratados. Não reordenar campos nem alterar submissão.
- Modais de comando, inspeção do chat e confirmação: raio 16px, sombra difusa, fundo sem blur, áreas internas mais leves; mantém confirmação explícita, sem alterar lógica de diálogo. Drawer conserva comportamento e geometria. Prévia de mídia, palco, whiteboard e canvas não foram redesenhados.
- Auditoria Chromium acrescenta exercício do modal de comandos em seis combinações de viewport/tema, com foco, dimensões, raios e capturas. Mantém os 170 estados anteriores. A revisão de aparência real ainda exige inspeção humana; CI novo pendente.

## Hierarquia de ações e criação de reuniões
- `btn primary` é confirmação ou ação principal; `btn zen-action-secondary` é alternativa de baixo peso; `btn zen-action-text` e `btn zen-action-icon` são utilitários. Classes opt-in: não reclassificar todas as ações antigas cegamente. `zen-choice-group`/`zen-choice` sinalizam seleção de modo, nunca envio.
- Nova reunião: alternância imediata/agendada sem contornos individuais; único botão de envio visível com JS, ambos permanecem como fallback sem JS; cancelamento por link de navegação. Datas, duração, limite, convidados, CSRF e processamento no servidor inalterados.
- Diretório de participantes com linhas separadas e realce suave, resumo sem contorno, limpar/remover utilitários. Instruções deixam de parecer pills; aviso de capacidade continua legível e alertas reais continuam semânticos. Ajuste de singular do contador.
- Auditoria real do formulário em 1440, 390 e 320 px, ambos os temas; seleção de modo, disponibilidade do campo de data, CTA visível, bordas, overflow, seleção de setor e limpeza. Não cria reunião nessa auditoria. CI e inspeção visual real pendentes. Logo, cores de status e palco preservados.

## Dashboards, indicadores, tabelas e administração
- KPIs de Insights/demandas e chamados: rótulo neutro, número tabular em destaque, superfícies sem borda decorativa; vencimentos com destaque semântico. Links de KPIs continuam navegáveis. Não mudar métricas, fontes nem cálculo.
- Visão geral: saudação, compromisso e atalhos com menos contornos; listas dentro de painéis em linhas com divisórias, mantendo sinal de prazo vencido. Monitoramento com a mesma superfície.
- Demandas, chamados e usuários: cabeçalhos discretos, linhas divisórias, estados textuais preservados, rolagem local e densidade compacta mantidas.
- Administração: abas lineares, ações de usuário sem caixas individuais. Menu continua inline para evitar corte em tabela rolável; excluir e bloquear conservam regras e confirmação existente. Filtros e ações complementares usam hierarquia secundária/utilitária.
- Auditoria acrescenta abertura/fechamento real de menu de usuário, estilos computados e overflow em 320px, sem executar ações sensíveis. CI e inspeção do deploy pendentes. Nenhuma alteração de logos, cálculos, permissões, backend ou mídia.

- Regressão observada na rodada 590c467: auditoria do chat rápido falhou ao medir a viewport imediatamente após resize (run 48146715461), sem diagnóstico suficiente para distinguir transição de defeito persistente. Limite CSS de altura por 100dvh reforçado e teste aguarda geometria observável por até 2,5s, sem relaxar os limites; diagnóstico final inclui dimensões. Não considerar resolvido até novo CI.

## App Shell e navegação global
- Desktop: seleção discreta, botão de recolhimento integrado junto à marca, sem círculo flutuante. Logos intactos.
- Mobile até 900px: mesmos nós de busca, chamado, notificações e tema no cabeçalho; segunda linha quando há ação de página ou aviso de leitura. Fallback de dois níveis sem JS.
- Notificações: superfície única, ações textuais, preferências em linhas; preserva entrega, som e Web Push. CI e inspeção visual humana pendentes.

## Revisão transversal de ações e acabamento visual
- Origem corrigida em painel.css: .btn usa superfície tonal e borda transparente (1px reservado para não alterar geometria); primário preenchido, ghost/texto discreto, perigo semântico. Campos editáveis, foco, controles de seleção, alto contraste e estados críticos preservados. Raio padrão 10px.
- Overrides de reuniões: dock, quadro, Presenter e opções administrativas de reunião sem contorno duro. Não alterar dimensões, fluxo de mídia, coordenadas ou mecanismos de seleção. Estados de microfone/câmera e encerrar continuam semânticos. Alto contraste mantém borda.
- Títulos de painéis com hierarquia unificada, divisórias suaves, textos auxiliares, listas de notificações sem caixas individuais; ícones SVG em chat/agenda/demanda, preferências sem emojis funcionais. Emojis de mensagens de usuários não alterados.
- Feedback de marcação de notificações: desabilita durante envio e mostra erro de conexão/resposta; retorno de foco para gatilho quando o painel fecha. Sem novas rotas, dependências ou alterações de logo.
- Cobertura incremental; controles especializados fora dos seletores tratados podem exigir inspeção. CI e inspeção visual do novo deploy pendentes.

- Segunda passagem: seletor de arquivo, pré-entrada, propriedades e modos do quadro, botão de ações no hub de reuniões; estados e bordas funcionais permanecem. Espaçamentos de cabeçalhos alinhados sem ampliar densidade compacta ou palco.
- Auditoria de cada estado registra quantidade de .btn visíveis e contornos remanescentes (diagnóstico, não presume que toda borda seja defeito); teste bloqueante verifica CTA de reunião sem contorno decorativo. Acrescenta teste de App Shell móvel/desktop, sino e retorno de foco. Resultados ainda pendentes.

## Campos preenchidos e fluxo de reunião sem molduras
- Campos de texto, datas e seletores operacionais usam superfície tonal e uma única linha funcional inferior, em vez de moldura de alto contraste. Pares linha/superfície e linha/fundo calculados acima de 3:1 nos dois temas; foco completo, erros e modo alto contraste preservados. Não alterar checkbox, arquivo, cor, range ou geometria do palco.
- Nova reunião: etapas e diretório separados por espaço, setores sem divisórias repetidas, realce suave ao expandir; resumo com raio 16px. Disponibilidade como ação textual com ícone, resultados vazios não reservam espaço. Capacidade P2P visível em resumo, regras completas em disclosure nativo. Nenhum limite, regra de acesso ou lógica alterada.
- Auditoria verifica borda superior transparente, linha inferior, foco e expansão/fechamento de capacidade. Corrigida expectativa antiga de emoji no teste de notificação (falhou nas duas bases no run 48149733442), mantendo a verificação do tipo, SVG e conteúdo. CI e inspeção real pendentes.
