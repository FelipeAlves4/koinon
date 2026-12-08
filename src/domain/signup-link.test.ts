import { describe, expect, it } from "vitest";
import { emptySignupConfig, normalizePhone, SIGNUP_COLORS, signupConfigSchema, signupSubmissionSchema } from "./signup-link";

const contrastWithWhite = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
  return 1.05 / (.2126 * r + .7152 * g + .0722 * b + .05);
};

describe("signup links", () => {
  it("normalizes phones without guessing short numbers", () => {
    expect(normalizePhone("(11) 90000-0001")).toBe("+5511900000001");
    expect(normalizePhone("+351 912 345 678")).toBe("+351912345678");
    expect(normalizePhone("90000-0001")).toBeNull();
    expect(normalizePhone("ligue 11900000001")).toBeNull();
  });
  it("keeps the palette accessible and the default draft valid", () => {
    for (const color of Object.values(SIGNUP_COLORS)) expect(contrastWithWhite(color.value)).toBeGreaterThanOrEqual(4.5);
    expect(signupConfigSchema.safeParse(emptySignupConfig(null, null)).success).toBe(true);
  });
  it("rejects identifiers or permissions sent by the visitor", () => {
    const base = { version: 1, mode: "quick", idempotencyKey: crypto.randomUUID(), data: { name: "Pessoa Sintética" } };
    expect(signupSubmissionSchema.safeParse(base).success).toBe(true);
    for (const extra of ["organization_id", "congregationId", "definition_id", "actor_id", "role"]) {
      expect(signupSubmissionSchema.safeParse({ ...base, [extra]: "x" }).success).toBe(false);
      expect(signupSubmissionSchema.safeParse({ ...base, data: { ...base.data, [extra]: "x" } }).success).toBe(false);
    }
  });
});
