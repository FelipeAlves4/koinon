import { describe, expect, it } from "vitest";
import { buildFinanceCsv, formatBrlCents, parseBrlCents } from "./finance";

describe("financial amounts", () => {
  it("parses Brazilian amounts precisely", () => {
    expect(parseBrlCents("1.234,56")).toBe(BigInt("123456"));
    expect(parseBrlCents("0,01")).toBe(BigInt("1"));
    expect(parseBrlCents("9999999999,99")).toBe(BigInt("999999999999"));
    expect(formatBrlCents("123456")).toBe("R$ 1.234,56");
    expect(formatBrlCents(-BigInt("101"))).toBe("−R$ 1,01");
  });

  it.each(["0", "0,00", "1.234.56", "1.2", "1,234", "-1,00", "1e3", "10,00foo", "10000000000,00"])
    ("rejects invalid or out-of-range input %s", value => {
      expect(() => parseBrlCents(value)).toThrow();
    });
});

describe("CSV export", () => {
  const row = { occurred_on: "2026-12-21", kind: "receita" as const, category_name: "Doações", amount_cents: "12345", description: "=SUM(1;2)", contributor_name: "+Comando" };
  it("omits contributor identity from anonymous export and neutralizes formulas", () => {
    const csv = buildFinanceCsv([row], false);
    expect(csv).not.toContain("Contribuinte");
    expect(csv).not.toContain("Comando");
    expect(csv).toContain("'\u003dSUM(1;2)");
    expect(csv).toContain("R$ 123,45");
  });
  it("includes names only for nominal export and escapes formulas", () => {
    const csv = buildFinanceCsv([row], true);
    expect(csv).toContain("Contribuinte");
    expect(csv).toContain("'+Comando");
  });
});
