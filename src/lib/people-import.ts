import { z } from "zod";
import { csvCell } from "@/lib/finance";
import { optionalPhone } from "@/lib/phone";

export const MAX_IMPORT_ROWS = 2000;
export type Field = "name" | "phone" | "email" | "status" | "congregation" | "birthDate" | "optOut";
export type Mapping = Partial<Record<Field, number>>;
export type ImportRow = { line: number; name: string; status: "membro" | "visitante"; congregationId: string;
  phone: string | null; email: string | null; birthDate: string | null; allowWhatsapp: boolean };
export type RowResult = { line: number; name: string; row?: ImportRow; error?: string; duplicate?: "file" | "existing" };

export function decodeCsv(bytes: Uint8Array): string {
  try { return new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
  catch { return new TextDecoder("windows-1252").decode(bytes); } // "CSV" do Excel em português
}

export function parseCsv(input: string): string[][] {
  const text = input.replace(/^﻿/, "");
  const firstLine = text.slice(0, text.indexOf("\n") + 1 || text.length);
  const separator = [";", "\t", ","].reduce((best, next) => firstLine.split(next).length > firstLine.split(best).length ? next : best);
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (text[index + 1] === '"') { cell += '"'; index++; }
      else quoted = false;
    } else if (char === '"' && cell === "") quoted = true;
    else if (char === separator) { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const plain = (value: unknown) => String(value ?? "").normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

const columnHints: [Field, RegExp][] = [
  ["optOut", /whats|autoriza|receber|enviar/], ["birthDate", /nasc|aniver/], ["email", /e-?mail/],
  ["phone", /telefone|celular|fone|whatsapp|contato/], ["status", /situa|tipo|status|vinculo/],
  ["congregation", /congrega|unidade|campus/], ["name", /nome/],
];
export function suggestMapping(header: string[]): Mapping {
  const mapping: Mapping = {}, used = new Set<number>();
  for (const [field, hint] of columnHints) {
    const index = header.findIndex((title, position) => !used.has(position) && hint.test(plain(title))
      // "WhatsApp" sozinho é o número; a coluna de autorização fala em receber, enviar ou autorizar.
      && (field !== "optOut" || /autoriza|receber|enviar/.test(plain(title))));
    if (index >= 0) { mapping[field] = index; used.add(index); }
  }
  return mapping;
}

function isoDate(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString().slice(0, 10);
  const text = String(value).trim();
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const iso = br ? `${br[3]}-${br[2].padStart(2, "0")}-${br[1].padStart(2, "0")}` : text;
  return z.iso.date().safeParse(iso).success ? iso : undefined;
}

const email = z.email().max(254);

export function buildRows(cells: unknown[][], mapping: Mapping,
  defaults: { status: "membro" | "visitante"; congregationId: string; allowWhatsapp: boolean },
  congregations: { id: string; name: string }[], today: string): RowResult[] {
  const header = cells[0] ?? [];
  const lines = cells.slice(1).map((values, index) => ({ values, line: index + 2 }))
    .filter(({ values }) => values.some(value => String(value ?? "").trim() !== ""));
  if (lines.length > MAX_IMPORT_ROWS) throw new Error(`A planilha passa de ${MAX_IMPORT_ROWS} linhas`);
  // Só um título claramente negativo ("Não enviar", "Bloquear") inverte a resposta; na dúvida, "Sim" autoriza.
  const negative = /\bnao\b|bloque|recus|\bsair\b/.test(plain(header[mapping.optOut ?? -1]));

  return lines.map(({ values, line }) => {
    const at = (field: Field) => mapping[field] === undefined ? "" : values[mapping[field]!] ?? "";
    const text = (field: Field) => String(at(field)).trim();
    const name = text("name");
    const fail = (error: string): RowResult => ({ line, name, error });
    if (!name) return fail("Informe o nome");
    if (name.length > 160) return fail("Nome com mais de 160 caracteres");
    const phone = optionalPhone(text("phone"));
    if (!phone.ok) return fail(phone.message);
    const address = text("email").toLowerCase();
    if (address && !email.safeParse(address).success) return fail("E-mail inválido");
    const status = plain(text("status")) || defaults.status;
    if (status !== "membro" && status !== "visitante") return fail("Situação deve ser membro ou visitante");
    const wanted = plain(text("congregation"));
    const congregationId = wanted ? congregations.find(item => plain(item.name) === wanted)?.id : defaults.congregationId;
    if (!congregationId) return fail(wanted ? "Congregação não encontrada" : "Escolha uma congregação");
    const birthDate = isoDate(at("birthDate"));
    if (birthDate === undefined || (birthDate && (birthDate > today || birthDate < "1900-01-01"))) return fail("Data de nascimento inválida");
    // Resposta em branco segue a marcação padrão; resposta que não se entende conta como recusa.
    const answer = plain(text("optOut"));
    const refused = answer !== "" && !(negative ? /^(nao|n|false|0)\b/ : /^(sim|s|x|ok|true|1|autorizo|autorizado|autorizada|pode|aceito)\b/).test(answer);
    return { line, name, row: { line, name, status, congregationId, phone: phone.phone, email: address || null,
      birthDate, allowWhatsapp: defaults.allowWhatsapp && !refused && phone.phone !== null } };
  });
}

export function markDuplicates(rows: RowResult[], existing: { phones: Set<string>; emails: Set<string> }): RowResult[] {
  const phones = new Set<string>(), emails = new Set<string>();
  return rows.map(item => {
    if (!item.row) return item;
    const { phone, email: address } = item.row;
    const duplicate = (phone && existing.phones.has(phone)) || (address && existing.emails.has(address)) ? "existing" as const
      : (phone && phones.has(phone)) || (address && emails.has(address)) ? "file" as const : undefined;
    if (phone) phones.add(phone);
    if (address) emails.add(address);
    return duplicate ? { ...item, duplicate } : item;
  });
}

export const TEMPLATE_CSV = "\uFEFFNome;Telefone;E-mail;Situação;Congregação;Data de nascimento;Não enviar WhatsApp\r\n";

/** Possível repetida só vai se o gestor marcar a linha. */
export function rowsToSend(rows: RowResult[], confirmed: ReadonlySet<number>, declined: ReadonlySet<number> = new Set()): (ImportRow & { confirmDuplicate: boolean })[] {
  return rows.flatMap(item => item.row && (!item.duplicate || confirmed.has(item.line))
    ? [{ ...item.row, allowWhatsapp: item.row.allowWhatsapp && !declined.has(item.line), confirmDuplicate: Boolean(item.duplicate) }] : []);
}

export function rejectedCsv(rows: RowResult[], confirmed: ReadonlySet<number>, skipped: { line: number; reason: "duplicate" | "invalid" }[]): string {
  const refused = new Map(skipped.map(item => [item.line, item.reason === "duplicate" ? "Já cadastrada" : "Recusada ao gravar"]));
  const lines = rows.flatMap(item => {
    const reason = item.error ?? (item.duplicate && !confirmed.has(item.line) ? "Possível repetida não marcada" : refused.get(item.line));
    return reason ? [[String(item.line), item.name, reason].map(csvCell).join(";")] : [];
  });
  return `\uFEFF${[["Linha", "Nome", "Motivo"].map(csvCell).join(";"), ...lines].join("\r\n")}\r\n`;
}
