# 05.8.9 — Roteiro de demonstração e aceite

Ambiente: https://central-zen-ux-ui.onrender.com. Somente dados fictícios. Contas existentes de demonstração; senhas fornecidas pelo responsável fora deste documento. Não executar testes destrutivos, não limpar o banco compartilhado e não inserir dados reais. A produção usará outro Render.

| Cenário | Perfil | Ação | Critério de aceite |
|---|---|---|---|
| Entrada e contexto | demo.marketing | Login, Meu dia e navegação | menus compatíveis com a função, sem erros |
| Chamado | demo.marketing e demo.suporte | Abrir, classificar, assumir, resolver e confirmar | histórico e status Fechado; Financeiro não vê chamado alheio |
| Demanda | demo.marketing e demo.financeiro | Criar, atribuir, iniciar e concluir | estado e histórico coerentes, terceiro não acessa |
| Agenda | demo.marketing | Criar compromisso pessoal | somente titular acessa; não aparece a terceiros |
| Chat | demo.marketing e demo.financeiro | Conversa direta, texto fictício, chat rápido e chat completo | recepção e retorno; terceiros não acessam |
| Mobile | demo.marketing | Chat a 320/390 px, teclado, voltar e fechar | compositor visível; atalho ausente dentro do Chat |
| Reunião | 2–3 contas convidadas | Criar, testar P2P, mão, quadro e compartilhar PDF fictício | funções disponíveis e saída correta; registrar rede e falhas |
| Presenter | apresentador e convidado | Importar PDF, saltar página e anotar | sincronização e legibilidade; não usar documentos confidenciais |
| Gestão | demo.diretoria e demo.dev | Abrir Insights e filtrar setor | indicadores e escopo coerentes |
| Administração | demo.admin | Ver Monitoramento | dados de operação e acesso restrito |

## Regras de aceite
- Registrar data, perfil, navegador/OS, resolução, resultado (aprovado/falhou/não executado), evidência e passos de reprodução. Não marcar como aprovado por inferência.
- Apresentar à diretoria o fluxo operacional; ao líder técnico os testes, limites e arquitetura; ao financeiro os custos e dependências ainda não autorizados.
- Testes HTTP e PDFs sintéticos não comprovam 60 pessoas com mídia por duas horas. Safari/iOS/Android físicos, leitor de tela, Office reais, TURN/SFU, backup operacional e recuperação permanecem gates separados.
- Se um bloqueio crítico aparecer, preservar evidências e corrigir antes de propor produção. Não publicar tag final nem contratar serviços.
