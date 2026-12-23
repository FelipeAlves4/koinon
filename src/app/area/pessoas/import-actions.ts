"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { MAX_IMPORT_ROWS, type ImportRow } from "@/lib/people-import";
import { createClient } from "@/lib/supabase/server";
import { assertManager } from "./assert-manager";

const uuid = z.string().uuid();
const rowSchema = z.object({
  line: z.number().int().positive(), name: z.string().trim().min(1).max(160), status: z.enum(["membro", "visitante"]),
  congregationId: uuid, phone: z.string().regex(/^\+[1-9][0-9]{7,14}$/).nullable(), email: z.email().max(254).nullable(),
  birthDate: z.iso.date().nullable(), allowWhatsapp: z.boolean(), confirmDuplicate: z.boolean(),
});
const inputSchema = z.object({
  importId: uuid, organizationId: uuid, fileName: z.string().max(400), consentDeclared: z.boolean(),
  rows: z.array(rowSchema).min(1).max(MAX_IMPORT_ROWS),
});
const resultSchema = z.object({ imported: z.number(), skipped: z.array(z.object({ line: z.number(), reason: z.enum(["duplicate", "invalid"]) })) });

export async function findExistingContacts(organizationId: string, phones: string[], emails: string[]): Promise<{ phones: string[]; emails: string[] }> {
  const org = uuid.parse(organizationId);
  const lists = z.array(z.string().max(254)).max(MAX_IMPORT_ROWS);
  await assertManager(org);
  const db = await createClient();
  const find = async (column: "phone" | "email", values: string[]) => {
    const found: string[] = [];
    // Em blocos: a lista vai no endereço da consulta, que tem limite de tamanho.
    for (let start = 0; start < values.length; start += 200) {
      const { data, error } = await db.from("people").select(column).eq("organization_id", org).in(column, values.slice(start, start + 200));
      if (error) throw new Error("Não foi possível conferir os cadastros existentes.");
      for (const item of data ?? []) found.push(String((item as Record<string, unknown>)[column]));
    }
    return found;
  };
  return { phones: await find("phone", lists.parse(phones)), emails: await find("email", lists.parse(emails)) };
}

export async function importPeople(input: { importId: string; organizationId: string; fileName: string; consentDeclared: boolean;
  rows: (ImportRow & { confirmDuplicate: boolean })[] }): Promise<
  { ok: true; imported: number; skipped: { line: number; reason: "duplicate" | "invalid" }[] } | { ok: false; message: string }> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Os dados da planilha não passaram na conferência. Escolha o arquivo novamente." };
  const { importId, organizationId, fileName, consentDeclared, rows } = parsed.data;
  await assertManager(organizationId);
  const db = await createClient();
  const { data, error } = await db.rpc("import_people", {
    p_import_id: importId, p_organization_id: organizationId, p_file_name: fileName.slice(0, 200), p_consent_declared: consentDeclared,
    p_rows: rows.map(row => ({ line: row.line, name: row.name, status: row.status, congregation_id: row.congregationId,
      phone: row.phone, email: row.email, birth_date: row.birthDate,
      allow_whatsapp: consentDeclared && row.allowWhatsapp, confirm_duplicate: row.confirmDuplicate })),
  });
  const result = resultSchema.safeParse(data);
  if (error || !result.success) return { ok: false, message: "Não foi possível importar. Tente novamente; nada é cadastrado duas vezes." };
  revalidatePath("/area/pessoas");
  return { ok: true, ...result.data };
}
