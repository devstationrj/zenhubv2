# Zen Plus Design 3.0 — 07.8.1

A referência é o azul institucional da Zen Seguros (captura fornecida pelo solicitante). As cores são aproximações propostas, não uma identidade oficial homologada.

Marca: #0755C5, ciano #009FDC e secundário #2563CE. Claro com fundo #F5F8FC, escuro #0B111B. O ciano compõe gradientes e elementos decorativos, não texto branco pequeno sem contraste. Estados verde/amarelo/vermelho mantêm função semântica. O tema compartilhado continua usando a preferência ZenTema existente.

Tokens em frontend/static/css/zen-brand.css; painel, navegação, cartões, Meetings (inclusive externo), Insights TV e cabeçalho de XLSX herdam a marca. Não redesenhar mídia, papel, whiteboard, status ou ícones de segurança indiscriminadamente. Componentes ainda serão refinados por módulo. Contraste automatizado dos pares principais não é certificação WCAG.

Próximas etapas: App Shell, Início unificado, Trabalho, Comunicação, Chamados, Biblioteca, Pessoas, Insights, Administração, formulários, microinterações, responsividade e homologação. Preservar ACLs, dados e links antigos. Nenhum merge ou deploy desta branch sem CI e revisão.

## 07.8.2 — App Shell
Início concentra a entrada pessoal. Trabalho, Comunicação, Chamados (prestadores), Biblioteca, Insights e Administração agrupam destinos relacionados por detalhes nativos, abertos quando a área atual pertence ao grupo. Busca e nova solicitação ficam na paleta de comandos e nas ações contextuais. Pessoas substitui o rótulo Colaboradores. As rotas e verificações existentes permanecem, inclusive permissões distintas de Marketing e filas. Não é ainda a fusão de conteúdo/handlers, planejada a partir de 07.8.3. Favoritos continuam vinculados aos destinos autorizados.

## 07.8.3 — Início unificado
Entrada padrão de contas com perfil corporativo válido em /meu-dia/. Contas sem perfil corporativo conservam o fluxo de entrada anterior e o fallback autorizado. Resumo de pendências, prioridades, agenda pessoal, comunicados, chamados e demandas, acrescidos de atividade recente dos quadros com verificação de acesso, projetos em andamento e produção autorizada. Preferência existente reaproveitada e ordenação de blocos secundários. Gráficos de marketing ficam nos destinos de métricas; rotas explicitamente legadas (?legado=1, ?ver=..., ?parcial=...) preservadas temporariamente para compatibilidade sem entrada no menu. A atualização ao vivo antiga permanece nos destinos legados, não se afirma que foi migrada para a nova página. Sem migração de banco.

## 07.8.4–07.8.13 — rodada integrada
Trabalho: abas internas comuns para quadros e setor, retirada da cópia da rotina e solicitação como ação. Comunicação: abas comuns conversas/reuniões sem alterar a sala ativa. Chamados: acompanhamento e operação separados, derivados da lista de abas autorizada; abertura por ação principal. Biblioteca: documentos, Wiki, materiais e histórico com menu compartilhado. Pessoas: navegação equipe/organograma explícita, editor preservado. Insights: abas corporativo/canais, filtros com tratamento visual; TV e relatórios preservados. Administração: navegação gestão/integrações. Formulários: erros ligados por aria-describedby, aria-invalid e status de alterações. Microinterações: estados de foco/hover, rastreamento de formulários inseridos em drawers e redução de movimento. Responsividade: abas que quebram linha e alvos de 44px no celular.
Não é fusão de tabelas nem de handlers, nem substituição completa dos componentes específicos. A navegação lateral mantém atalhos existentes por compatibilidade e permissões. Não foi implementada sincronização de conteúdo em tempo real do Início. Revisão de formulários específicos, TVs físicas e auditoria WCAG integral pertence à homologação 07.8.14. Nenhum deploy.

Correção de regressão 07.8.3: o redirecionamento indiscriminado da raiz causou 36 falhas em SQLite, incluindo testes de sessão e obtenção de CSRF. Restaurada a condição de perfil corporativo original; não flexibilizar as regras de acesso para atender testes. Nova suíte necessária.
