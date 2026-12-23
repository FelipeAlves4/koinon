import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { formatBrlCents } from "@/lib/finance";
import type { FinanceSummaryRow } from "@/lib/finance-server";
import { monthLabel, shiftMonth } from "./finance-ui";

const zero = BigInt(0);
const short = new Intl.DateTimeFormat("pt-BR", { month: "short", timeZone: "UTC" });
function total(rows: FinanceSummaryRow[], kind: string) {
  return rows.filter(row => row.kind === kind).reduce((sum, row) => sum + BigInt(row.total_cents), zero);
}
/** Largura ou altura relativa em porcentagem; um valor pequeno continua visível. */
function share(value: bigint, max: bigint) {
  return value === zero ? 0 : Math.max(2, Number(value * BigInt(1000) / max) / 10);
}
const larger = (a: bigint, b: bigint) => a > b ? a : b;

export function SummaryView({ org, month, monthly, annual, action }: {
  org: string; month: string; monthly: FinanceSummaryRow[]; annual: FinanceSummaryRow[]; action?: React.ReactNode;
}) {
  const income = total(monthly, "receita"), expense = total(monthly, "despesa"), result = income - expense;
  const year = month.slice(0, 4);
  const months = Array.from({ length: 12 }, (_, index) => {
    const key = `${year}-${String(index + 1).padStart(2, "0")}`;
    const rows = annual.filter(row => row.month_start.startsWith(key));
    return { key, income: total(rows, "receita"), expense: total(rows, "despesa") };
  });
  const peak = months.reduce((max, item) => larger(max, larger(item.income, item.expense)), BigInt(1));
  const filled = months.filter(item => item.income > zero || item.expense > zero);
  const annualIncome = total(annual, "receita"), annualExpense = total(annual, "despesa");
  const href = (next: string) => `/area/financeiro?org=${encodeURIComponent(org)}&month=${next}`;

  return <>
    <div className="finance-toolbar">
      <nav className="finance-month" aria-label="Mês de referência">
        <Link href={href(shiftMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={18} aria-hidden="true"/></Link>
        <strong>{monthLabel(month)}</strong>
        <Link href={href(shiftMonth(month, 1))} aria-label="Próximo mês"><ChevronRight size={18} aria-hidden="true"/></Link>
      </nav>
      {action}
    </div>
    <section className="finance-balance" aria-label={`Resumo de ${monthLabel(month)}`}>
      <div><span>Resultado do mês</span><strong>{formatBrlCents(result)}</strong>
        <small>{result > zero ? "Entrou mais do que saiu" : result < zero ? "Saiu mais do que entrou" : income === zero ? "Nenhum lançamento neste mês" : "Entradas e despesas empatadas"}</small></div>
      <dl>
        {([["receita", "Entradas do mês", income], ["despesa", "Despesas do mês", expense]] as const).map(([kind, label, value]) =>
          <div key={kind} data-kind={kind}><dt>{label}</dt><dd>{formatBrlCents(value)}</dd>
            <span aria-hidden="true"><i style={{ width: `${share(value, larger(larger(income, expense), BigInt(1)))}%` }}/></span></div>)}
      </dl>
    </section>
    <section className="finance-card">
      <div className="finance-card-head"><h3>{year} mês a mês</h3>
        <p className="finance-legend"><span data-kind="receita">Entradas</span><span data-kind="despesa">Despesas</span></p></div>
      <div className="finance-chart" aria-hidden="true">{months.map(item =>
        <Link key={item.key} href={href(item.key)} tabIndex={-1} data-current={item.key === month || undefined}
          title={`${monthLabel(item.key)}: entradas ${formatBrlCents(item.income)}, despesas ${formatBrlCents(item.expense)}`}>
          <span><i data-kind="receita" style={{ height: `${share(item.income, peak)}%` }}/><i data-kind="despesa" style={{ height: `${share(item.expense, peak)}%` }}/></span>
          <small>{short.format(new Date(`${item.key}-01T00:00:00Z`)).replace(".", "")}</small></Link>)}</div>
      <table className="finance-table"><caption className="sr-only">Resumo anual de {year}</caption>
        <thead><tr><th>Mês</th><th>Entradas</th><th>Despesas</th></tr></thead>
        <tbody>{filled.length ? filled.map(item => <tr key={item.key}><td><Link href={href(item.key)}>{monthLabel(item.key).split(" ")[0]}</Link></td><td>{formatBrlCents(item.income)}</td><td>{formatBrlCents(item.expense)}</td></tr>)
          : <tr><td colSpan={3}>Ainda não há lançamentos em {year}.</td></tr>}</tbody>
        {filled.length > 0 && <tfoot><tr><th scope="row">Total</th><td>{formatBrlCents(annualIncome)}</td><td>{formatBrlCents(annualExpense)}</td></tr></tfoot>}
      </table>
      <p className="finance-muted">Resultado acumulado: {formatBrlCents(annualIncome - annualExpense)}. Os valores vêm dos lançamentos registrados, não do saldo bancário.</p>
    </section>
  </>;
}
