import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { JourneyInstances } from "./journey-instances";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/area/jornadas/actions", () => ({ cancelJourney: vi.fn(), completeJourneyStep: vi.fn(), enrollPerson: vi.fn() }));
vi.mock("@/app/area/jornadas/journeys.css", () => ({}));

const ana = "00000000-0000-4000-8000-0000000000b1";
const steps = ["Agradecer", "Convidar", "Conversar"].map((title, i) => ({ id: `step-${i}`, title, instructions: "", dueDays: null, createTask: false, allowMessages: i === 0 }));
const instance = { id: "j1", personId: "p1", personName: "Pessoa Sintética", journeyName: "Acolhimento", version: 2, versionId: "v2", assigneeId: ana, currentStepId: "step-0", steps, dueDate: "2027-01-08", state: "open" as const };
const render = (over: Partial<ComponentProps<typeof JourneyInstances>> = {}) => renderToStaticMarkup(createElement(JourneyInstances, {
  organizationId: "o1", today: "2027-01-10", instances: [instance], options: [], assignees: [{ id: ana, label: "ana@exemplo.invalid" }],
  published: [{ versionId: "v2", name: "Acolhimento", number: 2, steps }], ...over }));

describe("jornadas no Cuidado", () => {
  it("shows responsible, situation and next step on each card", () => {
    const html = render();
    for (const text of ["ana@exemplo.invalid", "Atrasada", "Próximo passo", "Etapa 1 de 3: Agradecer", "Depois: Convidar", "Acolhimento · versão 2"]) expect(html).toContain(text);
  });
  it("builds one column per published step, with counts", () => {
    const html = render({ initialView: "kanban" });
    expect(html.match(/class="journey-column"/g)).toHaveLength(3);
    expect(html).toContain('aria-label="Agradecer: 1 pessoa"');
    expect(html).toContain('aria-label="Convidar: 0 pessoas"');
  });
  it("never presents the step message note as an authorization", () => {
    const html = render();
    expect(html).not.toContain("Mensagens permitidas");
    expect(html).toContain("A jornada não envia nada.");
  });
  it("guides the user when there is nothing to show", () => {
    expect(render({ instances: [], published: [] })).toContain("Publique uma jornada");
    expect(render({ instances: [] })).toContain("Ninguém nesta jornada ainda");
  });
});
