import { describe, expect, it } from "vitest";
import { auditActionLabel, auditDetailLabel } from "./audit-labels";

describe("rótulos da auditoria", () => {
  it("traduz todas as ações conhecidas e nunca mostra o código em inglês", () => {
    for (const action of ["membership_assigned", "membership_revoked", "organization_created", "organization_updated", "organization_status_changed", "congregation_created", "congregation_updated", "commercial_courtesy_granted", "commercial_courtesy_revoked"]) {
      expect(auditActionLabel(action)).not.toMatch(/_|[a-z]+ [a-z]+ed$/);
      expect(auditActionLabel(action)).toMatch(/[ãáéíóúçA-Z]/);
    }
    expect(auditActionLabel("commercial_courtesy_granted")).toBe("Cortesia comercial concedida");
    expect(auditActionLabel("commercial_courtesy_revoked")).toBe("Cortesia comercial revogada");
    expect(auditActionLabel("algo_novo")).toBe("Ação administrativa");
  });
  it("resume somente detalhes conhecidos", () => {
    expect(auditDetailLabel({ role: "gestor", active: true })).toBe("Função: Gestor");
    expect(auditDetailLabel({ plan_code: "professional", status: "pending" })).toBe("Situação: Pendente · Plano: Profissional");
    expect(auditDetailLabel({ role: "colaborador", active: false })).toBe("Função: Colaborador · Acesso revogado");
    expect(auditDetailLabel({ target: "11111111-1111-4111-8111-111111111111", note: "livre" })).toBe("");
    expect(auditDetailLabel(null)).toBe("");
  });
});
