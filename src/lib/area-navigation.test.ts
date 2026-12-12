import { describe, expect, it } from "vitest";
import { filterNavigation, moduleVisible } from "./area-navigation";

const groups = [
  { label: "Início", items: [{ slug: "visao-geral" }] },
  { label: "Comunidade", items: [{ slug: "pessoas" }, { slug: "cuidado" }, { slug: "jornadas" }] },
  { label: "Operação", items: [{ slug: "automacoes" }, { slug: "comunicacao" }, { slug: "conectividade" }] },
];

describe("navegação por papel", () => {
  it("gestor vê tudo", () => {
    expect(filterNavigation(groups, true)).toEqual(groups);
  });
  it("colaborador vê só o que consegue abrir e perde grupos vazios", () => {
    const visible = filterNavigation(groups, false);
    expect(visible.map(group => group.label)).toEqual(["Início", "Comunidade"]);
    expect(visible[1].items).toEqual([{ slug: "cuidado" }]);
  });
  it("módulos desconhecidos continuam visíveis (o servidor decide)", () => {
    expect(moduleVisible("agenda", false)).toBe(true);
    expect(moduleVisible("pessoas", false)).toBe(false);
  });
});
