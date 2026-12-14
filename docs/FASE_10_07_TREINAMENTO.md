# 10.07 — Documentação e treinamento
Base 10.06 homologada a796e640f6e70a75d6ae54a2ebe5ad7da566764f. Testes 49399308154 (SQLite, PostgreSQL, segurança e restore), Reuniões 49399308221, Insights 49399308201 e Pré-HML 49399308135 aprovados. Render dep-dcg63m0u01pc73dimnm0 live. Evidências da base, não da 10.07.

## Entregas
README atualizado para Node >=24.7, navegação atual, ambientes e publicação controlada, substituindo instruções legadas incompatíveis com v10. Três guias práticos: [colaborador](GUIA_COLABORADOR_V10.md), [gestores](GUIA_GESTORES_V10.md), [TI](GUIA_TI_V10.md). Referências técnicas existentes preservadas. Material de treinamento inicial a revisar pelos responsáveis, não manuais oficiais de procedimentos da seguradora. Nenhum artigo publicado na WikiZen, nenhum usuário alterado e nenhuma permissão nova. Hierarquia editorial fica na v11.

## Plano de capacitação proposto
Para cerca de 50 colaboradores, organizar turmas por disponibilidade e setor, inicialmente grupos pequenos. Não convocar nem enviar calendário sem autorização. Treinar em HML só com material fictício; não usar reuniões internas acima de seis participantes, utilizar Google Meet corporativo quando autorizado ou treinamento presencial.
| Sessão | Público | Duração sugerida | Resultado esperado |
|---|---|---|---|
| Primeiro acesso e segurança | Todos | 20 min | senha pessoal, 2FA quando aplicável, perfil e primeiros passos |
| Rotina e comunicação | Todos | 30 min | cartão, agenda, comunicação e notificações |
| Conhecimento e suporte | Todos | 20 min | leitura versionada e chamado fictício |
| Gestão setorial | Gestores/publicadores | 30 min | acesso e publicação sintética no escopo atual |
| Operação e continuidade | TI/Admin | 60 min | contas, fila, homologação e recuperação sintética |

## Critérios de aceite para o piloto (10.08)
- TI confirma perfis fictícios, revisão dos guias e ausência de dados reais; líderes validam fluxos e registram dúvidas.
- Participante executa as tarefas essenciais sem compartilhamento de senha; instrutor registra sucesso, dificuldade ou bloqueio (sem guardar códigos/segredos).
- Verificar acesso negado em outro setor, fila de chamados restrita, publicação limitada ao perfil e leitura versionada. Falha de ACL, perda de dados ou bloqueio de login é impeditiva.
- Meta inicial proposta: todos os participantes do piloto concluem tarefas essenciais com suporte; dúvidas e pendências registradas, não se confunde com certificação ou aceite jurídico.
- Registrar data, versão/SHA, função fictícia, cenário, esperado/observado, responsável e decisão. Não publicar informações pessoais ou logs privados no repo. Nomear instrutor e responsáveis, calendário e canal de suporte antes do piloto.

## Gate
Etapa exclusivamente documental. Sem mudanças de aplicação, testes, dependências, migrações ou infra; R$0 adicional contratado. Quatro workflows e HML live no novo SHA antes de 10.08. Treinamento humano, aprovação dos guias, piloto com pessoas autorizadas e eventual publicação oficial de conteúdo ainda pendentes. Não presumir aprovação corporativa ou lançamento. Proteção de branches, workspace, domínio, backup externo e LGPD continuam como pendências de produção.
