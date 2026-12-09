import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CarePanel } from "./care-panel";

vi.mock("@/app/area/cuidado/actions", () => ({ moveCareJourney: vi.fn(), saveCareTask: vi.fn(), setCareTaskStatus: vi.fn() }));

const me = "00000000-0000-4000-8000-0000000000b1";
const other = "00000000-0000-4000-8000-0000000000b2";
const person = { id: "p1", name: "Pessoa Sintética", status: "visitante", created_at: new Date().toISOString(), congregation_id: "c1", congregations: { name: "Centro" } };
const journey = { id: "j1", person_id: "p1", stage: "primeira-visita" as const, due_date: null, last_interaction_at: null, assigned_user_id: other, people: person };
const render = (assignees: { id: string; label: string }[] | null) => renderToStaticMarkup(createElement(CarePanel, { organizationId: "o1", currentUserId: me, assignees, people: [person], journeys: [journey], tasks: [], periodVisits: 0 }));

describe("responsável no quadro de cuidado", () => {
  it("is chosen from the team by name, never typed as an identifier", () => {
    const html = render([{ id: me, label: "eu@exemplo.invalid" }, { id: other, label: "pastoral@exemplo.invalid" }]);
    expect(html).not.toContain("UUID");
    expect(html).toContain(`<option value="${other}" selected="">pastoral@exemplo.invalid</option>`);
    expect(html).toContain("<dd>pastoral@exemplo.invalid</dd>");
  });

  it("still lets the user take the follow-up when the team list is unavailable", () => {
    const html = render(null);
    expect(html).not.toContain("UUID");
    expect(html).toContain("Atribuir a mim");
  });
});
