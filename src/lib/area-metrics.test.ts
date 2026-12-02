import { describe, expect, it } from "vitest";
import { resolveMetrics } from "./area-metrics";

describe("métricas operacionais", () => {
  it("usa contagens do banco, não a paginação", () => {
    expect(resolveMetrics([
      { count: 128, error: null }, { count: 91, error: null }, { count: 37, error: null },
      { count: 205, error: null }, { count: 72, error: null },
    ])).toEqual({ metrics: { people: 128, members: 91, visitors: 37, journeys: 205, pending: 72 }, unavailable: false });
  });
  it("distingue consulta sem dados de falha", () => {
    const none = Array.from({ length: 5 }, () => ({ count: 0, error: null }));
    expect(resolveMetrics(none).unavailable).toBe(false);
    expect(resolveMetrics([{ count: null, error: { message: "RLS" } }]).unavailable).toBe(true);
  });
});
