import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Static guard for the RC1 reactivation hotfix. The full lifecycle (approve -> login -> revoke -> denied ->
// reactivate -> login, with open and new sessions and cross-church isolation) runs in
// supabase/tests/rc1_member_reactivation.sql on a disposable stack.
const sql = readFileSync(new URL("../../supabase/migrations/20261223120000_rc1_member_reactivation.sql", import.meta.url), "utf8");
const sqlTest = readFileSync(new URL("../../supabase/tests/rc1_member_reactivation.sql", import.meta.url), "utf8");
const actions = readFileSync(new URL("../app/area/membros/actions.ts", import.meta.url), "utf8");

describe("member reactivation hotfix", () => {
  const body = sql.slice(sql.indexOf("create function public.reactivate_member_access"), sql.indexOf("end$$;"));
  it("is gestor-only, scoped to the checked organization, not self-service, with pinned search_path", () => {
    expect(body).toContain("security definer set search_path=''");
    expect(body).toContain("koinon_private.has_active_membership(p_organization_id,'gestor')");
    expect(body).toContain("p_identity_id=koinon_private.current_identity_id()");
    expect(body).toMatch(/organization_id=p_organization_id and identity_id=p_identity_id/);
    expect(sql).toMatch(/revoke all on function public\.reactivate_member_access\(uuid,uuid\) from public,anon;/);
    expect(sql).toMatch(/grant execute on function public\.reactivate_member_access\(uuid,uuid\) to authenticated;/);
  });
  it("reactivates the same row (no delete/recreate), audits it, and opens no direct DML", () => {
    expect(body).toContain("update public.member_access set revoked_at=null,revoked_by=null");
    expect(body).toContain("'reactivated'");
    expect(sql).not.toMatch(/delete\s+from|drop\s+table|truncate|grant\s+(insert|update|delete)|disable row level security/i);
  });
  it("lets a revoked member see 'revoked' instead of a stale status, without self-reactivation", () => {
    expect(sql).toMatch(/revoked_at is not null\) then return 'revoked'/);
  });
  it("is wired to the server action and covered by the SQL lifecycle test", () => {
    expect(actions).toContain('call("reactivate_member_access"');
    for (const step of ["login authorized", "open session loses access", "same session regains access", "audit trail"]) expect(sqlTest).toContain(step);
  });
  it("runs the SQL lifecycle for real in CI (not only statically) and requires its pass marker", () => {
    const ci = readFileSync(new URL("../../.github/workflows/ci.yml", import.meta.url), "utf8");
    expect(ci).toContain("-f supabase/tests/rc1_member_reactivation.sql");
    expect(ci).toContain("rc1_member_reactivation: all checks passed");
    expect(sqlTest).toContain("rc1_member_reactivation: all checks passed");
  });
});
