/** A count that is either known, a lower bound, or unavailable (`value: null`). Never a silent zero. */
export type Count = { value: number | null; atLeast: boolean };

export type CareOverviewInput = {
  /** Open custom journeys. `null` means the query failed. */
  custom: { personId: string }[] | null;
  customTruncated: boolean;
  /** Legacy journeys of any stage. `null` means the query failed. */
  legacy: { personId: string; stage: string }[] | null;
  /** The legacy list was cut off (more rows exist than were returned). */
  legacyTruncated?: boolean;
  visitors: number | null;
  visitorsTruncated?: boolean;
  pendingTasks: number | null;
  overdueTasks: number | null;
};

export type CareOverview = { people: Count; custom: Count; legacy: Count; both: Count; visitors: Count; pendingTasks: Count; overdueTasks: Count };

const exact = (value: number | null): Count => ({ value, atLeast: false });

/** People are counted once across both engines; tasks and visitors keep their own unit. */
export function careOverview(input: CareOverviewInput): CareOverview {
  const custom = input.custom && new Set(input.custom.map(item => item.personId));
  const legacy = input.legacy && new Set(input.legacy.filter(item => item.stage !== "integrado").map(item => item.personId));
  const lower = input.customTruncated || Boolean(input.legacyTruncated);
  const both = custom && legacy ? [...custom].filter(id => legacy.has(id)).length : null;
  return {
    people: custom && legacy ? { value: new Set([...custom, ...legacy]).size, atLeast: lower } : exact(null),
    custom: { value: custom ? custom.size : null, atLeast: Boolean(custom) && input.customTruncated },
    legacy: { value: legacy ? legacy.size : null, atLeast: Boolean(legacy) && Boolean(input.legacyTruncated) },
    both: { value: both, atLeast: both !== null && lower },
    visitors: { value: input.visitors, atLeast: input.visitors !== null && Boolean(input.visitorsTruncated) },
    pendingTasks: exact(input.pendingTasks),
    overdueTasks: exact(input.overdueTasks),
  };
}

export const formatCount = (count: Count) => count.value === null ? "—" : count.atLeast ? `pelo menos ${count.value}` : String(count.value);

/** `today` is `YYYY-MM-DD`; dates compare as text. */
export function visitorsInLast30Days(people: { status: string; created_at: string }[], today: string): number {
  const from = new Date(`${today}T12:00:00Z`);
  from.setUTCDate(from.getUTCDate() - 30);
  const limit = from.toISOString().slice(0, 10);
  return people.filter(person => person.status === "visitante" && person.created_at.slice(0, 10) >= limit).length;
}
