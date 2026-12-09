import type { JourneyStep } from "./care-journey";

export type Situation = "open" | "completed" | "cancelled";
export type BoardInstance = {
  id: string; versionId: string; journeyName: string; version: number; currentStepId: string; steps: JourneyStep[];
  dueDate: string | null; state: Situation; assigneeId: string | null;
};
export type PublishedVersion = { versionId: string; name: string; number: number; steps: JourneyStep[] };
export type BoardFilters = { versionId: string; assignee: string; situation: Situation | "all"; due: "all" | "late" | "week" | "none" };

export const noFilters: BoardFilters = { versionId: "all", assignee: "all", situation: "open", due: "all" };

/** Dates are `YYYY-MM-DD`, so text comparison is date order. */
export const isLate = (item: Pick<BoardInstance, "state" | "dueDate">, today: string) => item.state === "open" && item.dueDate !== null && item.dueDate < today;

/** Current published versions first, then older ones that still have people. Each keeps its own steps. */
export function journeyVersions(published: PublishedVersion[], instances: BoardInstance[]) {
  const label = (name: string, number: number) => `${name} · versão ${number}`;
  const versions = new Map(published.map(item => [item.versionId, { versionId: item.versionId, label: label(item.name, item.number), steps: item.steps }]));
  for (const item of instances) {
    if (!versions.has(item.versionId)) versions.set(item.versionId, { versionId: item.versionId, label: `${label(item.journeyName, item.version)} (anterior)`, steps: item.steps });
  }
  return [...versions.values()];
}

export function filterInstances<T extends BoardInstance>(items: T[], filters: BoardFilters, today: string): T[] {
  const weekEnd = new Date(`${today}T12:00:00Z`);
  weekEnd.setUTCDate(weekEnd.getUTCDate() + 7);
  const limit = weekEnd.toISOString().slice(0, 10);
  return items.filter(item =>
    (filters.versionId === "all" || item.versionId === filters.versionId)
    && (filters.assignee === "all" || (filters.assignee === "none" ? !item.assigneeId : item.assigneeId === filters.assignee))
    && (filters.situation === "all" || item.state === filters.situation)
    && (filters.due === "all"
      || (filters.due === "late" ? isLate(item, today)
        : item.state === "open" && (filters.due === "none" ? item.dueDate === null : item.dueDate !== null && item.dueDate >= today && item.dueDate <= limit))));
}

export const boardColumns = <T extends BoardInstance>(steps: JourneyStep[], items: T[]) =>
  steps.map(step => ({ step, items: items.filter(item => item.currentStepId === step.id) }));
