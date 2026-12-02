import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const sql = readFileSync("supabase/migrations/20261202122326_koinon_multitenant_operations.sql", "utf8");
describe("migration RLS multiempresa", () => {
  it("usa helpers privados, sem políticas circulares diretas", () => {
    expect(sql).toContain("create schema if not exists koinon_private");
    expect(sql).toContain("koinon_private.has_active_membership");
    expect(sql).not.toContain("create policy own_organization on public.organizations for select to authenticated using(status='active' and exists(select 1 from public.organization_memberships");
  });
  it("não expõe uma função definidora no schema público", () => {
    expect(sql).toContain("function public.assign_organization_membership");
    expect(sql).toContain("language sql security invoker");
    expect(sql).not.toContain("function public.assign_organization_membership(p_organization_id uuid,p_target_user_id uuid,p_role text,p_active boolean default true) returns void language plpgsql security definer");
    expect(sql).toContain("administrator target forbidden");
  });
});
