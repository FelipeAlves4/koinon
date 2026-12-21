import { z } from "zod";
import { exportFinanceCsv, requireFinanceAccess } from "@/lib/finance-server";

export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== new URL(request.url).origin) return new Response("Origem não autorizada.", { status: 403 });
  const form = await request.formData();
  const value = (name: string) => String(form.get(name) ?? "").trim();
  const org = value("org"), start = value("start"), end = value("end"), purpose = value("purpose");
  const kind = value("kind"), category = value("category"), nominal = value("nominal") === "on";
  if (!z.uuid().safeParse(org).success || !z.iso.date().safeParse(start).success || !z.iso.date().safeParse(end).success
    || start >= end || purpose.length < 5 || purpose.length > 300 || (kind && kind !== "receita" && kind !== "despesa")
    || (category && !z.uuid().safeParse(category).success)) return new Response("Filtros inválidos.", { status: 400 });
  try {
    await requireFinanceAccess(org, nominal ? ["administrador_financeiro"] : ["administrador_financeiro", "tesoureiro"]);
    const csv = await exportFinanceCsv(org, { start, end, purpose, nominal,
      kind: kind ? kind as "receita" | "despesa" : undefined, categoryId: category || undefined });
    return new Response(csv, { status: 200, headers: { "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="salmo23-financeiro-${start}-${end}.csv"`,
      "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
  } catch { return new Response("Exportação indisponível ou acesso não autorizado.", { status: 403, headers: { "Cache-Control": "no-store" } }); }
}
