import { describe,expect,it } from "vitest";
import { safeNextPath } from "./session-exchange";

describe("retorno após autenticação",()=>{
 it("preserva apenas destinos locais autorizados",()=>{
  expect(safeNextPath("/comunidade")).toBe("/comunidade");
  expect(safeNextPath("/convite/abcdefghijklmnopqrstuv")).toBe("/convite/abcdefghijklmnopqrstuv");
  expect(safeNextPath("/area/pessoas")).toBe("/area/pessoas");
  expect(safeNextPath("//evil.test")).toBe("/area");
  expect(safeNextPath("/comunidade/../platform")).toBe("/area");
  expect(safeNextPath("https://evil.test")).toBe("/area");
 });
});
