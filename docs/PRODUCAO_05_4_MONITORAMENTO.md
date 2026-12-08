# 05.4 — Central de Monitoramento da TI
Implementação inicial na branch de preparação; sem implantação no Render estável e sem contratação. Acesso pela Administração > Monitoramento da TI, restrito a superusuário (perfil técnico atual). Usuário administrativo comum não recebe diagnósticos. Dados sem cache HTTP, agregado por processo, cache interno de 10 s e coleta single-flight, atualização visual a cada 15 s somente com aba visível. Nenhuma sonda externa ou telemetria paga.

## Indicadores e limites
- Aplicação: resposta observada, uptime e CPU por núcleo (primeira amostra indisponível), RSS/heap em MiB. Não representam SLA/CPU do host nem série histórica.
- Banco: SELECT 1 e latência da consulta; falha de auditoria distinta da falha de banco. Nenhum detalhe de exceção, host ou credencial enviado.
- Comunicação: presenças, salas, teto lógico por processo, P2P/SFU, cache de apresentação, sinalização, revogações pendentes. 80% de ocupação é alerta de referência, não previsão de saturação. O estado de provedor indica configuração, não conectividade. Não coletar IP, SDP, identidades ou conteúdo.
- Segurança: contagem parcial por status das últimas 24h, falhas de revogação/encerramento. Não é contador confiável de ataques; não há notificação externa ou monitoramento contínuo.
- Backup: não verificado até integrar evidências reais; qualidade RTP e tráfego não medidos. Não converter ausência de evidência em indicador verde.
- Financeiro: simulador local das hipóteses da revisão 03 de 07/12/2026 (8 reuniões, 60 pessoas, 2h, 4 Mbps, R$ 2.180,01 com reserva de 15%). Não consulta faturas nem altera serviços. Tarifa deve ser reconferida antes de contratar.

## Relatório de erros e pendências
CI do commit e14a0a9: Testes e Reuniões E2E Chromium concluídos com sucesso (runs 48076425043 e 48076425234). Não há falhas de CI confirmadas nessa revisão. Achados residuais da fase 05.3 permanecem: backup externo/PostgreSQL e recuperação real; revogação de tokens no provedor; revisão LGPD; falta de métricas reais de RTP e consumo; capacidade de 60/80 não homologada. A integração do painel tem testes de acesso, cache, CPU, contagem e falha parcial. Confirmar resultados do novo CI antes de promover. Próximos incrementos: histórico de métricas limitado, telemetria WebRTC agregada opt-in, evidência de restauração e alertas persistentes com política de retenção e acesso definida.
