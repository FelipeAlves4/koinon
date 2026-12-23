import Form from "next/form";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentFinanceMonth, financeMonthRange, getFinancePage, listFinanceCategories, loadFinanceHistory } from "@/lib/finance-server";
import { ExportEntries, NewEntry } from "../entry-dialogs";
import { FinanceIntro, FinanceNotice } from "../finance-ui";
import { HistoryList } from "../history-view";
import { todayInBrazil } from "../today";

export const dynamic = "force-dynamic";
const uuidShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export default async function FinanceEntries({ searchParams }: { searchParams: Promise<{
  org?: string; month?: string; kind?: string; category?: string; page?: string; status?: string
}> }) {
  const q = await searchParams, access = await getFinancePage(q.org);
  const org = access.organizationId;
  if (!access.role) redirect(`/area/financeiro?org=${org}`);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? "") ? q.month! : currentFinanceMonth();
  const range = financeMonthRange(month), kind = q.kind === "receita" || q.kind === "despesa" ? q.kind : undefined;
  const categoryId = q.category && uuidShape.test(q.category) ? q.category : undefined;
  const page = Math.max(1, Math.min(4000, Number(q.page) || 1));
  const [categories, rows] = await Promise.all([
    listFinanceCategories(org), loadFinanceHistory(org, { start: range.start, end: range.end, kind, categoryId, page }),
  ]);
  const canEdit = access.role !== "leitor_financeiro";
  const href = (next: number) => `/area/financeiro/lancamentos?org=${org}&month=${month}&kind=${kind ?? ""}&category=${categoryId ?? ""}&page=${next}`;
  return <>
    <FinanceIntro title="Lançamentos" description="Correções e anulações ficam registradas na auditoria.">
      {canEdit && <NewEntry org={org} categories={categories} today={todayInBrazil()}/>}
    </FinanceIntro>
    <FinanceNotice status={q.status}/>
    <section className="finance-card">
      {/* A chave devolve os campos ao endereço atual quando ele muda por fora do formulário. */}
      <Form key={`${month}-${kind}-${categoryId}`} className="finance-filters" action="/area/financeiro/lancamentos">
        <input type="hidden" name="org" value={org}/>
        <label>Mês<input type="month" name="month" defaultValue={month}/></label>
        <label>Tipo<select name="kind" defaultValue={kind ?? ""}><option value="">Todos</option><option value="receita">Entradas</option><option value="despesa">Despesas</option></select></label>
        <label>Categoria<select name="category" defaultValue={categoryId ?? ""}><option value="">Todas</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <button className="finance-button-secondary">Filtrar</button>
      </Form>
      <HistoryList org={org} rows={rows} categories={categories} canEdit={canEdit}/>
      {(page > 1 || rows.length === 25) && <div className="finance-actions">{page > 1 && <Link href={href(page - 1)}>Página anterior</Link>}{rows.length === 25 && <Link href={href(page + 1)}>Próxima página</Link>}</div>}
    </section>
    {canEdit && <div className="finance-actions"><ExportEntries org={org} start={range.start} end={range.end} kind={kind ?? ""} category={categoryId ?? ""} nominal={access.role === "administrador_financeiro"}/></div>}
  </>;
}
