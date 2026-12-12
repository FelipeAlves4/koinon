import { beforeEach, describe, expect, it, vi } from "vitest";

const signUp = vi.fn();
const jar = new Map<string, string>();
const set = vi.fn((name: string, value: string) => { jar.set(name, value); });
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAuthClient: async () => ({ auth: { signUp } }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined, set }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
import { signUp as signUpAction } from "./actions";

const INVITE = `/convite/${"A".repeat(43)}`;
const base = { email: "gestor@igreja.org", password: "senha-longa-123", confirm: "senha-longa-123" };
const run = async (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return signUpAction(f).catch(e => (e as Error).message); };

describe("signUp and the confirmation return path", () => {
  beforeEach(() => { signUp.mockReset(); set.mockClear(); jar.clear(); signUp.mockResolvedValue({ data: { session: null }, error: null }); });
  it("with e-mail confirmation on, shows the neutral 'sent' page and remembers the invite for this browser", async () => {
    expect(await run({ ...base, next: INVITE })).toBe(`REDIRECT:/cadastro?sent=1&next=${encodeURIComponent(INVITE)}`);
    expect(jar.get("s23_after_confirm")).toBe(INVITE);
  });
  it("answers the same for an already-registered address", async () => {
    signUp.mockResolvedValue({ data: null, error: { message: "User already registered" } });
    expect(await run(base)).toBe("REDIRECT:/cadastro?sent=1");
  });
  it("treats the e-mail rate limit (HTTP 429) like a normal send: same neutral page, no distinct error", async () => {
    signUp.mockResolvedValue({ data: { user: null, session: null }, error: { message: "email rate limit exceeded", status: 429, code: "over_email_send_rate_limit" } });
    expect(await run(base)).toBe("REDIRECT:/cadastro?sent=1");
    signUp.mockResolvedValue({ data: null, error: { message: "x", code: "over_request_rate_limit" } });
    expect(await run(base)).toBe("REDIRECT:/cadastro?sent=1");
  });
  it("still reports a real provider failure", async () => {
    signUp.mockResolvedValue({ data: null, error: { message: "boom", status: 500 } });
    expect(await run(base)).toBe("REDIRECT:/cadastro?error=failed");
  });
  it("never stores an external or malformed destination", async () => {
    await run({ ...base, next: "https://evil.example" });
    expect(jar.get("s23_after_confirm")).toBe("/area");
  });
});
