# 11.01 — Hierarquia de governança e autoridade editorial
Base v10.10 homologada b8680d9a04c46e6a2bce2fe48ebcfe37ef3c63a1: Testes 49502026052, Reuniões 49502025936, Pré-HML 49502025933 e Insights 49502026094, quatro aprovados; restore PG16 job 152394616900 aprovado; HML dep-dcgg0emq1p3s73cvp2ag live. Produção corporativa continua NO-GO.

## Modelo de autoridade (não cumulativo)
| Tier | Função | Autoridade editorial pretendida | Estado 11.01 |
|---|---|---|---|
| S | Super Admin | Administração técnica; publicação somente se também possuir autoridade editorial explícita | identificação técnica existente |
| A+ | Diretoria | Todos os setores e conteúdo geral | perfil corporativo diretoria existente |
| A | Admin | Operação administrativa, sem publicação automática | grupo Administração existente |
| B | Líder oficial de setor | Publicar, revisar e aprovar no próprio setor | transição: perfil gestor setorial vigente; vínculo oficial na 11.02 |
| C | Editor setorial | Elaborar e submeter rascunho, sem publicar | reservado, não atribuído na 11.01 |
| D | Colaborador | Leitura/confirmar conforme ACL, sem publicar | perfil padrão, não concede aba |
Uma conta pode acumular funções explícitas, não permissões de todos os tiers inferiores. Grupo legado Marketing (Editor do trabalho diário) não é editor WikiZen. Grupo legado Diretoria (leitura) não é perfil corporativo diretoria. Desenvolvimento pleno em demandas e Insights não recebe publicação WikiZen automática. TV, conta inativa e senha provisória não recebem resumo de funções efetivas. Módulo/ACL de registros, MFA, filas, chat, quadros e acesso de equipe permanecem independentes.

## Implementação
Política de publicação centralizada em backend/dominio/governanca.js, compartilhada por publicação, revisão, arquivo, rascunho, controles de interface e modelo de ata. Gestor com setor válido publica apenas no próprio setor (campo público enviado pelo cliente não altera escopo). Diretoria publica nos setores válidos ou em todos. Sem mudança na ACL de leitura; sem migração nem concessão de cargos. Exibir funções e alcance editorial na consulta de acesso efetivo, já exclusiva de superusuários, e situação editorial na Wiki para a própria conta. Resumo não é autoridade de segurança; rotas continuam verificando permissões.

## Próximas fases
11.02 identifica liderança oficial no organograma por vínculo inequívoco setor/equipe, sem inferir por nome ou permitir líder de equipe temporária. Preparar migração e testes de substituição/revogação antes de substituir autorização transitória. 11.03 delega editores; 11.04 introduz revisão/aprovação; 11.05–11.08 gestão editorial, POPs, indicadores e auditoria. Não conceder C nem simular fluxo de aprovação inexistente. Não alterar autorização administrativa do restante do sistema. Sem dependências novas, custos ou serviços; quatro workflows e HML live no SHA desta fase antes de 11.02.
