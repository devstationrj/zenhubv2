# 10.10 — Pacote de liberação da versão 10
Data de referência: 15/12/2026. Base de auditoria 10.09 homologada: bae372d9c3e3ebf383cf48a702c5c8bece66310b. Testes 49406244872 (SQLite 152069099936, segurança 152069100136, PostgreSQL 152069100147 com restore aprovado); Reuniões 49406246197, Pré-HML 49406245046, Insights 49406244920, todos concluídos com sucesso. Render HML dep-dcg6kegn74is73aldts0 live no mesmo SHA. Evidências da base, não do novo commit.

## Estado da entrega
Versão 10: preparação técnica/documental finalizada nesta etapa, sujeita à homologação do novo SHA. Pacote ainda 1.0.0-rc.2 (não declarar release 1.0.0 nem publicar tag). Decisão de produção: **NO-GO**. Nenhuma autorização de lançamento, compra, provisionamento, migração de dados ou promoção foi recebida nesta fase. Nove bloqueadores B01–B09 da [auditoria](FASE_10_09_AUDITORIA_PRE_PRODUCAO.md) e [checklist institucional](CHECKLIST_LIBERACAO_V10.md) continuam abertos. O ambiente pessoal HML é a demonstração, não a infraestrutura corporativa.

## Materiais de entrega
| Tema | Referência |
|---|---|
| Isolamento DEV/HML/PROD | [10.01](FASE_10_01_AMBIENTES.md) |
| Arquitetura e orçamento proposto | [10.02](FASE_10_02_INFRA_RENDER.md) |
| CI/CD e autoridade de promoção | [10.03](FASE_10_03_CICD.md) |
| Domínio e TLS | [10.04](FASE_10_04_DOMINIO_TLS.md) |
| Banco, mídia e continuidade | [10.05](FASE_10_05_CONTINUIDADE_OPERACIONAL.md) |
| MFA, segurança e privacidade | [10.06](FASE_10_06_SEGURANCA_LGPD.md) |
| Guias e capacitação | [10.07](FASE_10_07_TREINAMENTO.md) |
| Piloto e aceite | [10.08](FASE_10_08_PILOTO_CONTROLADO.md) |
| Parecer e evidências | [10.09](FASE_10_09_AUDITORIA_PRE_PRODUCAO.md) |
| Operação de lançamento | [Runbook](RUNBOOK_PUBLICACAO_V10.md) |

## Ordem das decisões futuras (não executadas)
1. Aprovar responsáveis institucionais, limites de custo, titularidade do workspace/repositório, política de dados e mecanismo efetivo de controle de publicação. Aprovação de preparação não equivale a GO de produção.
2. Após autorização específica, preparar ambiente corporativo isolado e validar domínio, disco e banco, chaves, rede, acesso e health check. Manter acesso de usuários finais fechado por controle de infraestrutura verificável; se não houver isolamento comprovado, não iniciar serviço com dados reais. Usar somente fixtures sintéticas em ensaios. Não aplicar render.yaml legado.
3. Executar piloto humano autorizado, treinamento, carga representativa, revisão de navegadores/A-V e restauração isolada. Validar a remoção de fixtures por criação de ambiente/banco de produção limpos, não por limpeza improvisada. Confirmar B01–B08 com evidências e responsáveis. Não reutilizar dados/segredos do HML pessoal.
4. Revisar SHA candidato e controle de publicação. Somente após autorização explícita de preparação de release e controle efetivo, criar release/10 a partir do SHA de HML aprovado, verificar os quatro workflows no push da branch release e conferir o mesmo SHA. Se houver migração de repositório, adaptar IDs do gate e validar. Não mover main histórico.
5. Aprovar B09: janela, responsáveis, critérios de retorno, comunicação, backup e GO registrado. Revalidar os nove bloqueadores e o SHA imediatamente antes do lançamento. Só operador autorizado publica manualmente. Nunca habilitar auto-deploy PROD por causa deste documento.
6. Validar smoke tests em acesso restrito e abrir o portal somente após aceite. Qualquer falha impeditiva interrompe a abertura ou aciona contenção, conforme runbook.

## Escopo da versão
Agenda, demandas, projetos, comunicação, chamados, documentos, WikiZen, indicadores, onboarding, segurança e rotinas atuais conforme permissões. Reuniões internas P2P até seis; acima disso Google Meet conforme decisão anterior. LiveKit/TURN não contratados, Zen Apps congelado. Governança editorial, vínculo de líderes do organograma e delegação/aprovação da WikiZen ficam na versão 11; não pressupor que já existem.

## Encerramento técnico
Sem mudança de aplicação, pacote, migrações, dependências ou configuração de serviços. Sem criação de release/10, tags, custos ou usuários reais. Exigir quatro workflows verdes e HML live no SHA novo para encerrar o ciclo técnico. Isso não resolve os bloqueadores de lançamento; o próximo trabalho de desenvolvimento (v11) depende de autorização e da homologação final, sem alterar este parecer NO-GO.
