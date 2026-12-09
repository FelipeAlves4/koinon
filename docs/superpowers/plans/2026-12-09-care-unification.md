# Cuidado Pastoral unificado — Plano de implementação

> **Para agentes:** use superpowers:executing-plans (ou subagent-driven-development). Passos usam `- [ ]`.

**Meta:** uma página de Cuidado com cabeçalho único, indicadores corretos e abas Acompanhamentos, Tarefas e Histórico.

**Arquitetura:** funções puras em `src/domain/care-overview.ts` calculam os indicadores; um componente cliente `CareWorkspace` compõe cabeçalho, indicadores e abas, reaproveitando `JourneyInstances` (jornadas personalizadas) e o quadro legado extraído de `CarePanel`. A página servidor passa a buscar contagens exatas de tarefas. Sem migration, sem RPC novo.

**Stack:** Next.js 16 App Router, React, Supabase (RLS), Vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-09-care-unification-design.md`

## Restrições globais
- Antes de tocar em Next.js, ler o guia local em `node_modules/next/dist/docs/` (AGENTS.md).
- Visual: ler `DESIGN.md`, `UX-CONTRACT.md` e `docs/design/`; skills `koinon-design-system` e `frontend-design:frontend-design`. Impeccable: só o roteiro manual; **não executar o binário nem hooks não aprovados**.
- Copy em pt-BR, sem jargão técnico, sem UUID visível.
- Não alterar migrations existentes; nenhuma flag, disparo, deploy ou merge.
- Segurança: RLS e `organization_id` em toda consulta; usar só RPCs existentes (`save_care_task`, `set_care_task_status`, `move_care_journey`, `complete_care_journey_step`).
- Concluir jornada personalizada **nunca** é "integrada"; taxa de integração só na visão legada.
- Terminar com `git diff --check` e atualizar `docs/ai/HANDOFF.md` no mesmo commit.

## Foco de revisão (falhas prováveis)
1. Pessoa nas duas jornadas conta **uma** vez em "Pessoas em acompanhamento".
2. Consulta de jornadas ou tarefas falha: indicador mostra "—", nunca 0.
3. 500 jornadas abertas (limite): indicador diz "pelo menos 500" e a tela avisa.
4. Organização sem nenhuma jornada: estado vazio com próximo passo, sem seletor vazio.
5. Organização só com legado: a visão legada abre como padrão; só com personalizadas: legado fica disponível mas não é o padrão.
6. Usuário sem permissão de gerir pessoas: não vê jornadas personalizadas nem aba de histórico de jornadas.

## Estrutura de arquivos
- Criar `src/domain/care-overview.ts` + `care-overview.test.ts` — indicadores puros.
- Criar `src/components/care-tasks.tsx` + teste — lista de tarefas, diálogo "Nova tarefa", concluir/cancelar.
- Criar `src/components/care-legacy-board.tsx` — quadro legado e seus filtros (extraído de `care-panel.tsx`).
- Criar `src/components/care-workspace.tsx` + teste — cabeçalho, indicadores, abas, seletor de visão, histórico.
- Modificar `src/components/care-panel.tsx` (removido ao fim; `care-panel.test.tsx` migra para o quadro legado), `src/app/area/[module]/page.tsx` (ramo `cuidado`), `src/app/globals.css` (estilos `.care-*`).
- Criar `src/app/visual-test/cuidado/page.tsx` e `tests/care-unified.spec.ts`.

---

### Tarefa 1: Indicadores puros

**Arquivos:** criar `src/domain/care-overview.ts`; teste `src/domain/care-overview.test.ts`.

**Interfaces — produz:**
```ts
export type Count = { value: number | null; atLeast: boolean };
export type CareOverviewInput = {
  custom: { personId: string }[] | null;          // jornadas personalizadas abertas; null = consulta falhou
  customTruncated: boolean;
  legacy: { personId: string; stage: string }[] | null; // todas as legadas; null = falhou
  visitors: number | null;                        // visitantes dos últimos 30 dias
  pendingTasks: number | null; overdueTasks: number | null;
};
export type CareOverview = { people: Count; custom: Count; legacy: Count; both: Count; visitors: Count; pendingTasks: Count; overdueTasks: Count };
export function careOverview(input: CareOverviewInput): CareOverview;
export const formatCount: (count: Count) => string; // "—", "12" ou "pelo menos 12"
```

- [ ] **Passo 1: testes que falham** (nomes e asserções): `counts a person in both engines once` (custom p1,p2 + legacy p2 `contato-pendente`,p3 → people 3, custom 2, legacy 2, both 1); `ignores legacy integrado` (stage `integrado` não conta); `never reports a total when a source is unavailable` (custom null → people/custom/both `value null`; legacy ainda calculado); `marks a truncated custom list as at least` (`customTruncated` → people e custom `atLeast: true`); `formatCount` devolve `"—"`, `"7"`, `"pelo menos 500"`; `completed custom journeys are not an input` (tipo não aceita encerradas — teste de tipo via `// @ts-expect-error`).
- [ ] **Passo 2:** `npx vitest run src/domain/care-overview.test.ts` → FALHA (módulo ausente).
- [ ] **Passo 3:** implementar `careOverview` com `Set` de `personId`; `both` = interseção; qualquer fonte nula zera o valor dependente.
- [ ] **Passo 4:** mesmo comando → PASSA.
- [ ] **Passo 5:** `git add` e commit `feat(care): unified overview counts`.

### Tarefa 2: Tarefas extraídas, com vínculo a jornadas personalizadas

**Arquivos:** criar `src/components/care-tasks.tsx`, `care-tasks.test.tsx`; modificar `src/components/care-panel.tsx` (remover `TaskRow`, `TaskDialog`).

**Interfaces:**
- Consome: `CareTask`, `CarePerson` (de `care-panel.tsx`; mover os tipos para `src/components/care-types.ts` e reexportar), `saveCareTask`, `setCareTaskStatus`.
- Produz:
```ts
export type TaskJourneyOption = { id: string; personId: string; label: string }; // "Nome — Jornada · etapa" ou "Nome — Legado · etapa"
export function CareTasks(props: { organizationId: string; people: CarePerson[]; tasks: CareTask[]; journeyOptions: TaskJourneyOption[]; assignees: {id:string;label:string}[] | null; currentUserId: string; truncated: boolean }): JSX.Element;
export function NewTaskButton(props: { organizationId: string; people: CarePerson[]; journeyOptions: TaskJourneyOption[] }): JSX.Element;
```

- [ ] **Passo 1: testes** (renderToStaticMarkup, mock das actions): `lists pending tasks first with person and due date`; `offers custom and legacy journeys of the chosen person only` (select de jornada filtrado por pessoa no cliente; opção "Sem vínculo direto" sempre presente); `filters by status and owner` (grupo "Filtros das tarefas" com Situação: Pendentes/Concluídas/Canceladas/Todas e Responsável); `warns when the list is truncated`; `empty state says no pending tasks`.
- [ ] **Passo 2:** rodar `npx vitest run src/components/care-tasks.test.tsx` → FALHA.
- [ ] **Passo 3:** implementar movendo `TaskRow`/`TaskDialog` sem mudar as actions; trocar o select de jornada por um filtrado pela pessoa escolhida (estado local); concluir e cancelar continuam via `setCareTaskStatus` (form com `taskId`, `organizationId`, `status`). Mostrar erro da action em `role="alert"`.
- [ ] **Passo 4:** passa; `npx vitest run src/components/care-panel.test.tsx` ainda passa.
- [ ] **Passo 5:** commit `feat(care): tasks tab with custom journey links`.

### Tarefa 3: Quadro legado extraído

**Arquivos:** criar `src/components/care-legacy-board.tsx`; migrar `care-panel.test.tsx` → `care-legacy-board.test.tsx` (mesmas duas asserções de responsável); apagar `care-panel.tsx` ao final.

**Interfaces:**
```ts
export function CareLegacyBoard(props: { organizationId: string; currentUserId: string; assignees: Assignee[] | null; people: CarePerson[]; journeys: CareJourney[]; tasks: CareTask[] }): JSX.Element;
```
Mantém filtros próprios (congregação, responsável, etapa; período deixa de existir aqui porque visitantes saem do quadro) e o resumo de etapas e a taxa "Integradas ÷ acompanhamentos legados". Sem cabeçalho, sem indicadores globais, sem lista de tarefas.

- [ ] **Passo 1:** testes: `shows the integration rate only here and names it legacy`; `keeps owner select by name`; `has exactly one filter bar`; `drag, select and assign still call moveCareJourney`.
- [ ] **Passo 2:** falha → **Passo 3:** mover código; **Passo 4:** passa; **Passo 5:** commit `refactor(care): extract the legacy board`.

### Tarefa 4: Área de trabalho unificada

**Arquivos:** criar `src/components/care-workspace.tsx`, `care-workspace.test.tsx`; modificar `src/app/globals.css`.

**Interfaces:**
```ts
export function CareWorkspace(props: {
  organizationId: string; currentUserId: string; canManage: boolean;
  overview: CareOverview;
  customSlot: React.ReactNode | null;      // <JourneyInstances …/> ou null se indisponível/sem permissão
  customAvailable: boolean; hasCustom: boolean; hasLegacy: boolean;
  legacy: Parameters<typeof CareLegacyBoard>[0];
  tasks: Omit<Parameters<typeof CareTasks>[0], "organizationId"|"people"|"journeyOptions"|"assignees"|"currentUserId"> & {...mesmos};
  history: { journeys: JourneyInstance[] | null; truncated: boolean };
}): JSX.Element;
```
Estrutura: `<header>` único (título "Cuidado pastoral", subtítulo, `NewTaskButton`); `section` de indicadores com `aria-label="Indicadores de cuidado"` e legenda de unidade em cada cartão; `role="tablist"` com **Acompanhamentos**, **Tarefas**, **Histórico** (setas e Home/End; URL `?aba=` opcional fica fora); em Acompanhamentos, `role="group"` "Visualização" com botões `aria-pressed` "Jornadas personalizadas" e "Acompanhamento legado". Padrão: personalizadas se `canManage && customAvailable`, exceto quando `hasLegacy && !hasCustom` → legado.
Histórico: jornadas personalizadas encerradas (concluída/encerrada, nome, versão, etapa final) e tarefas concluídas/canceladas, em duas listas rotuladas; aviso de limite (100).

- [ ] **Passo 1: testes:** `renders one header and one set of indicators`; `shows 3 when a person is in both journeys once` (via `overview`); `shows — for unavailable counts`; `default view is custom when it has people`; `default view is legacy when only legacy exists`; `legacy board is not rendered in the custom view` (sem coluna "Primeira visita"); `non managers only see the legacy view and no history of custom journeys`; `completed custom journey is labelled Concluída, never Integrado`; `history lists closed journeys and finished tasks`; `empty organization shows next step`.
- [ ] **Passo 2:** falha → **Passo 3:** implementar; CSS reaproveita `.care-*`, remove duplicações (`.care-heading` único, barra de filtros só por visão); reflow a 320 px sem rolagem horizontal; alvos de toque ≥ 44 px; foco visível; `prefers-reduced-motion` respeitado. **Passo 4:** passa; **Passo 5:** commit `feat(care): unified care workspace`.

### Tarefa 5: Carga de dados da página

**Arquivos:** modificar `src/app/area/[module]/page.tsx` (ramo `cuidado`, linhas ~42-70).

- [ ] **Passo 1: teste** em `src/lib/care-overview-load.test.ts` (função pura `visitorsInLast30Days(people, today)` exportada de `care-overview.ts`): `counts only visitors created within 30 days` e `excludes archived`.
- [ ] **Passo 2:** falha → **Passo 3:** implementar a função; na página, trocar a consulta de tarefas por: lista (`.limit(300)`, ordem por prazo; truncada se vier 300), mais duas contagens `head: true, count: "exact"` (pendentes; pendentes com `due_date < businessToday()`); manter a consulta legada (`definition_version_id is null`), que agora alimenta só o quadro legado e o `overview.legacy`. `journeyOptions` = legadas + instâncias abertas personalizadas (`Nome — Jornada · etapa N: título`). Erros de contagem viram `null`, não 0. Manter a mensagem de indisponibilidade geral quando pessoas ou tarefas falham.
- [ ] **Passo 4:** `npx vitest run` do conjunto de cuidado passa; `npm run typecheck && npm run lint` limpos.
- [ ] **Passo 5:** commit `feat(care): load unified overview data`.

### Tarefa 6: Cenários, Playwright e capturas

**Arquivos:** criar `src/app/visual-test/cuidado/page.tsx` (sintético, `?cenario=legado|personalizado|ambos|nenhum|mesma-pessoa|indisponivel`, mesmo padrão de `src/app/visual-test/jornadas/page.tsx`) e `tests/care-unified.spec.ts`.

- [ ] **Passo 1:** spec com: um teste por cenário (indicadores esperados; "mesma-pessoa" mostra 1; "indisponivel" mostra "—"); teclado nas abas e no seletor; criar/concluir/cancelar tarefa (actions simuladas como em `journey-board.spec.ts`); sem rolagem de página em 320, 375, 768, 1280, 1920; capturas desktop e mobile em `docs/evidence/care-unification/`.
- [ ] **Passo 2:** `npx playwright test tests/care-unified.spec.ts` → FALHA antes da página; **Passo 3:** criar página; **Passo 4:** passa.
- [ ] **Passo 5:** rodar o fluxo autenticado sintético existente (`tests/flow.spec.ts`, `phase03b3-auth.spec.ts`) se houver Docker local; se não, registrar como pulado e confiar nos jobs do CI. Restaurar capturas em `docs/` que não sejam desta tarefa.
- [ ] **Passo 6:** isolamento entre organizações e permissões: testes Vitest da carga garantem `.eq("organization_id", …)` em cada consulta nova (padrão de `src/lib/area-dashboard.test.ts`); RLS já coberta pelos testes SQL existentes (rodar só em stack local descartável, se disponível). Commit.

### Tarefa 7: Fechamento

- [ ] Rodar `npm test`, `npm run typecheck`, `npm run lint`, `npm run build`, `pytest -c backend/pyproject.toml` e `git diff --check`; relatar só o que rodou.
- [ ] Atualizar `docs/ai/HANDOFF.md`, `docs/ai/PROJECT-STATE.md` e `docs/design/ux-intelligence-audit-2026-12.md` (limitação: tarefa liga à jornada, não à etapa; sem edição de tarefa).
- [ ] Commit `feat(care): unify the care experience` e, se o usuário pedir, push para acionar os quatro jobs do CI. Sem merge nem deploy.

## Autorrevisão
Cobertura da spec: cabeçalho (T4), indicadores e unidades (T1, T4, T5), conclusão ≠ integração (T3, T4), abas (T4), personalizadas como principal e legado selecionável (T4), sem duplicação de quadros/filtros (T3, T4), tarefas e vínculo (T2), versões/histórico/transições preservados (reuso de `JourneyInstances` e `complete_care_journey_step`, T4), truncamento (T1, T5), validação e capturas (T6, T7).
