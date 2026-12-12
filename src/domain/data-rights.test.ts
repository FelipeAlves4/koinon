import { describe, expect, it } from "vitest";
import { parseRequestForm } from "./data-rights";

const form = (entries: Record<string, string>) => ({ get: (name: string) => entries[name] ?? null });
const ORG = "11111111-1111-4111-8111-111111111111";

describe("pedido de titular", () => {
  it("aceita pedido da conta e ignora a organização", () => {
    expect(parseRequestForm(form({ type: "access", scope: "account", organization: ORG }))).toEqual({ type: "access", scope: "account", organizationId: null, details: null });
  });
  it("exige organização válida para vínculo e registros da igreja", () => {
    expect(parseRequestForm(form({ type: "deletion", scope: "church_link" }))).toBeNull();
    expect(parseRequestForm(form({ type: "deletion", scope: "organization_records", organization: "x" }))).toBeNull();
    expect(parseRequestForm(form({ type: "deletion", scope: "organization_records", organization: ORG, details: " ok " }))?.details).toBe("ok");
  });
  it("rejeita tipo, escopo e detalhes fora do contrato", () => {
    expect(parseRequestForm(form({ type: "drop", scope: "account" }))).toBeNull();
    expect(parseRequestForm(form({ type: "access", scope: "all" }))).toBeNull();
    expect(parseRequestForm(form({ type: "access", scope: "account", details: "a".repeat(1001) }))).toBeNull();
  });
});
