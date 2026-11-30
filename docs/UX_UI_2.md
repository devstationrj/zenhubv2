# Zen UX/UI 2.0 — demonstração independente

Branch pessoal: demo-ux-ui-2.0, derivada de demo-expansao-corporativa. Não fazer merge nem publicar na produção sem homologação.

## Entregue nesta primeira etapa
- Camada de identidade visual usando os tokens atuais e preservando tema, rotas e permissões.
- Comandos Ctrl/Cmd+K: navegação e ações já disponíveis para a conta; não é pesquisa de registros.
- Favoritos e densidade por conta e navegador, sem guardar conteúdo pessoal.
- Atalhos na página inicial corporativa; navegação e administração existentes preservadas.
- Foco visível, responsividade e preferência de movimento reduzido.

## Pendente
Busca de registros com autorização no servidor; página Meu dia consolidada entre setores; revisão de notificações e formulários; refinamento de chamados, chat, reuniões, agenda, demandas, arquivos; integração entre módulos; auditoria de acessibilidade e testes de usabilidade. Não marcar essas etapas como entregues antes de testes.

## Render isolado
Serviço sugerido central-zen-ux-ui, branch demo-ux-ui-2.0, runtime Node 22, build npm ci --omit=dev --no-audit --no-fund, start npm run demo:render, health /saude/. ZEN_HOMOLOGACAO=1. Para demonstração temporária não definir DATABASE_URL: o servidor usa SQLite local efêmero; não usar o banco existente. SECRET_KEY, DEMO_PASSWORD e DEMO_ADMIN_PASSWORD exclusivos e configurados como segredos, jamais no Git. Não conectar integrações reais. Para persistência, criar banco exclusivo e adaptar explicitamente a validação de identidade do banco no servidor de homologação. Não executar o Blueprint corporativo da raiz.

## Validação necessária
npm run auditar; npm test; npm run test:pg; testes em navegador com colaborador e administrador, permissões revogadas, celular, teclado, temas claro/escuro. Verificar que favoritos de módulos revogados deixam de aparecer e que o banco de demonstração permanece separado.
