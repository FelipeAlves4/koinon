import { describe, expect, it } from "vitest";
import { isContactPhone, normalizePhone, optionalPhone } from "./phone";

const ok = (input: string) => { const r = normalizePhone(input); return r.ok ? r.phone : null; };

describe("normalizePhone", () => {
  it("normaliza formatos brasileiros comuns", () => {
    expect(ok("(11) 99999-9999")).toBe("+5511999999999");
    expect(ok("11 99999 9999")).toBe("+5511999999999");
    expect(ok("11999999999")).toBe("+5511999999999");
    expect(ok("(11) 3333-4444")).toBe("+551133334444");
    expect(ok("011 99999-9999")).toBe("+5511999999999");
    expect(ok("5511999999999")).toBe("+5511999999999");
    expect(ok("+55 (11) 99999-9999")).toBe("+5511999999999");
    expect(ok("+5511999999999")).toBe("+5511999999999");
  });
  it("aceita números internacionais válidos fora do Brasil", () => {
    expect(ok("+351 912 345 678")).toBe("+351912345678");
    expect(ok("+1 202 555 0143")).toBe("+12025550143");
  });
  it("não adivinha números curtos ou inválidos", () => {
    for (const bad of ["99999-9999", "999999999", "ligue 11999999999", "11 9999", "+55 11 9999", "+55 01 99999-9999", "+5501999999999", "+55119999999999", "1199999999999999", "abc", "++5511999999999", "11+999999999"]) {
      expect(ok(bad), bad).toBeNull();
    }
  });
  it("a regra do Brasil coincide com a do banco (DDD 1-9 + 8 ou 9 dígitos)", () => {
    expect(isContactPhone("+5511999999999")).toBe(true);
    expect(isContactPhone("+551133334444")).toBe(true);
    expect(isContactPhone("+5501999999999")).toBe(false);
    expect(isContactPhone("+55119999999")).toBe(false);
    expect(isContactPhone("+351912345678")).toBe(true);
    expect(isContactPhone("5511999999999")).toBe(false);
    expect(isContactPhone(null)).toBe(false);
  });
});

describe("optionalPhone", () => {
  it("vazio é permitido; preenchido precisa ser válido", () => {
    expect(optionalPhone("")).toEqual({ ok: true, phone: null });
    expect(optionalPhone("   ")).toEqual({ ok: true, phone: null });
    expect(optionalPhone(undefined)).toEqual({ ok: true, phone: null });
    expect(optionalPhone("(11) 99999-9999")).toEqual({ ok: true, phone: "+5511999999999" });
    expect(optionalPhone("123")).toMatchObject({ ok: false });
  });
});
