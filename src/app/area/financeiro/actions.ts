"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getFinanceAccess, requireFinanceAccess } from "@/lib/finance-server";
import { parseBrlCents } from "@/lib/finance";

const uuid = z.uuid();
const validDate = z.iso.date();
function field(form: FormData, key: string): string { return String(form.get(key) ?? "").trim(); }
function route(org: string, section = "", status = "invalid") {
  redirect(`/area/financeiro${section}?org=${encodeURIComponent(org)}&status=${status}`);
}
function organization(form: FormData): string {
  const org = field(form, "org");
  if (!uuid.safeParse(org).success) redirect("/area?notice=access");
  return org;
}
async function call(name: string, args: Record<string, unknown>, org: string, section = "") {
  const db = await createClient();
  const { error } = await db.rpc(name, args);
  if (error) {
    route(org, section, "error");
  }
  revalidatePath("/area/financeiro", "layout");
  route(org, section, "saved");
}
export async function activateFinance(form: FormData) {
  const org = organization(form);
  const access = await getFinanceAccess(org);
  if (!access || access.membershipRole !== "gestor" || access.role) route(org);
  await call("finance_activate", { p_organization_id: org }, org);
}
/** Resposta das ações feitas em janela: a janela continua aberta, com o que foi digitado, se algo falhar. */
export type FinanceResult = { ok: true } | { ok: false; message: string };
const invalid = (message = "Confira os dados informados."): FinanceResult => ({ ok: false, message });
const writers = ["administrador_financeiro", "tesoureiro"] as const;

async function write(name: string, args: Record<string, unknown>): Promise<FinanceResult> {
  const db = await createClient();
  const { error } = await db.rpc(name, args);
  if (error) return invalid("Não foi possível concluir. Confira seu acesso e tente novamente.");
  revalidatePath("/area/financeiro", "layout");
  return { ok: true };
}
/** Campos comuns ao lançamento novo e à correção; `null` quando algum não passa. */
function entryFields(form: FormData) {
  const kind = field(form, "kind"), category = field(form, "category"), date = field(form, "date");
  const contributor = field(form, "contributor"), description = field(form, "description");
  let cents: bigint;
  try { cents = parseBrlCents(field(form, "amount")); } catch { return null; }
  if (!["receita", "despesa"].includes(kind) || !uuid.safeParse(category).success || !validDate.safeParse(date).success
    || (contributor && !uuid.safeParse(contributor).success) || description.length > 500) return null;
  return { p_kind: kind, p_category_id: category, p_amount_cents: cents.toString(), p_occurred_on: date,
    p_description: description, p_contributor_person_id: kind === "receita" && contributor ? contributor : null };
}
const invalidEntry = "Confira o valor (ex.: 1.250,00), a categoria e a data.";

export async function saveEntry(form: FormData): Promise<FinanceResult> {
  const org = organization(form);
  await requireFinanceAccess(org, [...writers]);
  const entry = entryFields(form);
  if (!entry) return invalid(invalidEntry);
  return write("finance_create_entry", { p_organization_id: org, ...entry });
}
export async function voidEntry(form: FormData): Promise<FinanceResult> {
  const org = organization(form);
  await requireFinanceAccess(org, [...writers]);
  const id = field(form, "id"), reason = field(form, "reason");
  if (!uuid.safeParse(id).success || reason.length < 5 || reason.length > 500) return invalid("Informe o motivo com ao menos 5 letras.");
  return write("finance_void_entry", { p_organization_id: org, p_entry_id: id, p_reason: reason });
}
export async function correctEntry(form: FormData): Promise<FinanceResult> {
  const org = organization(form);
  await requireFinanceAccess(org, [...writers]);
  const id = field(form, "id"), reason = field(form, "reason"), entry = entryFields(form);
  if (!entry || !uuid.safeParse(id).success) return invalid(invalidEntry);
  if (reason.length < 5 || reason.length > 500) return invalid("Informe o motivo com ao menos 5 letras.");
  return write("finance_correct_entry", { p_organization_id: org, p_entry_id: id, ...entry, p_reason: reason });
}
export async function searchContributors(organizationId: string, query: string): Promise<{ id: string; name: string }[] | null> {
  const term = query.trim();
  if (!uuid.safeParse(organizationId).success || term.length < 2 || term.length > 80) return [];
  await requireFinanceAccess(organizationId, [...writers]);
  const db = await createClient();
  const { data, error } = await db.rpc("finance_contributor_options", { p_organization_id: organizationId, p_query: term });
  return error ? null : (data ?? []) as { id: string; name: string }[];
}
export async function saveCategory(form: FormData): Promise<FinanceResult> {
  const org = organization(form);
  await requireFinanceAccess(org, [...writers]);
  const id = field(form, "id"), kind = field(form, "kind"), name = field(form, "name");
  if ((id && !uuid.safeParse(id).success) || !["receita", "despesa"].includes(kind)
    || name.length < 2 || name.length > 80) return invalid("Use um nome com 2 a 80 letras.");
  return write("finance_save_category", { p_organization_id: org, p_id: id || null, p_kind: kind,
    p_name: name, p_active: field(form, "active") !== "false" });
}
export async function savePix(form: FormData) {
  const org = organization(form);
  await requireFinanceAccess(org, ["administrador_financeiro"]);
  const key = field(form, "key"), type = field(form, "type"), instructions = field(form, "instructions");
  if ((key && !["cpf", "cnpj", "email", "telefone", "aleatoria"].includes(type))
    || (!key && field(form, "published") === "on") || instructions.length > 1500) route(org, "/configuracoes");
  await call("finance_save_settings", { p_organization_id: org, p_pix_key: key || null,
    p_pix_type: key ? type : null, p_instructions: instructions,
    p_published: field(form, "published") === "on" }, org, "/configuracoes");
}
export async function setFinanceAccess(form: FormData) {
  const org = organization(form);
  await requireFinanceAccess(org, ["administrador_financeiro"]);
  const target = field(form, "target"), role = field(form, "role");
  if (!uuid.safeParse(target).success || !["administrador_financeiro", "tesoureiro", "leitor_financeiro"].includes(role)) route(org, "/acessos");
  await call("finance_set_access", { p_organization_id: org, p_target_id: target,
    p_role: role, p_active: field(form, "active") !== "false" }, org, "/acessos");
}

export async function requestFinanceRecovery(form: FormData) {
  const org = organization(form);
  const reason = field(form, "reason"), evidence = field(form, "evidence");
  if (reason.length < 20 || reason.length > 500 || evidence.length > 120) route(org, "", "invalid");
  const db = await createClient();
  const { error } = await db.rpc("finance_request_recovery", {
    p_organization_id: org, p_reason: reason, p_evidence_reference: evidence || null,
  });
  if (error) route(org, "", "error");
  route(org, "", "recovery_requested");
}

export async function approveFinanceRecoveryAsManager(form: FormData) {
  const org = organization(form), requestId = field(form, "request_id");
  if (!uuid.safeParse(requestId).success) route(org, "", "invalid");
  const db = await createClient();
  const { error } = await db.rpc("finance_approve_recovery_as_manager", { p_request_id: requestId });
  if (error) route(org, "", "error");
  revalidatePath("/area/financeiro", "layout");
  route(org, "", "recovery_approved");
}

export async function approveFinanceRecoveryAsSupport(form: FormData) {
  const requestId = field(form, "request_id");
  if (!uuid.safeParse(requestId).success) redirect("/platform/finance-recovery?status=invalid");
  const db = await createClient();
  const { error } = await db.rpc("finance_approve_recovery_as_support", { p_request_id: requestId });
  redirect(`/platform/finance-recovery?status=${error ? "error" : "saved"}`);
}
