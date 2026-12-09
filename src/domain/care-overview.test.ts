import { describe, expect, it } from "vitest";
import { careOverview, formatCount, visitorsInLast30Days, type CareOverviewInput } from "./care-overview";

const base: CareOverviewInput = { custom: [], customTruncated: false, legacy: [], visitors: 0, pendingTasks: 0, overdueTasks: 0 };

describe("careOverview", () => {
  it("counts a person in both engines once", () => {
    const o = careOverview({ ...base, custom: [{ personId: "p1" }, { personId: "p2" }], legacy: [{ personId: "p2", stage: "contato-pendente" }, { personId: "p3", stage: "primeira-visita" }] });
    expect(o.people.value).toBe(3);
    expect(o.custom.value).toBe(2);
    expect(o.legacy.value).toBe(2);
    expect(o.both.value).toBe(1);
  });

  it("ignores legacy people who are already integrated", () => {
    const o = careOverview({ ...base, legacy: [{ personId: "p1", stage: "integrado" }, { personId: "p2", stage: "discipulado" }] });
    expect(o.legacy.value).toBe(1);
    expect(o.people.value).toBe(1);
  });

  it("never reports a total when a source is unavailable", () => {
    const o = careOverview({ ...base, custom: null, legacy: [{ personId: "p1", stage: "integracao" }] });
    expect(o.people.value).toBeNull();
    expect(o.custom.value).toBeNull();
    expect(o.both.value).toBeNull();
    expect(o.legacy.value).toBe(1);
    const none = careOverview({ ...base, legacy: null, custom: [{ personId: "p1" }] });
    expect(none.people.value).toBeNull();
    expect(none.custom.value).toBe(1);
  });

  it("marks a truncated custom list as at least", () => {
    const o = careOverview({ ...base, custom: [{ personId: "p1" }], customTruncated: true, legacy: [{ personId: "p2", stage: "integracao" }] });
    expect(o.custom.atLeast).toBe(true);
    expect(o.people.atLeast).toBe(true);
    expect(o.both.atLeast).toBe(true);
    expect(o.legacy.atLeast).toBe(false);
  });

  it("marks legacy and visitor counts as lower bounds when their queries were cut off", () => {
    const o = careOverview({ ...base, custom: [{ personId: "p1" }], legacy: [{ personId: "p2", stage: "integracao" }], legacyTruncated: true, visitors: 3, visitorsTruncated: true });
    expect(o.legacy.atLeast).toBe(true);
    expect(o.people.atLeast).toBe(true);
    expect(o.both.atLeast).toBe(true);
    expect(o.visitors.atLeast).toBe(true);
    expect(o.custom.atLeast).toBe(false);
  });

  it("passes task and visitor counts through, null stays null", () => {
    const o = careOverview({ ...base, visitors: 4, pendingTasks: 7, overdueTasks: null });
    expect([o.visitors.value, o.pendingTasks.value, o.overdueTasks.value]).toEqual([4, 7, null]);
  });
});

describe("formatCount", () => {
  it("formats unavailable, exact and lower-bound counts", () => {
    expect(formatCount({ value: null, atLeast: false })).toBe("—");
    expect(formatCount({ value: 7, atLeast: false })).toBe("7");
    expect(formatCount({ value: 500, atLeast: true })).toBe("pelo menos 500");
  });
});

describe("visitorsInLast30Days", () => {
  const people = [
    { status: "visitante", created_at: "2026-12-01T10:00:00Z" },
    { status: "visitante", created_at: "2026-10-01T10:00:00Z" },
    { status: "arquivado", created_at: "2026-12-02T10:00:00Z" },
    { status: "membro", created_at: "2026-12-02T10:00:00Z" },
  ];
  it("counts only visitors created within 30 days", () => expect(visitorsInLast30Days(people, "2026-12-09")).toBe(1));
});
