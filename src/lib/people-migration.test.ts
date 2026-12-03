import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const sql = readFileSync("supabase/migrations/20261203162843_people_operations.sql", "utf8");
describe("People operations", () => {
  it("valida e isola toda escrita pelo gestor ativo", () => {
    expect(sql).toContain("assert_people_manager(p_organization_id)");
    expect(sql).toContain("active organization manager required");
    expect(sql).toContain("c.organization_id=p_organization_id and c.active");
    expect(sql).toContain("where id=p_person_id and organization_id=p_organization_id");
  });
  it("arquiva sem apagar e exige consentimento explícito", () => {
    expect(sql).toContain("person_archived");
    expect(sql).toContain("person_reactivated");
    expect(sql).toContain("set_communication_consent");
    expect(sql).toContain("p_allowed is null");
    expect(sql).toContain("communication_consent_updated");
  });
});
