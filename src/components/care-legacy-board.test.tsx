import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CareLegacyBoard } from "./care-legacy-board";
import type { CareJourney } from "./care-types";

vi.mock("@/app/area/cuidado/actions", () => ({ moveCareJourney: vi.fn() }));

const me = "00000000-0000-4000-8000-0000000000b1";
const other = "00000000-0000-4000-8000-0000000000b2";
const person = { id: "p1", name: "Pessoa Sintética", status: "visitante", created_at: "2026-12-01T00:00:00Z", congregation_id: "c1", congregations: { name: "Centro" } };
const journey = { id: "j1", person_id: "p1", stage: "primeira-visita" as const, due_date: null, last_interaction_at: null, assigned_user_id: other, people: person };
const integrated = { ...journey, id: "j2", person_id: "p2", stage: "integrado" as const };
const render = (assignees: { id: string; label: string }[] | null, journeys: CareJourney[] = [journey]) => renderToStaticMarkup(createElement(CareLegacyBoard, { organizationId: "o1", currentUserId: me, assignees, people: [person], journeys, tasks: [] }));

describe("quadro legado", () => {
  it("chooses the owner from the team by name, never as an identifier", () => {
    const html = render([{ id: me, label: "eu@exemplo.invalid" }, { id: other, label: "pastoral@exemplo.invalid" }]);
    expect(html).not.toContain("UUID");
    expect(html).toContain(`<option value="${other}" selected="">pastoral@exemplo.invalid</option>`);
    expect(html).toContain("<dd>pastoral@exemplo.invalid</dd>");
  });
  it("still lets the user take the follow-up when the team list is unavailable", () => expect(render(null)).toContain("Atribuir a mim"));
  it("has exactly one filter bar and no page heading or global indicators", () => {
    const html = render(null);
    expect(html.match(/Filtros das etapas de integração/g)).toHaveLength(1);
    expect(html).not.toContain("care-heading");
    expect(html).not.toContain("Indicadores de cuidado");
  });
  it("does not invent a task priority when there is no pending task", () => expect(render(null)).not.toContain("Prioridade média"));
  it("shows the integration rate only here and names it legacy", () => {
    const html = render(null, [journey, integrated]);
    expect(html).toContain("Taxa de integração das etapas de integração");
    expect(html).toContain("50%");
  });
});
