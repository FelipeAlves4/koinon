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

describe("nono dígito (investigação de 11/12/2026)", () => {
  it("a normalização nunca remove nem acrescenta o 9: o que foi digitado é o que é guardado", () => {
    const cases: Array<[string, string]> = [
      ["(11) 99999-9999", "+5511999999999"],      // 9 dígitos após o DDD: mantém o 9
      ["(11) 9999-9999", "+551199999999"],        // 8 dígitos digitados: NÃO inventa o 9
      ["11999999999", "+5511999999999"],
      ["1199999999", "+551199999999"],
      ["+55 11 98888-7777", "+5511988887777"],
      ["+55 11 8888-7777", "+551188887777"],
      ["(55) 99999-9999", "+5555999999999"],      // DDD 55 (RS): o "55" do DDD não é confundido com o país
      ["(55) 3333-4444", "+555533334444"],
      ["55 11 99999-9999", "+5511999999999"],
    ];
    for (const [typed, stored] of cases) expect(ok(typed), typed).toBe(stored);
  });
  it("o mesmo número digitado com e sem máscara dá o mesmo valor", () => {
    const forms = ["11988887777", "(11) 98888-7777", "11 98888 7777", "011 98888-7777", "+55 11 98888-7777", "5511988887777"];
    expect(new Set(forms.map(ok)).size).toBe(1);
  });
  it("o valor guardado volta idêntico ao ser reaberto e salvo de novo (edição não perde dígito)", () => {
    for (const typed of ["(11) 98888-7777", "(11) 8888-7777", "(55) 99999-9999"]) {
      const stored = ok(typed)!;
      expect(ok(stored)).toBe(stored);
    }
  });
  it("número com o 9 e número sem o 9 são valores diferentes: a escolha entre os dois é de quem digita", () => {
    expect(ok("(11) 98888-7777")).not.toBe(ok("(11) 8888-7777"));
  });
});
