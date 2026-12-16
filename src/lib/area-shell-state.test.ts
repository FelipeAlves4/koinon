import { describe, expect, it } from "vitest";
import { resolveShellState } from "./area-shell-state";

const memberships = [
  { organization_id: "a", role: "gestor" as const, active: true },
  { organization_id: "b", role: "colaborador" as const, active: true },
];
const organizations = [{ id: "b", name: "Beta" }, { id: "a", name: "Alfa" }];
const state = (pathname: string, requested: string | null) => resolveShellState(pathname, requested, memberships, organizations);

describe("resolveShellState", () => {
  it("usa a igreja do endereço quando há vínculo com ela", () => {
    expect(state("/area/cuidado", "b")).toMatchObject({ module: "cuidado", organization: { id: "b", name: "Beta" }, canManage: false });
  });
  it("nunca assume uma igreja sem vínculo: cai na primeira, como as páginas", () => {
    expect(state("/area", "alheia")).toMatchObject({ module: "visao-geral", organization: { id: "a", name: "Alfa" }, canManage: true });
    expect(state("/area", null).organization.id).toBe("a");
  });
  it("identifica o módulo também nas telas de detalhe", () => {
    expect(state("/area/pessoas/123", null).module).toBe("pessoas");
    expect(state("/area/jornadas/editor", null).module).toBe("jornadas");
  });
  it("mantém um nome neutro quando a igreja não pôde ser lida", () => {
    expect(resolveShellState("/area", "a", memberships, []).organization).toEqual({ id: "a", name: "Organização autorizada" });
  });
});
