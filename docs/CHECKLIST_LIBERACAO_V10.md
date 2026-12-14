# Gate institucional de liberação — Zen Plus v10
Modelo de decisão. Estado inicial: **NO-GO**. Não registrar credenciais ou dados pessoais no Git. Preencher em canal institucional autorizado.

## Identificação
- SHA candidato, branch, quatro runs e tentativa: pendente.
- Workspace corporativo, serviço, banco, domínio, referência do backup e janela: pendente.
- Responsável de publicação, revisor independente, aprovadores de orçamento e privacidade: pendente.
- [Parecer técnico](FASE_10_09_AUDITORIA_PRE_PRODUCAO.md) e [ficha do piloto](MODELO_ACEITE_PILOTO_V10.md).

## Condições obrigatórias
- [ ] B01: enforcement de promoção efetivo, validado; release candidata revisada. Gate operacional via gh e deploy HML conferidos no SHA exato, sem skip obrigatório.
- [ ] B02: orçamento e titularidade aprovados; serviço/banco/disco isolados, PG16, rede privada, health check e auto-deploy PROD desativado. Blueprint legado não aplicado.
- [ ] B03: domínio oficial autorizado; DNS/TLS/proxy/cookies e callbacks testados; nenhum alias HML.
- [ ] B04: inventário, bases legais, contratos, transferência internacional, retenção e resposta a incidentes aprovados.
- [ ] B05: cópia externa autenticada, chave separada e restore em destino isolado comprovado; metas operacionais verificadas.
- [ ] B06: piloto humano e guias aceitos, nenhuma falha impeditiva; suporte comunicado.
- [ ] B07: carga representativa e compatibilidade real, incluindo reunião P2P até seis; alternativa Google Meet para grupos maiores.
- [ ] B08: origem, ambiente, banco, mídia, MFA, usuários, permissões e chaves conferidos; integrações sem autorização desabilitadas. Revogar sessões antigas quando necessário; sem dados demo em PROD.
- [ ] B09: janela aprovada, plano de migração e retorno, responsável e substituto, comunicação, observabilidade e autorização formal de publicação.

## Decisão
Qualquer item em branco, falha de segurança, divergência de SHA, workflow pendente ou falta de autorização implica NO-GO. Registrar evidências, data e responsável de cada verificação; aprovar exceções não impeditivas de forma explícita sem dispensar segurança, privacidade, backup ou autorização. Se tudo estiver aprovado, revalidar gate imediatamente antes da publicação e executar procedimento 10.10 somente por operador autorizado. Não criar branch de release, serviço ou banco por causa deste checklist. Não fazer rollback de código automaticamente se schema mudou; avaliar compatibilidade e recuperação antes de agir.

**Decisão vigente: NO-GO (pendente de condições e aprovação).**
