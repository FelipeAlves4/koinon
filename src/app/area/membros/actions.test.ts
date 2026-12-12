import { beforeEach, describe, expect, it, vi } from "vitest";

const rpc = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc }) }));
vi.mock("@/lib/auth/session", () => ({ getSessionUser: async () => ({ id: "u" }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
import { reviewRequest } from "./actions";

const ORG = "11111111-1111-4111-8111-111111111111", REQ = "51111111-1111-4111-8111-111111111111", CONG = "31111111-1111-4111-8111-111111111111";
const run = (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return reviewRequest(f).catch(e => (e as Error).message); };
const approve = { org: ORG, request: REQ, decision: "approved", method: "in_person" };

describe("approving a member access request that needs a congregation", () => {
  beforeEach(() => { rpc.mockReset(); rpc.mockResolvedValue({ data: "approved", error: null }); });
  it("answers with the specific 'congregation required' state when a new record is approved without one (no database call)", async () => {
    expect(await run(approve)).toBe(`REDIRECT:/area/membros?org=${ORG}&status=congregation_required`);
    expect(rpc).not.toHaveBeenCalled();
  });
  it("maps the database refusal (inactive or foreign congregation) to the same specific state", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "active congregation required" } });
    expect(await run({ ...approve, congregation: CONG })).toBe(`REDIRECT:/area/membros?org=${ORG}&status=congregation_required`);
  });
  it("approves normally with an active congregation, and still reports other failures generically", async () => {
    expect(await run({ ...approve, congregation: CONG })).toBe(`REDIRECT:/area/membros?org=${ORG}&status=ok`);
    rpc.mockResolvedValueOnce({ data: null, error: { message: "member access denied" } });
    expect(await run({ ...approve, congregation: CONG })).toBe(`REDIRECT:/area/membros?org=${ORG}&status=error`);
  });
  it("rejection never needs a congregation", async () => {
    expect(await run({ org: ORG, request: REQ, decision: "rejected" })).toBe(`REDIRECT:/area/membros?org=${ORG}&status=ok`);
  });
});
