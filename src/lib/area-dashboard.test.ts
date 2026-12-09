import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.createClient }));

import { businessToday, getDashboardWork, rankTasks, type DashboardTask } from "./area-dashboard";
import type { AreaContext } from "./area-data";

const context = (role: "gestor" | "colaborador", organizationId = "org-a") => ({
  organization: { id: organizationId, name: "Exemplo" },
  memberships: [{ organization_id: "org-a", role, active: true }],
}) as AreaContext;

describe("operational dashboard queries", () => {
  it("does not query care data for a role without manager access", async () => {
    mocks.createClient.mockClear();
    expect(await getDashboardWork(context("colaborador"))).toBeNull();
    expect(await getDashboardWork(context("gestor", "org-b"))).toBeNull();
    expect(mocks.createClient).not.toHaveBeenCalled();
  });

  it("scopes every query to the authorized organization and mine to the signed-in user", async () => {
    const queries: { table: string; filters: [string, unknown][] }[] = [];
    mocks.createClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: { id: "user-a", is_anonymous: false } } }) },
      from: (table: string) => {
        const query = { table, filters: [] as [string, unknown][] };
        queries.push(query);
        const builder = {
          select: () => builder,
          eq: (field: string, value: unknown) => { query.filters.push([field, value]); return builder; },
          lt: () => builder, neq: () => builder, not: () => builder, or: () => builder, order: () => builder,
          limit: () => builder,
          then: (resolve: (value: { data: []; count: number; error: null }) => unknown) => Promise.resolve(resolve({ data: [], count: 0, error: null })),
        };
        return builder;
      },
    });
    const result = await getDashboardWork(context("gestor"));
    expect(result?.overdueCount).toBe(0);
    expect(queries).toHaveLength(6);
    expect(queries.every(query => query.filters.some(([field, value]) => field === "organization_id" && value === "org-a"))).toBe(true);
    expect(queries[0].filters).toContainEqual(["assigned_user_id", "user-a"]);
  });

  it("prioritizes overdue dates, then due date and priority", () => {
    const task = (id: string, due_date: string | null, priority: DashboardTask["priority"]) => ({ id, due_date, priority }) as DashboardTask;
    expect(rankTasks([task("later", "2026-12-10", "alta"), task("none", null, "alta"), task("late", "2026-12-06", "baixa"), task("same", "2026-12-10", "media")], "2026-12-07").map(item => item.id)).toEqual(["late", "later", "same", "none"]);
    expect(businessToday(new Date("2026-12-08T01:30:00Z"))).toBe("2026-12-07");
  });
});
