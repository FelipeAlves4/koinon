import { describe, expect, it } from "vitest";
import { membershipOutcome } from "./membership-messages";

describe("membershipOutcome", () => {
  it("só 'ok' é sucesso", () => {
    expect(membershipOutcome("ok").ok).toBe(true);
    for (const code of ["account_not_found", "account_not_activated", "administrator_target", "invalid_email", "invalid_role", "organization_not_found", "self_assignment", "invalid_request"]) {
      const outcome = membershipOutcome(code);
      expect(outcome.ok).toBe(false);
      expect(outcome.message).not.toMatch(/_/);
    }
  });
  it("códigos desconhecidos ou inesperados viram mensagem genérica, nunca exceção", () => {
    for (const code of ["constructor", "__proto__", "x", null, undefined, 3]) {
      expect(membershipOutcome(code)).toEqual({ ok: false, message: "Não foi possível salvar o vínculo agora. Tente novamente." });
    }
  });
});
