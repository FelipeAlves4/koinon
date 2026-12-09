# Quadro de jornadas no Cuidado · plano

**Spec:** pedido aprovado em 2026-12-09 e seção 11 de `docs/design/ux-intelligence-audit-2026-12.md`.

**Restrições:** sem migration, sem RPC novo, sem segundo motor; transição só por `complete_care_journey_step`; versões publicadas intocadas; quadro legado preservado; nenhuma mensagem é enviada nem apresentada como autorizada.

1. `src/domain/journey-board.ts` (+ teste): versões disponíveis, colunas por etapa, filtros de responsável, situação e prazo.
2. `getJourneyInstances`: acrescentar versão e responsável; abertas e encerradas consultadas à parte.
3. `JourneyInstances`: no Cuidado, seletor de jornada e versão, lista/quadro, filtros, contagens, vazios, retorno após concluir e atualização em conflito. No perfil, como hoje.
4. Fixture sintética, Playwright (320 a 1920 px, teclado) e fluxo autenticado (persistência, etapa já concluída, outra organização).

**Review focus:** duas pessoas concluindo a mesma etapa; versão antiga com pessoas após nova publicação; lista de equipe indisponível; mais jornadas que o limite da consulta; etapa sem ninguém.

## Separado, não implementado: reatribuir responsável

Exige revisão de autorização antes de código:

- Migration aditiva com `reassign_care_journey(p_organization_id, p_journey_id, p_expected_assignee, p_assignee)`.
- `assert_people_manager`, `assert_care_assignee`, só jornada personalizada aberta, bloqueio de linha, recusa se o responsável mudou.
- Registro em `care_journey_history` (a ação nova pede revisão da restrição de valores).
- Decidir: as tarefas abertas da etapa mudam de responsável junto?
- Testes SQL entre organizações e papéis.
