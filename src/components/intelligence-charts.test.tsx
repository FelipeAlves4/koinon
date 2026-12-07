import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { formatEstimatedCost, IntelligenceCharts, type IntelligenceData } from "./intelligence-charts";

const empty: IntelligenceData = {
  summary: { requests: 0, tokens: null, estimated_cost: null, currency: null,
    success_rate: null, latency_avg: null, latency_p95: null, tool_calls: 0,
    errors: 0, mock_requests: 0, real_requests: 0 },
  daily: [], models: [], organizations: [], organization_total: 0,
};

describe("intelligence dashboard extreme data", () => {
  it("distinguishes absent prices from zero and preserves exact large decimals", () => {
    expect(formatEstimatedCost(null, null)).toBe("Indisponível");
    expect(formatEstimatedCost("0.00010400", "BRL")).toBe("BRL 0,000104");
    expect(formatEstimatedCost("123456789012.12345678", "USD"))
      .toBe("USD 123.456.789.012,12345678");
  });
  it("renders a truthful empty state without a chart", () => {
    const html = renderToStaticMarkup(<IntelligenceCharts data={empty}
      start="2026-12-01" end="2026-12-05"/>);
    expect(html).toContain("Nenhum uso de IA registrado");
    expect(html).not.toContain("Requisições por modelo");
  });
  it("keeps mock and real counts explicit for extreme values", () => {
    const data: IntelligenceData = { ...empty, summary: { ...empty.summary,
      requests: 1_284_000, mock_requests: 1_283_999, real_requests: 1,
      success_rate: 99.9, errors: 1, estimated_cost: null,
    }, organizations: [{ organization_id: "org", name: "Comunidade São João Batista da Região Metropolitana",
      requests: 1_284_000, tokens: null, estimated_cost: null, currency: null,
      errors: 1, last_activity: null }] };
    const html = renderToStaticMarkup(<IntelligenceCharts data={data}
      start="2026-12-01" end="2026-12-05"/>);
    expect(html).toContain("1.284.000");
    expect(html).toContain("Indisponível");
    expect(html).toContain("mock");
  });
});
