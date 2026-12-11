import { beforeEach, describe, expect, it, vi } from "vitest";

const reset = vi.fn();
vi.mock("@/lib/supabase/server", () => ({ createSupabaseAuthClient: async () => ({ auth: { resetPasswordForEmail: reset } }) }));
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`REDIRECT:${to}`); } }));
import { requestPasswordReset } from "./actions";

const run = async (email: string) => { const f = new FormData(); f.set("email", email); return requestPasswordReset(f).catch(e => (e as Error).message); };

describe("requestPasswordReset", () => {
  beforeEach(() => { reset.mockReset(); process.env.KOINON_APP_ORIGIN = "https://salmo23.tech"; });
  it("answers the same for an existing account, an unknown one and a provider failure", async () => {
    reset.mockResolvedValueOnce({ data: {}, error: null });
    const known = await run("existe@igreja.org");
    reset.mockResolvedValueOnce({ data: null, error: { message: "User not found", status: 400 } });
    const unknown = await run("nao-existe@igreja.org");
    reset.mockRejectedValueOnce(new Error("smtp down"));
    const failing = await run("qualquer@igreja.org");
    expect(known).toBe("REDIRECT:/recuperar-senha?sent=1");
    expect(unknown).toBe(known);
    expect(failing).toBe(known);
  });
  it("sends the fixed redirect from KOINON_APP_ORIGIN", async () => {
    reset.mockResolvedValueOnce({ data: {}, error: null });
    await run(" Pessoa@Igreja.org ");
    expect(reset).toHaveBeenCalledWith("Pessoa@Igreja.org", { redirectTo: "https://salmo23.tech/redefinir-senha" });
  });
  it("rejects a malformed e-mail without calling the provider", async () => {
    expect(await run("sem-arroba")).toBe("REDIRECT:/recuperar-senha?error=email");
    expect(reset).not.toHaveBeenCalled();
  });
});
