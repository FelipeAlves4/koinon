# Handoff entre agentes

Sobrescrever as seções ao concluir cada tarefa (skill `agent-handoff`). O histórico fica no git. Não registrar segredos nem dados pessoais.

## Agente anterior

Claude Code (Sonnet 5.5). Skills: `koinon-architecture`, `koinon-security`, `koinon-database`, `koinon-design-system`, `koinon-quality-assurance`, `agent-handoff`.

## Commit de referência

Base: `5d30a7a`. Entrega: commit `feat(care): journey builder MVP` na branch `launch/journey-builder-mvp`.

## Última entrega

06B MVP: construtor de jornadas versionadas, modelos, inserção manual, Cuidado, perfil e Dashboard. Uma migration aditiva. Nada remoto foi alterado.

## Testes aprovados

- Local: Vitest 91; `typecheck`, `lint`; Playwright `tests/journey-builder.spec.ts` (2). Build: conferir no CI.
- Só no CI: `care_journey_builder.sql`, `care_journey_concurrency.sh`, fluxo autenticado. Conferir o run do push.

## Decisões

- Instâncias em `public.journeys`; uma legada e no máximo uma versionada aberta por pessoa (confirmar no ADR 0014).
- Etapas concluídas manualmente; sem worker ou mensagens.
- CI passa a disparar em `launch/**`.

## Pendências

- Aplicar a migration (operador), antes do deploy da aplicação.
- AUTH-01C.2.

## Arquivos prioritários

`docs/design/product-evolution-06b-implementation.md`, `supabase/migrations/20261209150000_care_journey_builder.sql`, `src/app/area/jornadas/`.

## Próxima ação

Confirmar o CI; revisar e planejar a aplicação hospedada; depois, Forms e QR.

## Bloqueios

Aplicação hospedada e homologação Firebase dependem do operador.
