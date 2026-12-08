# Product Evolution 06A — auditoria e contratos de Flow 2.0

Data da auditoria e pesquisa: **2026-12-08** · Branch: `codex/koinon-product-evolution`

## Resultado e corte da entrega

Esta entrega é **06A (auditoria, decisão arquitetural e contratos)**. Não apresenta builder, gatilhos públicos, ações configuráveis ou motor de execução como operacionais. A auditoria encontrou uma mudança de modelo material: Care hoje representa uma jornada fixa por pessoa, enquanto Flow é automação de comunicação. Substituir essas estruturas diretamente faria execuções existentes herdarem novas regras e poderia duplicar tarefas/efeitos.

O corte 06A formaliza Care como dono das instâncias, versionamento imutável, compatibilidade com registros atuais, allowlist de eventos e ações e contrato Forms/QR. A entrega funcional precisa de gates separados:

| Etapa | Entrega | Gate |
|---|---|---|
| 06A — concluída nesta branch | auditoria, benchmark, ADR proposta, contratos de evento/versão/Forms e roadmap | revisão técnica dos contratos e do corte |
| 06B — pendente | migration local aditiva e reversível; definições/versões/etapas; RPCs autorizadas; builder vertical acessível; modelos em rascunho; publicação e entrada manual; testes de compatibilidade e tenant | CI de quatro jobs, homologação SQL descartável e E2E autenticado |
| 06C — pendente | execução de ações permitidas por outbox persistente, idempotência/claim/limites/retry/cancelamento/recuperação, histórico de tentativas e gatilhos de domínio liberados | duplicata concorrente não duplica efeito, revisão de operação e segurança |
| Forms/QR — próxima evolução | endpoint público restrito conforme contrato, rate limiting, token revogável, dedupe e consentimento | revisão de privacidade/abuso e testes públicos sintéticos |

O corte segue ADR [0014](../architecture/adr/0014-care-flow-journeys.md). Não se adicionou migration ou alterou dado local/remoto. Não foi necessário executar correção de Care: os contratos e a auditoria já presentes estão alinhados ao uso de instância Care por pessoa.

## Baseline preservada

- HEAD inicial e remoto: `f1bbc287d98f4208d09ff16bbf385aed20916816`; branch `codex/koinon-product-evolution`, sem commits locais exclusivos. HEAD igual ao upstream.
- Alterações preexistentes preservadas: `docs/screenshots/dashboard-desktop.png`, `docs/screenshots/landing-mobile.png` (modificadas) e `supabase/.temp/` (não rastreado). Não foram lidos valores de `.env.local`, não foram apagados artefatos e screenshots existentes não foram sobrescritos.
- A trilha de Care no branch inclui `c0625e9 feat: implement koinon care operations`, `61f5e95 fix: preserve care assignees` e `f486998 fix(care): restore RPC execution grants and enforce task identity`. Usa `journeys`, `care_tasks`, `care_journey_history`, `care_task_history`, RPCs com gestor ativo, vínculos da pessoa e responsável ativo, além de homologação em `supabase/tests/koinon_care_homologation.sql`. Care aparece no dashboard, perfil People e área Cuidado.
- Flow existente é para automações de comunicação: `communication_automations`, `communication_outbox`, preferências/consentimento, tentativas, simulação e RPCs `save_flow_automation`, `duplicate_flow_automation`, `set_flow_automation_active`, `cancel_flow_message`, `simulate_flow_messages`. A migration existente mantém scheduler comentado; WhatsApp está simulado.
- A área autenticada resolve sessão/membership em `getAreaContext`, usa Supabase SSR e queries/RPCs com organização; migrations existentes declaram RLS e FKs tenant-composed para cuidado. `service_role` não é parte da fronteira de mutação revisada. Auditoria estática não equivale a uma auditoria integral de todas as policies/roles.
- A Product Evolution 05 não tem relatório próprio no branch. O estado efetivo observável é o vertical de Care acima e seu teste de homologação; o CI recente exercita migrations no stack descartável, mas não executa o roteiro SQL de homologação Care. A fase está implementada no código de trabalho, porém faltava uma evidência consolidada de aceite Care 2.0, corrigida aqui documentalmente. People 2.0 está registrado em `docs/design/product-evolution-04-implementation.md`.
- CI remoto no HEAD inicial [run 47893380554](https://github.com/FelipeAlves4/koinon/actions/runs/47893380554): quatro jobs verdes (`quality`, `infrastructure`, `isolated-sql`, `auth-stack-smoke`). O job auth-smoke inicia Supabase/Postgres/Auth descartáveis e aplica migrations; não é aplicação remota. O workflow ainda não cobre contratos 06.

## Relações encontradas

| Domínio | Fonte de verdade observada | Relação com 06 |
|---|---|---|
| People | `people`, consentimentos/preferências, RPCs da área e membership Supabase | pessoa permanece registro único e tenant-scope; formulário não grava tabela anonimamente |
| Care | `journeys` (instância fixa por pessoa), `care_tasks`, visitas e históricos | continua dono da instância e do trabalho humano; referencia snapshot em 06B |
| Flow | automações de comunicação e outbox de mensagem | não é editor nem executor geral de jornada; ação de mensagem fica preparada/simulada |
| Dashboard e perfil | queries SSR por `organization_id` e autorização existente | tarefas e próxima ação refletem writes Care reais |
| Connect/LLM | gateway opcional e deterministic-first ADR 0012 | futuro sugere rascunho; sem publicar ou agir |
| Celery/RabbitMQ/Redis | stack interna e job diagnóstico/retry; cache read-only presente | CI prova worker disponível, não que serve para fila Care. Adotar só após contrato 06C |
| RLS/RPC/auditoria | membership helper, RPCs protegidas e histórico por organização | preservar; ação usa escopo mínimo e audita sem payload pessoal |

Mapa e contrato: [ADR Care/Flow](../architecture/adr/0014-care-flow-journeys.md), [eventos](../architecture/contracts/flow-events.md), [versionamento](../architecture/contracts/journey-versioning.md), [Forms/QR](../architecture/contracts/forms-qr.md).

## Pesquisa competitiva — fontes consultadas em 2026-12-08

| Produto/fonte | Evidência pública consultada | O que informa | Limite |
|---|---|---|---|
| Navidi | [site oficial](https://www.navidi.app/) apresenta trilhos de cuidado por dias/semanas, tarefas distribuídas, WhatsApp, histórico unificado, permissões, onboarding/planilha e QR de WhatsApp | ligação pessoa→jornada→tarefa e entrada com baixa fricção são valor de categoria; separar tarefa interna de comunicação externa | material de marketing; QR divulgado é de conexão de WhatsApp e não comprova QR de cadastro. Sem demo pública observável; claims de crescimento/segurança não foram verificados |
| Planning Center People | [criar workflow](https://help.planningcenter.com/en/139204-create-a-workflow.html), [visão geral](https://help.planningcenter.com/en/139203-workflow-overview.html), [acompanhar card](https://help.planningcenter.com/en/139209-follow-a-card-through-a-workflow.html), [automations](https://help.planningcenter.com/en/144357-automations-in-people.html) | passos humanos; atribuição, instrução, prazo, snooze, pular/retornar e histórico; entrada manual/lista/form; automações podem falhar e precisam de notificação | documentação pública; capacidades/licenças variam e não foram experimentadas em conta |
| HubSpot Workflows | [gatilhos](https://knowledge.hubspot.com/workflows/set-your-workflow-enrollment-triggers), [ações/delays/branches](https://knowledge.hubspot.com/workflows/choose-your-workflow-actions) | separar evento/filtro/manual/agendado, reinscrição, placeholders, publicação e waits/branches | CRM geral; planos e limites não devem ser importados |
| Attio | [visão workflows](https://attio.com/help/reference/automations/workflows/overview-of-workflows), [execuções/falhas](https://attio.com/help/reference/automations/workflows/troubleshooting-workflows) | gatilho + passos, visualização passo a passo, retry/cancel/pause e tentativas vinculadas à versão original | canvas geral aumenta complexidade; não há necessidade de ramo confirmada |
| n8n | [execuções e retry](https://docs.n8n.io/workflows/executions/all-executions/) | falhas pedem estado, histórico e política de retry explícita | ferramenta de integração geral; referência, não executor a embutir |
| ChurchTools | [routines](https://churchtools.academy/en/help/churchtools-modules/routines-groups/understanding-routines/) | rotinas modelam processos e alteram outros registros segundo papel/status | documentação de academia; particularidades variam |
| React Flow | [acessibilidade](https://reactflow.dev/learn/advanced-use/accessibility), [performance](https://reactflow.dev/learn/advanced-use/performance) | canvas oferece teclado e ARIA customizável, mas exige cuidar de nós, arestas, foco, localização e renders | não justifica canvas para fluxo linear sem ramificações aprovadas |
| Linear | [automações](https://linear.app/docs/automations), [atalhos](https://linear.app/docs/keyboard-shortcuts) | ações contextuais e operação rápida inspiram clareza | inspiração, sem reproduzir interface; não foi verificado em conta |
| Supabase | [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [proteção de dados](https://supabase.com/docs/guides/database/secure-data) | políticas no Postgres com `auth.uid()` e JWT integram autorização ponta a ponta | docs não confirmam configuração remota deste projeto |
| WCAG | [WCAG 2.2](https://www.w3.org/TR/WCAG22/) | foco, alvo, contraste, reflow e teclado; arraste requer alternativa | critério normativo; esta entrega não declara conformidade da UI |
| WhatsApp | [Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api/), [Business Messaging Policy](https://business.whatsapp.com/policy) | canal externo depende de contrato de plataforma, finalidade e política atual | nenhum envio ou prova de consentimento foi executado; integração segue simulada/desativada |

As páginas podem mudar. O material público permite avaliar conceitos, mas não é teste do produto concorrente nem validação com igrejas. Não foram enviados dados do projeto aos sites.

## Decisões de produto e engenharia

- Começar por editor vertical; nenhuma biblioteca de canvas adicionada.
- Separar definição, versão, etapas, ações e instância; snapshot imutável após publicação. Legados ficam sem vínculo de versão e seguem Care atual.
- Primeira publicação habilita entrada manual e ações de tarefa autorizadas por Care. Gatilhos automáticos esperam produtor/RPC com evento transacional e idempotência.
- `create task` usa tarefa Care existente e aparece na fila/dashboard; não duplica tabela.
- Condições configuráveis e automáticas, prazo assíncrono, retry e execução ficam em 06C após demonstrar outbox/claim/recovery. Sem Celery Beat até haver responsabilidade operacional, persistência e dedupe.
- Sem código arbitrário; sem Gemini para regras; sem WhatsApp real; sem formulário público ou escrita anônima.
- Modelos iniciais são rascunhos editáveis, sem pessoas fake ou mensagem acionada. Builder deve explicar ações indisponíveis e oferecer prévia.

## Riscos e limitações

1. `journeys` limita a uma jornada por pessoa; decidir se essa restrição continua ou se instâncias serão normalizadas antes da migration 06B.
2. Schema fixo e frontend usam etapas estáticas; coluna FK/snapshot isolada não conclui 06B.
3. Notas de visita/história precisam ficar fora de eventos e logs.
4. Worker comprovado para diagnóstico/retry, não execução Care com JWT/RLS. Nenhum job real foi criado.
5. Não há screenshots de Flow 2.0 porque o builder ainda não foi implementado. Evidências antigas sintéticas não foram regravadas.
6. Benchmark não substitui entrevista com igreja; modelos e vocabulário são hipóteses.

## Skills e orientações

Skills aplicadas: `koinon-architecture`, `koinon-security`, `koinon-design-system`, `koinon-quality-assurance`. Next.js instalado 16.4.6 consultado em `node_modules/next/dist/docs/01-app/01-getting-started/07-mutating-data.md` e `15-route-handlers.md`: Server Functions podem ser chamadas diretamente por POST e exigem autorização a cada chamada.

Arquivos lidos: `AGENTS.md`, `DESIGN.md`, `UX-CONTRACT.md`, `docs/ARCHITECTURE.md`, `docs/architecture/README.md`, ADRs 0005/0007/0008/0012/0013, `docs/SECURITY.md`, design review/accessibility/components, roadmap, jornadas e migrations/testes Care/Flow.

## Verificações

- Baseline do HEAD inicial: [CI 47893380554](https://github.com/FelipeAlves4/koinon/actions/runs/47893380554), quatro jobs aprovados.
- Esta fase alterou apenas documentação/ADR/contratos; não exigiu testes de código. Migration Care não foi executada local ou remotamente.
- O roteiro SQL Care existente não é atualmente evidência automatizada no CI; 06B deverá executá-lo em banco descartável e adicionar asserts negativos para tenant e versão.
