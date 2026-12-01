import { describe, expect, it } from "vitest";
import { canAccessOrganization, validMemberships } from "./auth-policy";

describe("política de vínculo", () => {
  it("aceita somente vínculos ativos e perfis previstos", () => {
    const memberships = validMemberships([
      { organization_id: "piloto", role: "gestor", active: true },
      { organization_id: "inativa", role: "gestor", active: false },
      { organization_id: "indevida", role: "admin", active: true },
    ]);
    expect(memberships).toEqual([{ organization_id: "piloto", role: "gestor", active: true }]);
  });
  it("não permite trocar organização ou elevar perfil no cliente", () => {
    const memberships = validMemberships([{ organization_id: "piloto", role: "gestor", active: true }]);
    expect(canAccessOrganization(memberships, "piloto", ["gestor"])).toBe(true);
    expect(canAccessOrganization(memberships, "outra-organizacao", ["gestor"])).toBe(false);
    expect(canAccessOrganization(memberships, "piloto", ["lider"])).toBe(false);
  });
});
