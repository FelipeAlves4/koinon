import { notFound } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import type { FinanceCategory, FinanceHistoryRow, FinanceSummaryRow } from "@/lib/finance-server";
import { CategoriesView } from "../../area/financeiro/categories-view";
import { NewEntry } from "../../area/financeiro/entry-dialogs";
import { FinanceIntro } from "../../area/financeiro/finance-ui";
import { HistoryList } from "../../area/financeiro/history-view";
import { SummaryView } from "../../area/financeiro/summary-view";
import "../../area/financeiro/finance.css";

const org = "00000000-0000-4000-8000-000000000001";
const categories: FinanceCategory[] = [
  { id: "c1", kind: "receita", name: "Dízimos", active: true }, { id: "c2", kind: "receita", name: "Ofertas", active: true },
  { id: "c3", kind: "despesa", name: "Administrativa", active: true }, { id: "c4", kind: "despesa", name: "Missões", active: false },
];
const summary = (month: number, kind: "receita" | "despesa", cents: string): FinanceSummaryRow =>
  ({ month_start: `2026-${String(month).padStart(2, "0")}-01`, kind, total_cents: cents, entry_count: 4 });
const annual = [[820000, 610000], [760000, 690000], [905000, 540000], [870000, 720000], [940000, 660000], [1010000, 980000], [890000, 620000], [930000, 700000], [970000, 640000], [1040000, 710000], [990000, 760000], [1284050, 812300]]
  .flatMap(([income, expense], index) => [summary(index + 1, "receita", String(income)), summary(index + 1, "despesa", String(expense))]);
const entry = (id: string, day: string, kind: "receita" | "despesa", name: string, cents: string, description: string, status: "lancado" | "anulado" = "lancado"): FinanceHistoryRow =>
  ({ id, occurred_on: day, kind, category_id: kind === "receita" ? "c1" : "c3", category_name: name, amount_cents: cents, description, contributor_name: null, status, correction_of_id: null });
const rows = [
  entry("e1", "2026-12-21", "receita", "Ofertas", "45000", "Pix do culto de domingo"),
  entry("e2", "2026-12-21", "despesa", "Administrativa", "31890", "Conta de luz"),
  entry("e3", "2026-12-18", "receita", "Dízimos", "1239050", "Lançamento sintético"),
  entry("e4", "2026-12-18", "despesa", "Administrativa", "12000", "Lançado em dobro", "anulado"),
];

/** Development-only: finance screens with synthetic data and no database read. */
export default async function FinanceFixture({ searchParams }: { searchParams: Promise<{ tela?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { tela = "resumo" } = await searchParams;
  const organization = { id: org, name: "Comunidade Exemplo" };
  const action = <NewEntry org={org} categories={categories} today="2026-12-23"/>;
  return <AreaShellClient module="financeiro" organization={organization} organizations={[organization]} userEmail="pessoa@exemplo.invalid" canAdminister={false}>
    <div className="finance-page">
      {tela === "lancamentos" ? <><FinanceIntro title="Lançamentos" description="Correções e anulações ficam registradas na auditoria.">{action}</FinanceIntro>
        <section className="finance-card"><HistoryList org={org} rows={rows} categories={categories} canEdit/></section></>
        : tela === "categorias" ? <CategoriesView org={org} categories={categories} canEdit/>
          : <><FinanceIntro title="Visão financeira" description="O que entrou e o que saiu, pelos lançamentos da equipe."/>
            <SummaryView org={org} month="2026-12" monthly={annual.filter(row => row.month_start === "2026-12-01")} annual={annual} action={action}/></>}
    </div>
  </AreaShellClient>;
}
