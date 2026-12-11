import { describe, expect, it } from "vitest";
import { parseReadiness, reasonLabel, summarizeReadiness } from "./contact-readiness";

const base = { hasPhone: true, phoneValid: true, reasons: { acolhimento: null, eventos: "sem_consentimento", comunicados: "descadastrado" } };

describe("contact readiness", () => {
  it("lê a resposta do banco e rejeita formatos inesperados", () => {
    expect(parseReadiness(base)).toEqual(base);
    expect(parseReadiness({ ...base, reasons: { acolhimento: null, eventos: null } })).toMatchObject({ reasons: { comunicados: null } });
    for (const bad of [null, "x", {}, { hasPhone: true }, { ...base, reasons: { acolhimento: 3 } }, { ...base, hasPhone: "sim" }]) expect(parseReadiness(bad)).toBeNull();
  });
  it("explica cada motivo sem expor dados e separa 'sem telefone' de 'telefone fora do padrão'", () => {
    expect(reasonLabel("telefone_invalido", { hasPhone: false })).toContain("Sem telefone cadastrado");
    expect(reasonLabel("telefone_invalido", { hasPhone: true })).toContain("fora do padrão");
    expect(reasonLabel("sem_consentimento", { hasPhone: true })).toContain("consentimento");
    expect(reasonLabel("descadastrado", { hasPhone: true })).toContain("descadastro");
    expect(reasonLabel("qualquer", { hasPhone: true })).toBe("Não elegível para esta finalidade.");
  });
  it("resume o que está liberado e o que está bloqueado", () => {
    const summary = summarizeReadiness(base as never);
    expect(summary.ready).toEqual(["acolhimento"]);
    expect(summary.blocked.map(item => item.purpose)).toEqual(["eventos", "comunicados"]);
  });
  it("sem telefone todas as finalidades ficam bloqueadas, mesmo com consentimento (caso AUD-02)", () => {
    const noPhone = { hasPhone: false, phoneValid: false, reasons: { acolhimento: "telefone_invalido", eventos: "telefone_invalido", comunicados: "telefone_invalido" } };
    const summary = summarizeReadiness(parseReadiness(noPhone)!);
    expect(summary.ready).toEqual([]);
    expect(summary.blocked.every(item => item.message.includes("Sem telefone cadastrado"))).toBe(true);
  });
});
