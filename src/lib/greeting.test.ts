import { describe, expect, it } from "vitest";
import { greetingFor, longDateFor } from "./greeting";

// Brasília é UTC-3, sem horário de verão
const at = (utcHour: number) => new Date(Date.UTC(2026, 11, 16, utcHour, 30));

describe("greeting", () => {
  it("cobre as três faixas", () => {
    expect(greetingFor(at(8))).toBe("Bom dia");      // 05:30 BRT
    expect(greetingFor(at(14))).toBe("Bom dia");     // 11:30 BRT
    expect(greetingFor(at(15))).toBe("Boa tarde");   // 12:30 BRT
    expect(greetingFor(at(20))).toBe("Boa tarde");   // 17:30 BRT
    expect(greetingFor(at(21))).toBe("Boa noite");   // 18:30 BRT
    expect(greetingFor(at(7))).toBe("Boa noite");    // 04:30 BRT
  });
  it("formata a data por extenso com inicial maiúscula", () => {
    expect(longDateFor(at(15))).toBe("Quarta-feira, 16 de dezembro");
  });
});
