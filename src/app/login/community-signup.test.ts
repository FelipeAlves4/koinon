import { beforeEach, describe, expect, it, vi } from "vitest";

const signUp = vi.fn(), rpc = vi.fn();
const jar = new Map<string, string>();
const set = vi.fn((name: string, value: string) => { jar.set(name, value); });
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAuthClient: async () => ({ rpc, auth: { signUp, signOut: vi.fn() } }) }));
vi.mock("@/lib/signup-links", () => ({ publicOrigin: () => "https://salmo23.tech" }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set, getAll: () => [] }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
import { signUpForCommunity } from "./actions";

const SLUG = "A".repeat(22);
const run = async (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return signUpForCommunity(f).catch(e => (e as Error).message); };

describe("community signup returns to the invite after the e-mail confirmation", () => {
  beforeEach(() => { signUp.mockReset(); rpc.mockReset(); set.mockClear(); jar.clear(); rpc.mockResolvedValue({ data: [{ ok: true }], error: null }); signUp.mockResolvedValue({ data: { session: null }, error: null }); });
  it("remembers /convite/<slug> for this browser", async () => {
    expect(await run({ email: "membro@igreja.org", password: "senha-longa-123", slug: SLUG })).toBe(`REDIRECT:/convite/${SLUG}?status=check-email`);
    expect(jar.get("s23_after_confirm")).toBe(`/convite/${SLUG}`);
  });
  it("stores nothing for a malformed slug", async () => {
    expect(await run({ email: "membro@igreja.org", password: "senha-longa-123", slug: "../../x" })).toBe("REDIRECT:/login?error=credentials");
    expect(jar.size).toBe(0);
  });
});
