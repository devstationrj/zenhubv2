# 10.08 — Piloto controlado (técnico e preparação do aceite humano)
Base 10.07 homologada 18ac894b76504b1f7f01801fa6f8ff8ceb155477: Testes 49403028192, SQLite 152057716215, segurança 152057716150, PostgreSQL 152057715768 (dump/restore aprovado); Insights 49403028271, Reuniões 49403028143, Pré-HML 49403028270 aprovados. Render dep-dcg6cm0n74is73al1n2g live. Evidências da base, não do novo commit.

## Escopo
Piloto técnico automatizado em banco descartável, complementando 05.8.9 (demanda intersetorial, conflito de versão, chat privado e agenda pessoal), 09.19 (WikiZen, busca, onboarding e perda de alcance), 10.04–10.06 (origem HTTPS, disco, backup, 2FA). Novo teste HTTP em SQLite/PG16: cinco perfis fictícios (superusuário técnico sem perfil editorial, gestor TI, leitor TI, solicitante Cadastro e gestor Financeiro); preparação inicial dos perfis por fixture, operações pelas rotas reais com sessões independentes. Não simula participantes humanos, autenticação real em Render PROD ou integração externa. Não alterar permissões, dados de negócio, infraestrutura ou código de aplicação. Não publicar dados de segurados, não enviar convites reais e não criar contas em HML compartilhado.

## Matriz de aceite técnico
| Cenário | Resultado exigido | Evidência |
|---|---|---|
| P01 — concessão TI | Gestor TI sem concessão não acessa fila; só superusuário concede/revoga; revogação impede leitura | teste piloto-controlado |
| P02 — publicação | Rascunho não indexado; publicador setorial permitido; leitor e superusuário sem perfil editorial não publicam | teste piloto-controlado |
| P03 — privacidade | Cadastro/Financeiro não leem Wiki TI; outros não leem chamado; nota interna não aparece para solicitante | teste piloto-controlado |
| P04 — atendimento | Abertura, assumir, resolver, reabrir, resolver, confirmar e avaliar; status e histórico persistem | teste piloto-controlado |
| P05 — vínculo e leitura | Vincular somente após resolver; artigo invisível ao solicitante não vaza; nova versão requer leitura; arquivamento oculta link sem perder leituras | teste piloto-controlado |
| P06 — trabalho intersetorial | Origem/destino corretos, conflito de versão, chat privado e agenda privada | test/pre-homologacao.test.js |
| P07 — segurança | Bloqueios por origem, MFA privilegiado em PROD sintético, revogação, isolamento | test/producao.test.js, test/mfa-institucional.test.js e suíte existente |
| P08 — continuidade | Manifesto, restore PG16 e auditorias | workflow Testes |
| P09 — estabilidade e visual | Cenários de carga sintética, interface/PDF, reuniões, Insights | workflows de pré-HML, Reuniões, Insights |

Todos os resultados acima são critérios, não resultados executados no SHA novo. Compatibilidade opcional de browsers não é substituída por Chromium. Não interpretar carga local como benchmark Render.

## Piloto com colaboradores (proposto, pendente)
Selecionar 8–12 participantes representativos, com aprovação de TI e líderes: Cadastro, Financeiro, Marketing, Sucesso/CAC, Comercial, Rastreamento, Sinistro/Faturas, gestor e suporte. Não é necessário usar dados/nomes reais no cenário. A empresa define participantes, horários, responsável, canal de suporte e ambiente autorizado; não confundir HML pessoal com ambiente oficial. Usar turmas pequenas, Google Meet corporativo autorizado acima de seis ou presencial. LiveKit/TURN e Zen Apps não entram. Se houver integração real, preparar avaliação separada e aprovação de privacidade; nenhuma será habilitada aqui.

Sessão 1: primeiros passos, conta, navegação, busca, perfil e notificações. Sessão 2: demanda compartilhada autorizada, agenda, conversa e chamado fictícios. Sessão 3 (gestores/TI): publicar procedimento sintético, confirmar leitura versionada, testar acesso negado, resolver chamado, revisar logs e evidência de restore. Consultar [guia do colaborador](GUIA_COLABORADOR_V10.md), [gestores](GUIA_GESTORES_V10.md), [TI](GUIA_TI_V10.md). Não alterar cargos; hierarquia e aprovação editorial v11.

## Registro e decisão
Usar [ficha de aceite](MODELO_ACEITE_PILOTO_V10.md), preenchida pelo responsável, em armazenamento institucional restrito. Não gravar senhas, códigos 2FA, dados pessoais, prints de produção ou tokens no Git. Critério obrigatório: nenhum vazamento, bypass, perda de dados, regressão de login ou operação crítica. P0 (segurança/dados) e P1 (bloqueio essencial) impedem aceite, corrigir e repetir testes. P2 (degradação com alternativa) requer decisão e prazo explícitos; P3 (cosmético) registrar backlog. Meta proposta: 100% das tarefas essenciais executadas pelos participantes com suporte; não presumir aceite com base em automação. Revisar acessibilidade com pessoas e dispositivos representativos, validar requisitos de browsers, registrar dificuldades. Nenhum treinamento humano executado.

## Gate da 10.08
Quatro workflows aprovados no SHA novo e Render HML live. Aceite humano não substituído: necessário antes de autorização de produção. A 10.09 audita evidências e bloqueadores, sem liberar PROD; proteção de branches, workspace, domínio oficial, backup externo/ensaio real, LGPD e aprovação institucional continuam pendentes. Sem novos serviços, dependências, migrações, custos contratados ou modificações de aplicação.
