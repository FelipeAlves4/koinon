import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CareTasks, filterTasks, journeysForPerson } from "./care-tasks";
import type { CareTask, TaskJourneyOption } from "./care-types";

vi.mock("@/app/area/cuidado/actions", () => ({ saveCareTask: vi.fn(), setCareTaskStatus: vi.fn() }));

const me = "u1", other = "u2";
const person = { id: "p1", name: "Pessoa Sintética", status: "visitante", created_at: "2026-12-01T00:00:00Z", congregation_id: "c1", congregations: { name: "Centro" } };
const task = (over: Partial<CareTask>): CareTask => ({ id: "t1", person_id: "p1", journey_id: null, title: "Ligar", priority: "media", status: "pendente", due_date: "2026-12-20", assigned_user_id: me, ...over });
const options: TaskJourneyOption[] = [{ id: "j1", personId: "p1", label: "Pessoa — Boas-vindas · etapa 1" }, { id: "j2", personId: "p2", label: "Outra — Legado · Primeira visita" }];
const render = (tasks: CareTask[], truncated = false) => renderToStaticMarkup(createElement(CareTasks, { organizationId: "o1", people: [person], tasks, journeyOptions: options, assignees: null, currentUserId: me, truncated, today: "2026-12-09" }));

describe("care tasks", () => {
  it("lists pending tasks with person and due date", () => {
    const html = render([task({})]);
    expect(html).toContain("Ligar");
    expect(html).toContain("Pessoa Sintética");
    expect(html).toContain("Concluir");
  });
  it("offers only the journeys of the chosen person", () => {
    expect(journeysForPerson(options, "p1").map(item => item.id)).toEqual(["j1"]);
    expect(journeysForPerson(options, "")).toEqual([]);
  });
  it("filters by status and owner, pending by default", () => {
    const tasks = [task({ id: "a" }), task({ id: "b", status: "concluida" }), task({ id: "c", assigned_user_id: other })];
    expect(filterTasks(tasks, { status: "pendente", owner: "all" }, me).map(t => t.id)).toEqual(["a", "c"]);
    expect(filterTasks(tasks, { status: "all", owner: "mine" }, me).map(t => t.id)).toEqual(["a", "b"]);
    expect(filterTasks(tasks, { status: "concluida", owner: "all" }, me).map(t => t.id)).toEqual(["b"]);
  });
  it("warns when the list is truncated", () => {
    expect(render([task({})], true)).toContain("mais tarefas do que o exibido");
    expect(render([task({})], false)).not.toContain("mais tarefas do que o exibido");
  });
  it("uses the server date for late tasks, so a task due today is not late", () => {
    const html = render([task({ due_date: "2026-12-09" }), task({ id: "t2", title: "Antiga", due_date: "2026-12-08" })]);
    expect(html.match(/Em atraso/g)).toHaveLength(1);
  });
  it("keeps the clear-filters button outside the live region", () => {
    const html = renderToStaticMarkup(createElement(CareTasks, { organizationId: "o1", people: [person], tasks: [], journeyOptions: options, assignees: null, currentUserId: me, truncated: false, today: "2026-12-09", initialStatus: "all" } as never));
    expect(html).not.toMatch(/role="status"[^>]*>[^<]*<button/);
  });
  it("has an empty state without pending tasks", () => expect(render([])).toContain("Nenhuma tarefa pendente"));
  it("exposes a filter group", () => expect(render([])).toContain('aria-label="Filtros das tarefas"'));
});
