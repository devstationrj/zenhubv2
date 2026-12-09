# Zen Plus — Fase 06.2: reorganização da navegação

Base auditada: e9f987cd18935c4b0966ccde8ba8ccd6e2e6ad89. Escopo: homologação pessoal, branch demo-ux-ui-2.0.
Zen Apps permanece congelado. Nenhuma infraestrutura nova, alteração de logo, tema, chave de módulo, regra de acesso ou migração.

## Navegação entregue
- Minha rotina: Meu dia, Minhas tarefas (Demandas), Agenda, Buscar.
- Comunicação: Conversas, Reuniões, Comunicados (Mural).
- Operações: Meu setor/Áreas de trabalho ou Visão geral legada; Projetos; Meus chamados; Fila de atendimento apenas para prestadores autorizados.
- Recursos: Documentos, Colaboradores, Arquivos de reuniões quando Documentos não estiver disponível.
- Indicadores: Zen Insights, conforme perfil corporativo.
- Marketing: Métricas de canais, Influenciadores e Perfis institucionais, sempre conforme as permissões atuais.
- Gestão: Administração e Conexões, conforme autorização.
- Favoritos, recolhimento, gaveta mobile e perfil preservados. Catálogo de abas por equipe recebe os novos rótulos; ordem original de fallback de primeiroDestino e chaves de autorização permanecem.

## Pendências de 06.1 tratadas
- Perfil: seletor específico da integração e asserções independentes para aniversário e formulários; mantém teste estrutural, não remove gate visual.
- Meu dia/busca: aniversários não apontam para detalhe de item editável inexistente.
- Próximas fases: 06.3 consolida a página inicial e redirecionamento de login; 06.4 resolve relação entre setor e equipes; 06.5 revisa permissões legadas de Marketing e fontes de indicadores; 06.6/06.7 convergem solicitações e processos sem duplicar registros.

## Validação
Testes HTTP de navegação por perfil, rotas diretas de Marketing e fila TI, mais auditoria visual Chromium existente em temas e viewports. Validar pipeline no SQLite e PostgreSQL real, estabilidade e E2E. Nenhuma aprovação humana ou validação de produção presumida.
