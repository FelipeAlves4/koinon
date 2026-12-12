import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
let signedIn = true;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => (signedIn ? { id: "u" } : null) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
import { saveManagerCongregation, setManagerCongregationActive } from "./actions";

const ORG = "11111111-1111-4111-8111-111111111111", OTHER = "22222222-2222-4222-8222-222222222222", CONG = "31111111-1111-4111-8111-111111111111";
const form = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return f; };
const run = (fn: (f: FormData) => Promise<void>, fields: Record<string, string>) => fn(form(fields)).catch(e => (e as Error).message);

describe("manager congregation actions", () => {
  beforeEach(() => { rpc.mockReset(); signedIn = true; rpc.mockResolvedValue({ data: null, error: null }); });

  it("creates a congregation through the RPC with the organization of the form (the database decides who may)", async () => {
    expect(await run(saveManagerCongregation, { org: ORG, name: " Sede ", city: "Curitiba", state: "pr" })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=created`);
    expect(rpc).toHaveBeenCalledWith("manager_save_congregation", { p_organization_id: ORG, p_congregation_id: null, p_name: "Sede", p_city: "Curitiba", p_state: "PR" });
  });
  it("edits an existing one", async () => {
    expect(await run(saveManagerCongregation, { org: ORG, congregation: CONG, name: "Sede Nova" })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=updated`);
    expect(rpc).toHaveBeenCalledWith("manager_save_congregation", expect.objectContaining({ p_congregation_id: CONG, p_city: null, p_state: null }));
  });
  it("toggles activation and never deletes", async () => {
    expect(await run(setManagerCongregationActive, { org: ORG, congregation: CONG, active: "false" })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=deactivated`);
    expect(rpc).toHaveBeenCalledWith("manager_set_congregation_active", { p_organization_id: ORG, p_congregation_id: CONG, p_active: false });
    expect(rpc.mock.calls.every(([name]) => !/delete|remove/i.test(String(name)))).toBe(true);
  });
  it("shows a friendly state for a duplicate name and for a denied (other church) attempt, without leaking database text", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "duplicate congregation" } });
    expect(await run(saveManagerCongregation, { org: ORG, name: "Sede" })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=duplicate`);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "congregation denied" } });
    expect(await run(saveManagerCongregation, { org: OTHER, congregation: CONG, name: "Sequestro" })).toBe(`REDIRECT:/area/congregacoes?org=${OTHER}&status=denied`);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "relation public.congregations ... secret detail" } });
    expect(await run(saveManagerCongregation, { org: ORG, name: "Sede" })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=error`);
  });
  it("rejects malformed input before calling the database", async () => {
    expect(await run(saveManagerCongregation, { org: "nao-e-uuid", name: "Sede" })).toBe("REDIRECT:/area/congregacoes?status=invalid");
    expect(await run(saveManagerCongregation, { org: ORG, name: "   " })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=invalid`);
    expect(await run(saveManagerCongregation, { org: ORG, name: "x".repeat(161) })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=invalid`);
    expect(await run(saveManagerCongregation, { org: ORG, name: "Sede", state: "BRA" })).toBe(`REDIRECT:/area/congregacoes?org=${ORG}&status=invalid`);
    expect(await run(setManagerCongregationActive, { org: ORG, congregation: CONG, active: "talvez" })).toBe("REDIRECT:/area/congregacoes?status=invalid");
    expect(rpc).not.toHaveBeenCalled();
  });
  it("requires a session", async () => {
    signedIn = false;
    expect(await run(saveManagerCongregation, { org: ORG, name: "Sede" })).toBe("REDIRECT:/login?error=session");
    expect(rpc).not.toHaveBeenCalled();
  });
});
