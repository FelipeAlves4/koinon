import {describe,it,expect} from "vitest";
import {announcementLocalInputToUtc,announcementUtcToLocalInput} from "./announcement-datetime";

describe("horário local de avisos",()=>{
 it("converte a edição de Brasília para UTC e retorna ao mesmo valor",()=>{
  expect(announcementLocalInputToUtc("2026-12-11T09:30")).toBe("2026-12-11T12:30:00.000Z");
  expect(announcementUtcToLocalInput("2026-12-11T12:30:00.000Z")).toBe("2026-12-11T09:30");
 });
 it("recusa data inválida ou horário inexistente",()=>{
  expect(announcementLocalInputToUtc("2026-02-30T10:00")).toBeNull();
  expect(announcementLocalInputToUtc("texto")).toBeNull();
 });
});
