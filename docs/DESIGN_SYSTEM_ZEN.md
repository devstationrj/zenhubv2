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
