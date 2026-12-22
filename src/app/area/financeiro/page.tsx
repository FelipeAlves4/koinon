import { redirect } from "next/navigation";
import { AreaShell, EmptyState } from "@/components/area-shell";
import { getAreaContext } from "@/lib/area-data";
import { currentFinanceMonth, financeMonthRange, getFinanceAccess, loadFinanceSummary } from "@/lib/finance-server";
import { formatBrlCents } from "@/lib/finance";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { activateFinance, approveFinanceRecoveryAsManager, requestFinanceRecovery } from "./actions";
import { FinanceIntro, FinanceNav, FinanceNotice } from "./finance-ui";

export const dynamic = "force-dynamic";
function total(rows: { kind: string; total_cents: string }[], kind: string) {
  return rows.filter(row => row.kind === kind).reduce((sum, row) => sum + BigInt(row.total_cents), BigInt(0));
}
export default async function FinanceDashboard({ searchParams }: {
  searchParams: Promise<{ org?: string; month?: string; status?: string }>;
}) {
  const query = await searchParams, context = await getAreaContext(query.org);
  if (!context) redirect("/area?notice=access");
  const org = context.organization.id, access = await getFinanceAccess(org);
  if (!access) redirect("/area?notice=access");
  const activated = !access.role && access.membershipRole === "gestor"
    ? (await (await createClient()).from("finance_activation").select("organization_id")
      .eq("organization_id",org).maybeSingle()).data !== null : false;
  if (!access.role) return <AreaShell context={context} module="financeiro"><div className="finance-page">
    <FinanceIntro title="Financeiro da igreja" description="Organize receitas e despesas da sua comunidade em um espaço reservado à equipe autorizada." />
    {access.membershipRole === "gestor" && !activated ? <section className="finance-card"><h3>Começar a gestão financeira</h3>
      <p>A primeira ativação concede somente a você a administração financeira. Você poderá autorizar outras pessoas depois.</p>
      <form action={activateFinance}><input type="hidden" name="org" value={org}/><button className="finance-button">Ativar financeiro</button></form>
    </section> : access.membershipRole === "gestor" && activated ? <><section className="finance-card"><h3>Recuperar acesso financeiro</h3>
      <p>Use este pedido apenas se a igreja perdeu o último administrador financeiro. Outro gestor ativo precisa aprovar; se não houver, dois administradores de suporte distintos farão a análise. O suporte não recebe acesso aos lançamentos.</p>
      <form action={requestFinanceRecovery} className="finance-form"><input type="hidden" name="org" value={org}/>
        <label>Motivo do pedido<textarea name="reason" minLength={20} maxLength={500} required/></label>
        <label>Referência de evidência (opcional; não inclua dados pessoais)<input name="evidence" maxLength={120}/></label>
        <button className="finance-button-secondary">Solicitar recuperação</button>
      </form></section><RecoveryApprovals org={org} identityId={(await getSessionUser())?.id ?? ""}/></> : <EmptyState title="Acesso financeiro restrito" body="Peça ao administrador financeiro da sua igreja para conceder acesso."/>}
    <FinanceNotice status={query.status}/>
  </div></AreaShell>;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month ?? "") ? query.month! : currentFinanceMonth();
  const { monthly, annual } = await loadFinanceSummary(org, month);
  const income = total(monthly, "receita"), expense = total(monthly, "despesa");
  const annualIncome = total(annual, "receita"), annualExpense = total(annual, "despesa");
  const range = financeMonthRange(month);
  return <AreaShell context={context} module="financeiro"><div className="finance-page">
    <FinanceIntro title="Visão financeira" description="Acompanhe os lançamentos registrados pela equipe. O resultado não representa o saldo bancário da igreja."/>
    <FinanceNav org={org} current="" role={access.role}/><FinanceNotice status={query.status}/>
    <form className="finance-form-row" method="get"><input type="hidden" name="org" value={org}/><label>Mês de referência
      <input type="month" name="month" defaultValue={month}/></label><div className="finance-actions"><button className="finance-button-secondary">Atualizar período</button></div></form>
    <div className="finance-grid" aria-label={`Resumo de ${month}`}>
      <section className="finance-card"><span className="finance-metric-label">Receitas do mês</span><strong className="finance-metric-value">{formatBrlCents(income)}</strong></section>
      <section className="finance-card"><span className="finance-metric-label">Despesas do mês</span><strong className="finance-metric-value">{formatBrlCents(expense)}</strong></section>
      <section className="finance-card"><span className="finance-metric-label">Resultado do mês</span><strong className="finance-metric-value">{formatBrlCents(income - expense)}</strong></section>
    </div>
    <section className="finance-card"><h3>Acumulado de {month.slice(0,4)}</h3><p>Receitas {formatBrlCents(annualIncome)} · Despesas {formatBrlCents(annualExpense)} · Resultado {formatBrlCents(annualIncome - annualExpense)}</p>
      <p className="finance-table-hint">Deslize horizontalmente para ver todas as colunas.</p><div className="finance-table-wrap" role="region" aria-label={`Resumo anual de ${month.slice(0,4)}`} tabIndex={0}><table className="finance-table"><caption className="sr-only">Lançamentos por mês e tipo no ano selecionado</caption><thead><tr><th>Mês</th><th>Tipo</th><th>Valor</th><th>Lançamentos</th></tr></thead><tbody>
      {annual.length ? annual.map(row => <tr key={`${row.month_start}-${row.kind}`}><td>{row.month_start.slice(0,7)}</td><td>{row.kind === "receita" ? "Receitas" : "Despesas"}</td><td data-amount>{formatBrlCents(row.total_cents)}</td><td>{row.entry_count}</td></tr>)
        : <tr><td colSpan={4}>Ainda não há lançamentos em {range.yearStart.slice(0,4)}.</td></tr>}
      </tbody></table></div></section>
    {access.membershipRole === "gestor" && <RecoveryApprovals org={org} identityId={(await getSessionUser())?.id ?? ""}/>}
  </div></AreaShell>;
}

async function RecoveryApprovals({ org, identityId }: { org: string; identityId: string }) {
  const db = await createClient();
  const { data } = await db.from("finance_recovery_requests")
    .select("id,requested_by,reason,created_at,expires_at").eq("organization_id", org)
    .eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at");
  const requests = data ?? [];
  return <section className="finance-card"><h3>Pedidos aguardando outro gestor</h3>
    {!requests.length ? <p>Nenhum pedido pendente.</p> : <div className="finance-stack">{requests.map(request => <article className="finance-detail" key={request.id}>
      <p>{request.reason}</p><small>Solicitado em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(request.created_at))}</small>
      {request.requested_by === identityId ? <p>Você solicitou este acesso. Outro gestor ativo deve aprovar.</p> : <form action={approveFinanceRecoveryAsManager}>
        <input type="hidden" name="org" value={org}/><input type="hidden" name="request_id" value={request.id}/>
        <button className="finance-button-secondary">Aprovar recuperação</button></form>}
    </article>)}</div>}
  </section>;
}
