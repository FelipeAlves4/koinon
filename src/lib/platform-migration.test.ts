import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const sql = readFileSync("supabase/migrations/20261202150000_platform_administration.sql", "utf8");
describe("operações da administração global", () => {
  it("mantém privilégios em funções privadas e APIs públicas invocadoras", () => {
    expect(sql).toContain("function koinon_private.create_organization");
    expect(sql).toContain("function public.create_organization");
    expect(sql).toContain("language sql security invoker");
    expect(sql).not.toContain("function public.create_organization(p_name text,p_trading_name text default null,p_responsible_name text default null,p_contact_email text default null,p_contact_phone text default null,p_city text default null,p_state text default null,p_plan_code text default 'essential') returns uuid language plpgsql security definer");
  });
  it("protege status, auditoria, isolamento e catálogo comercial", () => {
    expect(sql).toContain("perform koinon_private.assert_platform_administrator()");
    expect(sql).toContain("organization_status_changed");
    expect(sql).toContain("platform_audit_log");
    expect(sql).toContain("'essential','professional','premium'");
    expect(sql).toContain("invalid organization status");
  });
});
