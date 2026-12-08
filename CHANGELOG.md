# Changelog — ZenHub

## 1.0.0-rc.2 — pré-homologação em desenvolvimento
Branch pre-homologacao-05-8, preservando RC1 em 1ce7b77. Cobertura adicional: auditoria de dependências e geração de lockfiles via CI, registro de falhas de encerramento SFU, carga de 80 contas comuns, 24 presenças HTTP P2P, PDF raster volumoso e ensaio de dump/restore PostgreSQL descartável. Preparação do cenário fictício empresarial e guia de demonstração. Evidências pendentes de CI; nenhuma contratação, ativação de provedor ou implantação.

## 1.0.0-rc.1 — candidata em preparação (08/12/2026)
Status: código preparado para validação; não publicado, não homologado para produção. Branch prep-producao-05-1. A versão estável de demonstração permanece independente (7d434e7).

### Adicionado
- Comunicação híbrida: chamadas privadas P2P, reuniões P2P até 6, SFU opt-in acima de 6; teto lógico configurável 50/60/80, sem promessa de capacidade real.
- TURN opcional; credenciais temporárias; controle de capacidade, autorização e revogação.
- Política de vídeo: miniaturas até 360p, padrão 720p, destaque até 1080p, até 30 fps, conforme rede e mídia.
- Presenter e Whiteboard: anotações, fluxogramas, fila de fala, navegação direta, leitura integral de PDFs até 500 MiB/1000 páginas, prévias leves e cache antecipado; limites de 20 mil pontos preservados.
- Central de Monitoramento restrita a superusuários, métricas locais e estimador de custos (não faturas).
- Rotina opt-in de backup SQLite cifrado e restauração isolada; trilha de auditoria e melhorias de segurança de reuniões.
- Benchmarks HTTP e PDF e smokes responsivos nos três motores de navegador.
### Alterado
- Reutilização de manifesto, exclusão de consultas decorativas em rotas de dados, carregamento Office sob demanda, descarte de recursos.
- Controles acessíveis, foco, contraste, teclado, responsividade e movimento reduzido.
### Corrigido
- Reconexão e revalidação de presença; remoções de mídia com tentativa adicional e auditoria.
- Marcação em lote de notificações restrita ao acesso atual, sem restaurar avisos excluídos por privacidade.
### Não homologado
LiveKit/Coturn reais, 60–80 participantes por 1–2 h, PDF complexo de 500 MiB, persistência e restore PostgreSQL/arquivos, leitores de tela, integrações reais, LGPD, custos. Ver roteiro RC1. Não há tag ou release publicada; a criação da referência imutável fica para depois do CI aprovado.
