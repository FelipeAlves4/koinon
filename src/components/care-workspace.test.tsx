import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { careOverview } from "@/domain/care-overview";
import { CareWorkspace } from "./care-workspace";

vi.mock("@/app/area/cuidado/actions", () => ({ moveCareJourney: vi.fn(), saveCareTask: vi.fn(), setCareTaskStatus: vi.fn() }));

const person = { id: "p1", name: "Pessoa Sintética", status: "visitante", created_at: "2026-12-01T00:00:00Z", congregation_id: "c1", congregations: { name: "Centro" } };
const legacyJourney = { id: "j1", person_id: "p1", stage: "primeira-visita" as const, due_date: null, last_interaction_at: null, assigned_user_id: null, people: person };
const overview = careOverview({ custom: [{ personId: "p1" }, { personId: "p2" }], customTruncated: false, legacy: [{ personId: "p1", stage: "integracao" }], visitors: 2, pendingTasks: 3, overdueTasks: 1 });
const closed = { id: "c1", personId: "p9", personName: "Pessoa Encerrada", journeyName: "Boas-vindas", version: 2, currentStepId: "s2", steps: [{ id: "s1", title: "Ligar", instructions: "", allowMessages: false }, { id: "s2", title: "Visitar", instructions: "", allowMessages: false }], dueDate: null, state: "completed" as const, versionId: "v1", assigneeId: null };
const task = { id: "t1", person_id: "p1", journey_id: null, title: "Tarefa feita", priority: "media" as const, status: "concluida" as const, due_date: null, assigned_user_id: null };

const props = (over: object = {}) => ({
  organizationId: "o1", currentUserId: "u1", canManage: true, overview, customSlot: createElement("div", null, "SLOT-PERSONALIZADAS"), hasCustom: true, hasLegacy: true, hasPublished: true,
  today: "2026-12-09", assignees: null, people: [person], legacyJourneys: [legacyJourney], tasks: [task], journeyOptions: [], tasksTruncated: false,
  history: { journeys: [closed], truncated: false }, ...over,
});
const render = (over: object = {}, extra: object = {}) => renderToStaticMarkup(createElement(CareWorkspace, { ...props(over), ...extra } as never));

describe("care workspace", () => {
  it("renders one header and one set of indicators", () => {
    const html = render();
    expect(html.match(/<h2/g)).toHaveLength(1);
    expect(html.match(/aria-label="Indicadores de cuidado"/g)).toHaveLength(1);
    expect(html).toContain("Cuidado pastoral");
  });
  it("counts the person present in both journeys once and states the units", () => {
    const html = render();
    expect(html).toContain("Pessoas em acompanhamento");
    expect(html).toMatch(/Pessoas em acompanhamento<\/span><small>pessoas únicas/);
    expect(html).toContain("2 em jornadas personalizadas");
    expect(html).toContain("1 no acompanhamento legado");
    expect(html).toContain("1 nos dois");
  });
  it("shows a dash for unavailable counts, never zero", () => {
    const html = render({ overview: careOverview({ custom: null, customTruncated: false, legacy: [], visitors: null, pendingTasks: null, overdueTasks: null }) });
    expect(html).toContain("<strong>—</strong>");
    expect(html).not.toMatch(/<strong>0<\/strong><span>Pessoas em acompanhamento/);
  });
  it("opens on custom journeys when they have people", () => {
    const html = render();
    expect(html).toContain("SLOT-PERSONALIZADAS");
    expect(html).not.toContain("Primeira visita");
  });
  it("opens on the legacy board when only legacy exists", () => {
    const html = render({ hasCustom: false, hasPublished: false });
    expect(html).not.toContain("SLOT-PERSONALIZADAS");
    expect(html).toContain("Primeira visita");
  });
  it("opens on custom journeys when legacy has people but a journey is already published, so people can be enrolled", () => {
    expect(render({ hasCustom: false, hasPublished: true })).toContain("SLOT-PERSONALIZADAS");
  });
  it("lets the user choose the view", () => {
    const html = render();
    expect(html).toContain('aria-label="Visualização"');
    expect(html).toContain("Acompanhamento legado");
  });
  it("gives non managers the legacy view only, without custom history", () => {
    const html = render({ canManage: false, customSlot: null, history: { journeys: null, truncated: false } });
    expect(html).not.toContain("SLOT-PERSONALIZADAS");
    expect(html).toContain("Primeira visita");
    expect(render({ canManage: false, customSlot: null, history: { journeys: null, truncated: false } }, { initialTab: "historico" })).not.toContain("Pessoa Encerrada");
  });
  it("shows non managers the legacy count without custom parts or an outage message", () => {
    const staff = { canManage: false, customSlot: null, history: { journeys: null, truncated: false }, overview: careOverview({ custom: [], customTruncated: false, legacy: [{ personId: "p1", stage: "integracao" }], visitors: 1, pendingTasks: 0, overdueTasks: 0 }) };
    const html = render(staff);
    expect(html).toMatch(/<strong>1<\/strong><span>Pessoas em acompanhamento/);
    expect(html).not.toContain("em jornadas personalizadas");
    expect(render(staff, { initialTab: "historico" })).not.toContain("indisponível");
  });
  it("points aria-controls only at the panel that exists", () => {
    const html = render();
    expect(html.match(/aria-controls="/g)).toHaveLength(1);
    expect(html).toContain('aria-controls="care-panel-acompanhamentos"');
  });
  it("opens on custom journeys when legacy holds only integrated people", () => {
    expect(render({ hasCustom: false, hasLegacy: false })).toContain("SLOT-PERSONALIZADAS");
  });
  it("ignores a requested custom view the user is not allowed to see", () => {
    const html = render({ canManage: false, customSlot: null, history: { journeys: null, truncated: false } }, { initialView: "custom" });
    expect(html).not.toContain("SLOT-PERSONALIZADAS");
    expect(html).toContain("Primeira visita");
  });
  it("labels a finished custom journey as concluded, never integrated", () => {
    const html = render({}, { initialTab: "historico" });
    expect(html).toContain("Pessoa Encerrada");
    expect(html).toContain("Concluída");
    expect(html).not.toContain("Integrad");
  });
  it("lists finished tasks in the history", () => expect(render({}, { initialTab: "historico" })).toContain("Tarefa feita"));
  it("exposes three tabs", () => {
    const html = render();
    for (const name of ["Acompanhamentos", "Tarefas", "Histórico"]) expect(html).toContain(name);
    expect(html).toContain('role="tablist"');
  });
  it("shows the next step for an organization with no journey at all", () => {
    expect(render({ hasCustom: false, hasLegacy: false, customSlot: createElement("div", null, "SLOT-PERSONALIZADAS") })).toContain("SLOT-PERSONALIZADAS");
    expect(render({ hasCustom: false, hasLegacy: false, canManage: false, customSlot: null, legacyJourneys: [] })).toContain("Nenhum acompanhamento");
  });
});
