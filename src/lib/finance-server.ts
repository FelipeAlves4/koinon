import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { requirePilotSession } from "@/lib/pilot-auth";
import { buildFinanceCsv, type FinanceExportRow } from "@/lib/finance";

export type FinanceRole = "administrador_financeiro" | "tesoureiro" | "leitor_financeiro";
export type FinanceAccess = { organizationId: string; membershipRole: string; role: FinanceRole | null };
export type FinanceCategory = { id: string; kind: "receita" | "despesa"; name: string; active: boolean };
export type FinanceHistoryRow = {
  id: string; occurred_on: string; kind: "receita" | "despesa"; category_id: string;
  category_name: string; amount_cents: string; description: string; contributor_name: string | null;
  status: "lancado" | "anulado"; correction_of_id: string | null;
};
export type FinanceSummaryRow = { month_start: string; kind: "receita" | "despesa"; total_cents: string; entry_count: number };

const roles: FinanceRole[] = ["administrador_financeiro", "tesoureiro", "leitor_financeiro"];
function isFinanceRole(value: unknown): value is FinanceRole { return roles.includes(value as FinanceRole); }

/** `cache`: a página e cada consulta financeira dividem a mesma verificação dentro de um pedido. */
export const getFinanceAccess = cache(async function getFinanceAccess(requested?: string): Promise<FinanceAccess | null> {
  const session = await requirePilotSession();
  if (session.state !== "active") return null;
  const membership = requested
    ? session.memberships.find(item => item.organization_id === requested)
    : session.memberships[0];
  if (!membership) return null;
  const user = await getSessionUser();
  if (!user) return null;
  const db = await createClient();
  const { data, error } = await db.from("finance_access").select("role")
    .eq("organization_id", membership.organization_id).eq("identity_id", user.id).eq("active", true).maybeSingle();
  if (error) throw new Error("Não foi possível verificar o acesso financeiro.");
  return { organizationId: membership.organization_id, membershipRole: membership.role,
    role: isFinanceRole(data?.role) ? data.role : null };
});

/**
 * Entrada das telas financeiras: resolve só a igreja e o acesso. Não usa `getAreaContext`, que também
 * consulta pessoas, jornadas e tarefas que o financeiro não mostra.
 */
export async function getFinancePage(requested?: string): Promise<FinanceAccess> {
  const session = await requirePilotSession();
  if (session.state !== "active") redirect("/area?notice=access");
  const org = session.memberships.some(item => item.organization_id === requested)
    ? requested! : session.memberships[0].organization_id;
  const access = await getFinanceAccess(org);
  if (!access) redirect("/area?notice=access");
  return access;
}

export async function requireFinanceAccess(organizationId: string, allowed: FinanceRole[] = roles): Promise<FinanceAccess> {
  const access = await getFinanceAccess(organizationId);
  if (!access?.role || !allowed.includes(access.role)) throw new Error("Acesso financeiro não autorizado.");
  return access;
}

export function financeMonthRange(month: string): { start: string; end: string; yearStart: string; yearEnd: string } {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("Mês inválido.");
  const [year, monthNumber] = month.split("-").map(Number);
  const endYear = monthNumber === 12 ? year + 1 : year;
  const endMonth = monthNumber === 12 ? 1 : monthNumber + 1;
  return { start: month + "-01", end: `${endYear}-${String(endMonth).padStart(2, "0")}-01`,
    yearStart: `${year}-01-01`, yearEnd: `${year + 1}-01-01` };
}

export function currentFinanceMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit" }).formatToParts(now);
  return `${parts.find(part => part.type === "year")?.value}-${parts.find(part => part.type === "month")?.value}`;
}

export async function listFinanceCategories(organizationId: string): Promise<FinanceCategory[]> {
  await requireFinanceAccess(organizationId);
  const db = await createClient();
  const { data, error } = await db.from("finance_categories").select("id,kind,name,active")
    .eq("organization_id", organizationId).order("kind").order("name");
  if (error) throw new Error("Não foi possível carregar as categorias financeiras.");
  return (data ?? []) as FinanceCategory[];
}

export async function loadFinanceSummary(organizationId: string, month: string): Promise<{
  monthly: FinanceSummaryRow[]; annual: FinanceSummaryRow[];
}> {
  await requireFinanceAccess(organizationId);
  const range = financeMonthRange(month);
  const db = await createClient();
  const [monthly, annual] = await Promise.all([
    db.rpc("finance_period_summary", { p_organization_id: organizationId, p_period_start: range.start, p_period_end: range.end }),
    db.rpc("finance_period_summary", { p_organization_id: organizationId, p_period_start: range.yearStart, p_period_end: range.yearEnd }),
  ]);
  if (monthly.error || annual.error) throw new Error("Não foi possível carregar o resumo financeiro.");
  return { monthly: (monthly.data ?? []) as FinanceSummaryRow[], annual: (annual.data ?? []) as FinanceSummaryRow[] };
}

export async function loadFinanceHistory(organizationId: string, filters: {
  start: string; end: string; kind?: "receita" | "despesa"; categoryId?: string; page?: number;
}): Promise<FinanceHistoryRow[]> {
  await requireFinanceAccess(organizationId);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(filters.start) || !/^\d{4}-\d{2}-\d{2}$/.test(filters.end)
    || filters.start >= filters.end) throw new Error("Período inválido.");
  const page = Math.max(1, Math.min(4000, filters.page ?? 1));
  const db = await createClient();
  const { data, error } = await db.rpc("finance_list_entries", {
    p_organization_id: organizationId, p_period_start: filters.start, p_period_end: filters.end,
    p_kind: filters.kind ?? null, p_category_id: filters.categoryId ?? null, p_limit: 25, p_offset: (page - 1) * 25,
  });
  if (error) throw new Error("Não foi possível carregar o histórico financeiro.");
  return (data ?? []) as FinanceHistoryRow[];
}

export async function exportFinanceCsv(organizationId: string, options: {
  start: string; end: string; kind?: "receita" | "despesa"; categoryId?: string;
  nominal: boolean; purpose: string;
}): Promise<string> {
  const access = await requireFinanceAccess(organizationId, ["administrador_financeiro", "tesoureiro"]);
  if (options.nominal && access.role !== "administrador_financeiro") throw new Error("Exportação nominal não autorizada.");
  const db = await createClient();
  const { data, error } = await db.rpc("finance_export_rows", {
    p_organization_id: organizationId, p_nominal: options.nominal, p_purpose: options.purpose,
    p_period_start: options.start, p_period_end: options.end,
    p_kind: options.kind ?? null, p_category_id: options.categoryId ?? null,
  });
  if (error) throw new Error("Não foi possível exportar os lançamentos financeiros.");
  return buildFinanceCsv((data ?? []) as FinanceExportRow[], options.nominal);
}
