import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyOtp = vi.fn();
const jar = new Map<string, string>();
const set = vi.fn((name: string, value: string) => { jar.set(name, value); });
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAuthClient: async () => ({ auth: { verifyOtp } }) }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: (n: string) => (jar.has(n) ? { value: jar.get(n) } : undefined), set }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
import { confirmEmail } from "./actions";

const TOKEN = "abcdEFGH1234_-xyz";
const INVITE = `/convite/${"A".repeat(43)}`;
const run = async (fields: Record<string, string>) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, v); return confirmEmail(f).catch(e => (e as Error).message); };

describe("confirmEmail", () => {
  beforeEach(() => { verifyOtp.mockReset(); set.mockClear(); jar.clear(); verifyOtp.mockResolvedValue({ error: null }); });
  it("verifies a signup token_hash and lands on /area by default", async () => {
    expect(await run({ token_hash: TOKEN })).toBe("REDIRECT:/area");
    expect(verifyOtp).toHaveBeenCalledWith({ type: "signup", token_hash: TOKEN });
  });
  it("returns to the invite recorded by this browser's signup, then forgets it", async () => {
    jar.set("s23_after_confirm", INVITE);
    expect(await run({ token_hash: TOKEN })).toBe(`REDIRECT:${INVITE}`);
    expect(set).toHaveBeenCalledWith("s23_after_confirm", "", { path: "/", maxAge: 0 });
  });
  it("never follows an external or unsafe destination, whatever the cookie says", async () => {
    for (const bad of ["https://evil.example", "//evil.example", "/login", "/area/../../x", "javascript:alert(1)", "/convite/curto"]) {
      jar.set("s23_after_confirm", bad);
      expect(await run({ token_hash: TOKEN })).toBe("REDIRECT:/area");
    }
  });
  it("ignores a next parameter sent in the form or URL", async () => {
    expect(await run({ token_hash: TOKEN, next: "https://evil.example" })).toBe("REDIRECT:/area");
  });
  it("gives one answer for expired, invalid and already-used tokens, and creates no session side effects", async () => {
    for (const message of ["Email link is invalid or has expired", "Token has expired or is invalid", "Otp expired"]) {
      verifyOtp.mockResolvedValueOnce({ error: { message, status: 403 } });
      expect(await run({ token_hash: TOKEN })).toBe("REDIRECT:/auth/confirm?error=link");
    }
    verifyOtp.mockRejectedValueOnce(new Error("network"));
    expect(await run({ token_hash: TOKEN })).toBe("REDIRECT:/auth/confirm?error=link");
    expect(set).not.toHaveBeenCalled();
  });
  it("rejects a malformed token without calling the provider", async () => {
    for (const v of ["", "x", "\"><script>", "../../etc", "a".repeat(200)]) expect(await run({ token_hash: v })).toBe("REDIRECT:/auth/confirm?error=link");
    expect(verifyOtp).not.toHaveBeenCalled();
  });
});
