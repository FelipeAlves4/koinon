import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Static guard for the manager-congregation migration (the isolation itself is exercised by supabase/tests/manager_congregations.sql on a disposable stack).
const sql = readFileSync(new URL("../../supabase/migrations/20261222120000_manager_congregations.sql", import.meta.url), "utf8");
const fn = (name: string) => sql.slice(sql.indexOf(`create function public.${name}`), sql.indexOf("end$$;", sql.indexOf(`create function public.${name}`)));

describe("manager congregation migration", () => {
  for (const name of ["manager_save_congregation", "manager_set_congregation_active"]) {
    it(`${name} checks the gestor role of the target organization, pins search_path and is not open to anon`, () => {
      const body = fn(name);
      expect(body).toContain("security definer set search_path = ''");
      expect(body).toContain("koinon_private.has_active_membership(p_organization_id, 'gestor')");
      expect(body).toMatch(/organization_id = p_organization_id/);   // every write is scoped by the checked organization
      expect(sql).toMatch(new RegExp(`revoke all on function public\\.${name}\\([^)]*\\) from public, anon;`));
      expect(sql).toMatch(new RegExp(`grant execute on function public\\.${name}\\([^)]*\\) to authenticated;`));
    });
  }
  it("never deletes and never opens direct DML", () => {
    expect(sql).not.toMatch(/delete\s+from|drop\s+table|truncate/i);
    expect(sql).not.toMatch(/grant\s+(insert|update|delete)/i);
  });
  it("audits with an identity actor and keeps the audit table behind RLS readable only by the organization gestor", () => {
    expect(sql).toContain("alter table public.congregation_audit_log enable row level security");
    expect(sql).toContain("actor_id uuid not null references koinon_private.identities(id)");
    expect(sql).toMatch(/create policy congregation_audit_manager_read[\s\S]*has_active_membership\(organization_id, 'gestor'\)/);
    expect(sql.match(/insert into public\.congregation_audit_log/g)?.length).toBe(2);
  });
});
