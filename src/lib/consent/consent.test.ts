import { describe, expect, it } from "vitest";
import { OPTIONAL_CATEGORIES, allowed, decide, parseConsent, serializeConsent, validConsent } from "./consent";

describe("preferências de cookies", () => {
  it("só existem categorias realmente usadas: nada de análise ou marketing", () => {
    expect(OPTIONAL_CATEGORIES.map(item => item.id)).toEqual(["preferences"]);
  });

  it("sem escolha, só os necessários são permitidos", () => {
    expect(allowed(null, "necessary")).toBe(true);
    expect(allowed(null, "preferences")).toBe(false);
  });

  it("recusar mantém os opcionais desligados e aceitar os liga", () => {
    expect(allowed(decide(false, "0.1.0"), "preferences")).toBe(false);
    expect(allowed(decide(true, "0.1.0"), "preferences")).toBe(true);
  });

  it("serializa e lê de volta, e rejeita valores adulterados", () => {
    const state = decide(true, "0.1.0", new Date("2026-12-11T10:00:00Z"));
    expect(parseConsent(serializeConsent(state))).toEqual(state);
    for (const bad of [null, "", "x", encodeURIComponent("{}"), encodeURIComponent(JSON.stringify({ v: "0.1.0", p: 2, t: "x" })), encodeURIComponent(JSON.stringify({ v: 1, p: 1, t: "x" }))]) expect(parseConsent(bad)).toBeNull();
  });

  it("uma mudança de MAJOR.MINOR da política pede nova escolha; um PATCH não", () => {
    const old = decide(true, "0.1.0");
    expect(validConsent(old, "0.1.1")).toEqual(old);
    expect(validConsent(old, "0.2.0")).toBeNull();
    expect(validConsent(old, "1.0.0")).toBeNull();
  });
});
