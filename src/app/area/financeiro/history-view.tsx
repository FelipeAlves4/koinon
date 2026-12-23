import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { formatBrlCents } from "@/lib/finance";
import type { FinanceCategory, FinanceHistoryRow } from "@/lib/finance-server";
import { EditEntry } from "./entry-dialogs";
import { dayLabel } from "./finance-ui";

export function HistoryList({ org, rows, categories, canEdit }: {
  org: string; rows: FinanceHistoryRow[]; categories: FinanceCategory[]; canEdit: boolean;
}) {
  if (!rows.length) return <p className="finance-empty">Nenhum lançamento neste período.{canEdit && " Use Novo lançamento para registrar o primeiro."}</p>;
  const days = [...new Set(rows.map(row => row.occurred_on))];
  return <div className="finance-history">{days.map(day => <section key={day} aria-label={dayLabel(day)}>
    <h4>{dayLabel(day)}</h4>
    <ul>{rows.filter(row => row.occurred_on === day).map(row => {
      const Icon = row.kind === "receita" ? ArrowDownLeft : ArrowUpRight;
      const detail = [row.description, row.contributor_name].filter(Boolean).join(" · ");
      return <li key={row.id} data-kind={row.kind} data-void={row.status === "anulado" || undefined}>
        <span className="finance-kind"><Icon size={18} aria-hidden="true"/></span>
        <div><strong>{row.category_name}</strong>{detail && <small>{detail}</small>}</div>
        <p><b>{row.kind === "receita" ? "+" : "−"} {formatBrlCents(row.amount_cents)}</b>
          <small>{row.status === "anulado" ? "Anulado" : row.kind === "receita" ? "Entrada" : "Despesa"}</small></p>
        {canEdit && row.status === "lancado" ? <EditEntry org={org} categories={categories} entry={row}/> : <span/>}
      </li>;
    })}</ul>
  </section>)}</div>;
}
