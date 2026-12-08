# ADR 0014 — Care como instância canônica das jornadas configuráveis

Status: **proposto para 06A** · 2026-12-08

## Contexto

Care já mantém `public.journeys` por pessoa, tarefas em `care_tasks`, responsáveis, prazos e históricos auditáveis. Flow já mantém automações de comunicação em `communication_automations` e execuções simuladas em `communication_outbox`, com consentimento revalidado, idempotência e trilha de tentativas. Esses domínios têm finalidade e ciclo de vida diferentes. A fase 06 precisa oferecer definições configuráveis sem criar outra instância de cuidado, outro dispatcher nem alterar silenciosamente jornadas em andamento.

O schema atual de `journeys` é uma instância única por pessoa (`UNIQUE (organization_id, person_id)`) e a UI assume um conjunto fixo de etapas. A migration `20261204184811_koinon_flow_commercial_automations.sql` automatiza mensagens; não é um construtor de jornada de cuidado. O frontend de área autenticada lê com sessão SSR e RLS e grava por RPC; o seed LocalStorage é somente demonstração.

## Decisão proposta

1. Care segue como fonte canônica das instâncias de acompanhamento de pessoas, tarefas, responsáveis e histórico. Flow permanece dono apenas da automação de comunicação já existente; não ganha um segundo motor de jornadas.
2. Definição publicada passa a ser imutável e versionada. Rascunho é editável; publicação cria snapshot numerado. Instâncias existentes guardam a versão usada ao entrar e não mudam quando uma versão posterior for publicada.
3. A versão contém etapas ordenadas, prazos relativos e ações tipadas da allowlist. Configuração usa estrutura validada, sem código, SQL, URL arbitrária ou execução de comando. A primeira UI usa uma lista vertical com mover para cima/baixo e prévia; React Flow não será adicionado nesta entrega.
4. Compatibilidade é aditiva. Jornadas legadas permanecem legíveis e editáveis no fluxo Care atual. A vinculação a versão nova é explícita e não converte automaticamente os IDs antigos de etapa.
5. A inserção manual é o primeiro gatilho configurável apenas quando respaldada por RPC de Care com membership, papel e organização já resolvidos. Gatilhos de visitante/evento/formulário só podem ser ativados quando evento transacional, origem e idempotência estiverem definidos. Forms/QR ficam para fase posterior.
6. A execução 06C deve usar contratos/RPCs de Care e a outbox já aprovada quando apropriado. Ações de tarefa reaproveitam `save_care_task`; comunicação permanece simulada. O worker Celery atual só será adotado se puder consumir uma outbox durável com claim concorrente, tentativas limitadas e escopo de organização explícito. Nenhum scheduler novo será introduzido nesta ADR.
7. Toda leitura/escrita usa cliente Supabase SSR com JWT do usuário e RLS; RPCs `SECURITY DEFINER` ficam restritas, com `search_path=''`, checagem explícita de membership ativo, papel, organização, pessoa e responsável. Nenhuma service role genérica.

## Decisão aprovada na 06B (2026-12-08)

Cada pessoa pode ter a jornada legada e, além dela, **no máximo uma jornada versionada aberta**. Concluída ou encerrada, ela permite nova entrada. Jornadas legadas não são convertidas. Aprovada pelo responsável do projeto; o restante deste ADR segue como proposto.

## Modelo alvo (06B/06C)

```mermaid
flowchart LR
  D[Definição Care] --> V[Versão publicada imutável]
  V --> S[Etapas e ações tipadas]
  V --> I[Instância Care existente]
  I --> T[Tarefas care_tasks]
  I --> H[care_journey_history]
  E[Eventos permitidos] --> O[Outbox durável, se aprovada]
  O --> X[Executor determinístico limitado]
  X --> T
  X --> H
```

Não se propõe renomear ou substituir `journeys`, `care_tasks`, `care_journey_history`, pessoas, consentimentos ou `communication_outbox`. A implementação de 06B deve decidir nomes definitivos após revisar todas as migrations e tipos gerados.

## Alternativas avaliadas

- **Fazer Care e Flow concorrentes:** rejeitada; duplicaria instâncias, tarefas, histórico e autorização.
- **Editar regras em andamento in-place:** rejeitada; muda o comportamento de uma pessoa sem trilha explicável.
- **Canvas React Flow na primeira versão:** adiado; o fluxo linear, pequeno e com ação equivalente de teclado é mais simples de aprender, testar em mobile e manter. React Flow oferece teclado e nomes ARIA customizáveis, mas também exige cuidar de nós, arestas, foco, localização e re-renderização; não há necessidade operacional confirmada de ramificações nesta fase.
- **Acionar Gemini para regras:** rejeitada; condições, prazos, tarefas e transições são determinísticos. Connect poderá sugerir rascunhos no futuro, sem publicar ou executar.
- **Novo worker/scheduler agora:** rejeitado; Care ainda não publica uma fila de execução de jornada. O outbox de Flow é de mensagens e não deve ser reutilizado como se fosse fila genérica sem contrato.

## Consequências e critérios para aceitar a implementação

- Versões antigas continuam reproduzíveis e identificáveis no histórico da instância.
- Publicação/entrada deve ser atômica, auditada e idempotente; uma pessoa não pode receber duas instâncias ativas incompatíveis por corrida.
- Rascunho não executa ações. Publicação não dispara comunicação. Modelos não criam pessoas.
- Reordenação oferece botões/controles acessíveis, sem depender de drag and drop.
- Antes de status **aceito**, 06B precisa adicionar migration aditiva, testes de duas organizações e papéis, rollback/compatibilidade e UI de criação/edição/publicação. 06C precisa de integração durável, retentativas limitadas, cancelamento e prova de evento duplicado sem tarefa duplicada.

## Evidência

Auditoria local em 2026-12-08: migrations Care e Flow, RPCs/actions e telas de `src/app/area`, `src/components/care-panel.tsx`, dashboard e perfil People. O CI do HEAD `f1bbc287d98f4208d09ff16bbf385aed20916816` concluiu com sucesso quatro jobs; isso é baseline, não teste deste ADR. Fontes de benchmark e limites constam em `docs/design/product-evolution-06-implementation.md`.
