import { describe, expect, it } from "vitest";
import { buildRows, decodeCsv, markDuplicates, parseCsv, suggestMapping, rowsToSend, rejectedCsv, TEMPLATE_CSV, type Mapping } from "./people-import";

const sede = "31111111-1111-4111-8111-111111111111";
const congregations = [{ id: sede, name: "Sede" }];
const defaults = { status: "membro" as const, congregationId: sede, allowWhatsapp: true };
const mapping: Mapping = { name: 0, phone: 1, email: 2, status: 3, congregation: 4, birthDate: 5, optOut: 6 };
const header = ["Nome completo", "Celular", "E-mail", "Situação", "Congregação", "Data de nascimento", "Não enviar WhatsApp"];
const build = (...rows: unknown[][]) => buildRows([header, ...rows], mapping, defaults, congregations, "2026-12-23");

describe("people import", () => {
  it("reads Brazilian Excel CSV", () => {
    const bytes = Uint8Array.from(Buffer.from("Nome;Telefone\r\nJoão Conceição;(11) 99999-8888\r\n", "latin1"));
    expect(parseCsv(decodeCsv(bytes))).toEqual([["Nome", "Telefone"], ["João Conceição", "(11) 99999-8888"]]);
  });
  it("reads comma files, BOM and quoted fields with separator and line break", () => {
    expect(parseCsv(decodeCsv(new TextEncoder().encode('﻿Nome,Nota\n"Silva, Ana","linha 1\nlinha ""2"""\n'))))
      .toEqual([["Nome", "Nota"], ["Silva, Ana", 'linha 1\nlinha "2"']]);
  });
  it("suggests columns", () => expect(suggestMapping(header)).toEqual(mapping));
  it("normalizes a row", () => {
    expect(build(["  Ana Lima ", 11999998888, "ANA@Exemplo.invalid", "VISITANTE", "sede", "05/03/1990", ""])[0].row).toEqual({
      line: 2, name: "Ana Lima", status: "visitante", congregationId: sede, phone: "+5511999998888",
      email: "ana@exemplo.invalid", birthDate: "1990-03-05", allowWhatsapp: true,
    });
  });
  it("accepts the other phone and date shapes and applies the defaults", () => {
    const [a, b] = build(["A", "5511999998888", "", "", "", "1990-03-05"], ["B", "", "", "Membro", "", new Date(Date.UTC(1990, 2, 5))]);
    expect(a.row).toMatchObject({ phone: "+5511999998888", status: "membro", congregationId: sede, birthDate: "1990-03-05" });
    expect(b.row).toMatchObject({ phone: null, birthDate: "1990-03-05", allowWhatsapp: false });
  });
  it("respects the opt-out column in both directions", () => {
    expect(build(["A", "11999998888", "", "", "", "", "Sim"])[0].row!.allowWhatsapp).toBe(false);
    const receive = buildRows([["Nome", "Telefone", "Receber WhatsApp"], ["A", "11999998888", "não"], ["B", "11999998887", ""]],
      { name: 0, phone: 1, optOut: 2 }, defaults, congregations, "2026-12-23");
    expect(receive.map(item => item.row!.allowWhatsapp)).toEqual([false, true]);
  });
  it("explains what is wrong with a line", () => {
    const errors = build(["", "11999998888"], ["A", "123"], ["A", "", "x"], ["A", "", "", "líder"], ["A", "", "", "", "Outra"],
      ["A", "", "", "", "", "31/02/1990"], ["A", "", "", "", "", "01/01/2030"]).map(item => item.error);
    expect(errors[0]).toBe("Informe o nome");
    expect(errors.every(Boolean)).toBe(true);
  });
  it("skips blank lines and keeps the spreadsheet line number", () => {
    expect(build(["", "", ""], ["A"]).map(item => item.line)).toEqual([3]);
  });
  it("refuses more than 2000 lines", () => {
    expect(() => build(...Array.from({ length: 2001 }, () => ["A"]))).toThrow("A planilha passa de 2000 linhas");
  });
  it("marks repeated contacts instead of dropping them", () => {
    const rows = markDuplicates(build(["A", "11999998888"], ["B", "11999998888"], ["C", "", "c@exemplo.invalid"]),
      { phones: new Set(), emails: new Set(["c@exemplo.invalid"]) });
    expect(rows.map(item => item.duplicate)).toEqual([undefined, "file", "existing"]);
  });
});

describe("people import dialog rules", () => {
  const rows = markDuplicates(build(["A", "11999998888"], ["B", "11999998888"], ["=SOMA(A1)", "1"]), { phones: new Set(), emails: new Set() });
  it("sends a repeated line only when the manager confirms it", () => {
    expect(rowsToSend(rows, new Set()).map(row => [row.line, row.confirmDuplicate])).toEqual([[2, false]]);
    expect(rowsToSend(rows, new Set([3])).map(row => [row.line, row.confirmDuplicate])).toEqual([[2, false], [3, true]]);
  });
  it("lists what stayed out, without letting a cell run as a formula", () => {
    const csv = rejectedCsv(rows, new Set(), []);
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain(`"'=SOMA(A1)"`);
    expect(csv).toContain(`"3";"B";"Possível repetida não marcada"`);
    expect(csv).not.toContain(`"2";"A"`);
    expect(rejectedCsv(rows, new Set([3]), [{ line: 2, reason: "duplicate" }])).toContain(`"2";"A";"Já cadastrada"`);
  });
  it("offers a template whose columns are all recognised", () => {
    expect(Object.keys(suggestMapping(parseCsv(TEMPLATE_CSV)[0])).sort()).toEqual(["birthDate", "congregation", "email", "name", "optOut", "phone", "status"]);
  });
});

describe("consent answers never turn a no into a yes", () => {
  const answers = (title: string, ...values: string[]) => buildRows([["Nome", "Telefone", title], ...values.map(value => ["A", "11999998888", value])],
    { name: 0, phone: 1, optOut: 2 }, defaults, congregations, "2026-12-23").map(item => item.row!.allowWhatsapp);
  it.each(["Autoriza WhatsApp", "Enviar WhatsApp?", "Pode enviar mensagens?", "Recebe WhatsApp", "Aceita WhatsApp", "WhatsApp", "Consentimento"])("%s", title => {
    expect(answers(title, "Sim", "Autorizo", "Não", "Não autorizo", "n", "talvez", "")).toEqual([true, true, false, false, false, false, true]);
  });
  it.each(["Não enviar WhatsApp", "Bloquear WhatsApp", "Sair da lista"])("%s", title => {
    expect(answers(title, "Sim", "x", "talvez", "Não", "n", "")).toEqual([false, false, false, true, true, true]);
  });
});

describe("per person WhatsApp choice", () => {
  it("removes the authorization only from the unticked line", () => {
    const rows = build(["A", "11999998888"], ["B", "11999998887"]);
    expect(rowsToSend(rows, new Set(), new Set([3])).map(row => row.allowWhatsapp)).toEqual([true, false]);
  });
});
