import type { FinanceCategory } from "@/lib/finance-server";
import { CategoryDialog } from "./category-dialog";

export function CategoriesView({ org, categories, canEdit }: { org: string; categories: FinanceCategory[]; canEdit: boolean }) {
  return <div className="finance-columns">{([["receita", "Entradas"], ["despesa", "Despesas"]] as const).map(([kind, title]) => {
    const items = categories.filter(item => item.kind === kind).sort((a, b) => Number(b.active) - Number(a.active));
    return <section className="finance-card" key={kind} data-kind={kind} aria-label={`Categorias de ${title.toLowerCase()}`}>
      <div className="finance-card-head"><h3>{title}</h3><span className="finance-muted">{items.filter(item => item.active).length === 1 ? "1 ativa" : `${items.filter(item => item.active).length} ativas`}</span></div>
      {items.length ? <ul className="finance-list">{items.map(item => <li key={item.id} data-void={!item.active || undefined}>
        <span className="finance-dot" aria-hidden="true"/><strong>{item.name}</strong>{!item.active && <small>Arquivada</small>}
        {canEdit && <CategoryDialog org={org} category={item}/>}
      </li>)}</ul> : <p className="finance-empty">Nenhuma categoria de {title.toLowerCase()}.</p>}
    </section>;
  })}</div>;
}
