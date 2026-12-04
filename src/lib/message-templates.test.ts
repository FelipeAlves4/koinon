import { describe, expect, it } from "vitest";
import { hasOnlyAllowedVariables, renderTemplatePreview } from "./message-templates";

describe("message templates", () => {
  it("allows only the documented variables", () => {
    expect(hasOnlyAllowedVariables("Olá, {nome}! Até {data}." )).toBe(true);
    expect(hasOnlyAllowedVariables("Olá, {primeiro_nome}! {hora} · {congregacao}." )).toBe(true);
    expect(hasOnlyAllowedVariables("Olá, {telefone}!" )).toBe(false);
    expect(hasOnlyAllowedVariables("Olá, {nome" )).toBe(false);
    expect(hasOnlyAllowedVariables("Olá, nome}" )).toBe(false);
  });

  it("renders a safe preview without changing unknown text", () => {
    expect(renderTemplatePreview("Olá, {nome}!", { nome: "Mariana" })).toBe("Olá, Mariana!");
  });
});
