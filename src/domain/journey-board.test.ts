import { describe, expect, it } from "vitest";
import { boardColumns, filterInstances, journeyVersions, noFilters, type BoardInstance } from "./journey-board";

const step = (id: string, title = id) => ({ id, title, instructions: "", dueDays: null, createTask: false });
const item = (id: string, over: Partial<BoardInstance> = {}): BoardInstance => ({ id, versionId: "v2", journeyName: "Acolhimento", version: 2, currentStepId: "a", steps: [step("a"), step("b")], dueDate: null, state: "open", assigneeId: null, ...over });
const published = [{ versionId: "v2", name: "Acolhimento", number: 2, steps: [step("a"), step("b")] }, { versionId: "s1", name: "Batismo", number: 1, steps: [step("x")] }];

describe("versões do quadro", () => {
  it("keeps an older version separate, with its own steps", () => {
    const old = item("1", { versionId: "v1", version: 1, steps: [step("a"), step("b"), step("c")] });
    const versions = journeyVersions(published, [old]);
    expect(versions.map(v => [v.versionId, v.label, v.steps.length])).toEqual([
      ["v2", "Acolhimento · versão 2", 2], ["s1", "Batismo · versão 1", 1], ["v1", "Acolhimento · versão 1 (anterior)", 3],
    ]);
  });
});

describe("colunas", () => {
  it("follows the version steps and counts people in each", () => {
    const columns = boardColumns([step("a"), step("b"), step("c")], [item("1"), item("2", { currentStepId: "c" }), item("3")]);
    expect(columns.map(c => [c.step.id, c.items.map(i => i.id)])).toEqual([["a", ["1", "3"]], ["b", []], ["c", ["2"]]]);
  });
});

describe("filtros", () => {
  const items = [
    item("late", { dueDate: "2027-01-09", assigneeId: "ana" }),
    item("soon", { dueDate: "2027-01-17" }),
    item("far", { dueDate: "2027-01-18" }),
    item("done", { state: "completed", assigneeId: "ana" }),
    item("other", { versionId: "s1" }),
  ];
  const ids = (over: Partial<typeof noFilters>) => filterInstances(items, { ...noFilters, ...over }, "2027-01-10").map(i => i.id);

  it("shows open journeys by default", () => expect(ids({})).toEqual(["late", "soon", "far", "other"]));
  it("filters by version, responsible and situation", () => {
    expect(ids({ versionId: "s1" })).toEqual(["other"]);
    expect(ids({ assignee: "ana", situation: "all" })).toEqual(["late", "done"]);
    expect(ids({ assignee: "none", versionId: "v2" })).toEqual(["soon", "far"]);
    expect(ids({ situation: "completed" })).toEqual(["done"]);
  });
  it("filters by due date", () => {
    expect(ids({ due: "late" })).toEqual(["late"]);
    expect(ids({ due: "week" })).toEqual(["soon"]);
    expect(ids({ due: "none" })).toEqual(["other"]);
  });
});
