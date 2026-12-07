import { describe, expect, it } from "vitest";
import { parsePeopleFilters, peopleListUrl } from "./people-list";

describe("filtros de Pessoas", () => {
  it("aceita somente valores permitidos e congregações autorizadas", () => {
    expect(parsePeopleFilters({ q: "  Ana   Maria  ", status: "visitante", congregation: "own", sort: "name-asc", page: "2" }, ["own"]))
      .toEqual({ q: "Ana Maria", status: "visitante", congregation: "own", sort: "name-asc", page: 2 });
    expect(parsePeopleFilters({ status: "admin", congregation: "other", sort: "random", page: "-1" }, ["own"]))
      .toEqual({ q: "", status: "all", congregation: "all", sort: "recent", page: 1 });
  });
  it("preserva filtros e organização na paginação", () => {
    expect(peopleListUrl("org", { q: "Ana", status: "membro", congregation: "unit", sort: "name-desc", page: 1 }, 3))
      .toBe("/area/pessoas?org=org&q=Ana&status=membro&congregation=unit&sort=name-desc&page=3");
  });
});
