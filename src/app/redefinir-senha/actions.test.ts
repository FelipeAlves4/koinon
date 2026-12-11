import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = { verifyOtp: vi.fn(), exchangeCodeForSession: vi.fn(), updateUser: vi.fn(), signOut: vi.fn(), getUser: vi.fn() };
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAuthClient: async () => ({ auth }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
import { resetPassword } from "./actions";

const TOKEN = "abcdEFGH1234_-xyz";
const run = async (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return resetPassword(f).catch(e => (e as Error).message); };
const good = { token_hash: TOKEN, password: "senha-nova-123", confirm: "senha-nova-123" };

describe("resetPassword", () => {
  beforeEach(() => {
    Object.values(auth).forEach(m => m.mockReset());
    auth.verifyOtp.mockResolvedValue({ error: null }); auth.updateUser.mockResolvedValue({ error: null }); auth.signOut.mockResolvedValue({ error: null });
  });
  it("verifies the recovery token, sets the password and ends every session", async () => {
    expect(await run(good)).toBe("REDIRECT:/login?reset=1");
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type: "recovery", token_hash: TOKEN });
    expect(auth.updateUser).toHaveBeenCalledWith({ password: "senha-nova-123" });
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "global" });
  });
  it("never changes a password for a bad or reused token", async () => {
    auth.verifyOtp.mockResolvedValue({ error: { message: "expired" } });
    expect(await run(good)).toBe("REDIRECT:/recuperar-senha?error=link");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it("does not accept an ordinary logged-in session without a recovery token", async () => {
    auth.getUser.mockResolvedValue({ data: { user: { id: "u" } } });
    expect(await run({ password: "senha-nova-123", confirm: "senha-nova-123" })).toBe("REDIRECT:/recuperar-senha?error=link");
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
  it("rejects weak or mismatching passwords before touching the token", async () => {
    expect(await run({ ...good, password: "curta", confirm: "curta" })).toBe(`REDIRECT:/redefinir-senha?token_hash=${TOKEN}&error=password_short`);
    expect(await run({ ...good, confirm: "outra-senha-123" })).toBe(`REDIRECT:/redefinir-senha?token_hash=${TOKEN}&error=mismatch`);
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
  it("drops the session and asks for a new link if the provider refuses the update", async () => {
    auth.updateUser.mockResolvedValue({ error: { message: "weak" } });
    expect(await run(good)).toBe("REDIRECT:/recuperar-senha?error=link");
    expect(auth.signOut).toHaveBeenCalledWith({ scope: "local" });
  });
  it("ignores a malformed token", async () => {
    expect(await run({ ...good, token_hash: "x\"><script>" })).toBe("REDIRECT:/recuperar-senha?error=link");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });
});
