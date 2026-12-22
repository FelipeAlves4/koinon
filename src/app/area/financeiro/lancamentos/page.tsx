import Link from "next/link";
import { redirect } from "next/navigation";
import { AreaShell } from "@/components/area-shell";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { currentFinanceMonth, financeMonthRange, getFinanceAccess, listFinanceCategories, loadFinanceHistory } from "@/lib/finance-server";
import { formatBrlCents } from "@/lib/finance";
import { correctEntry, saveEntry, voidEntry } from "../actions";
import { FinanceIntro, FinanceNav, FinanceNotice } from "../finance-ui";

export const dynamic = "force-dynamic";
const kinds = [{ value: "receita", label: "Receita" }, { value: "despesa", label: "Despesa" }];
function editAmount(cents: string) { const value = BigInt(cents); return `${value / BigInt(100)},${String(value % BigInt(100)).padStart(2,"0")}`; }
export default async function FinanceEntries({ searchParams }: { searchParams: Promise<{
  org?: string; month?: string; kind?: string; category?: string; page?: string; status?: string; person?: string
}> }) {
  const q = await searchParams, context = await getAreaContext(q.org);
  if (!context) redirect("/area?notice=access");
  const org = context.organization.id, access = await getFinanceAccess(org);
  if (!access?.role) redirect(`/area/financeiro?org=${org}`);
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(q.month ?? "") ? q.month! : currentFinanceMonth();
  const range = financeMonthRange(month), kind = q.kind === "receita" || q.kind === "despesa" ? q.kind : undefined;
  const categories = await listFinanceCategories(org);
  const categoryId = categories.some(item => item.id === q.category) ? q.category : undefined;
  const page = Math.max(1, Math.min(4000, Number(q.page) || 1));
  const rows = await loadFinanceHistory(org, { start: range.start, end: range.end, kind, categoryId, page });
  const canEdit = access.role !== "leitor_financeiro";
  const personQuery = typeof q.person === "string" && q.person.trim().length >= 2 && q.person.trim().length <= 80 ? q.person.trim() : "";
  const db = await createClient();
  const people = canEdit && personQuery
    ? await db.rpc("finance_contributor_options", { p_organization_id: org, p_query: personQuery })
    : { data: [] as { id: string; name: string }[], error: null };
  const href = (next: number) => `/area/financeiro/lancamentos?org=${org}&month=${month}&kind=${kind ?? ""}&category=${categoryId ?? ""}&page=${next}`;
  return <AreaShell context={context} module="financeiro"><div className="finance-page">
    <FinanceIntro title="Lançamentos" description="Registre movimentações e consulte o histórico. Correções e anulações mantêm uma trilha de auditoria."/>
    <FinanceNav org={org} current="/lancamentos" role={access.role}/><FinanceNotice status={q.status}/>
    {canEdit && <section className="finance-card"><h3>Novo lançamento</h3>
      <form className="finance-form" method="get"><input type="hidden" name="org" value={org}/><label>Buscar contribuinte opcional
        <input name="person" defaultValue={personQuery} minLength={2} maxLength={80} placeholder="Digite ao menos 2 letras do nome"/></label><button className="finance-button-secondary">Buscar pessoa</button></form>
      {people.error && <p className="finance-error" role="alert">Não foi possível buscar pessoas. Você pode registrar a receita sem identificação e tentar novamente depois.</p>}
      <form className="finance-form" action={saveEntry}>
      <input type="hidden" name="org" value={org}/><div className="finance-form-row"><label>Tipo<select name="kind" required>{kinds.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label>Valor em reais<input name="amount" inputMode="decimal" placeholder="125,00" required/></label></div>
      <div className="finance-form-row"><label>Categoria<select name="category" required><option value="">Selecione</option>{categories.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.kind === "receita" ? "Receita" : "Despesa"} · {item.name}</option>)}</select></label>
      <label>Data<input type="date" name="date" defaultValue={new Date().toISOString().slice(0,10)} required/></label></div>
      <label>Descrição opcional<input name="description" maxLength={500}/></label>
      {!people.error && <label>Contribuinte opcional (somente receitas)<select name="contributor"><option value="">Não identificar</option>{(people.data ?? []).map((person: { id: string; name: string }) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
      <button className="finance-button">Registrar lançamento</button></form></section>}
    <section className="finance-card"><h3>Histórico</h3><form className="finance-form" method="get"><input type="hidden" name="org" value={org}/>
      <div className="finance-form-row"><label>Mês<input type="month" name="month" defaultValue={month}/></label><label>Tipo<select name="kind" defaultValue={kind ?? ""}><option value="">Todos</option>{kinds.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label></div>
      <label>Categoria<select name="category" defaultValue={categoryId ?? ""}><option value="">Todas</option>{categories.map(item => <option key={item.id} value={item.id}>{item.name} ({item.kind})</option>)}</select></label>
      <button className="finance-button-secondary">Filtrar</button></form>
      <p className="finance-table-hint">Deslize horizontalmente para ver todas as colunas.</p><div className="finance-table-wrap" role="region" aria-label="Histórico de lançamentos" tabIndex={0}><table className="finance-table"><thead><tr><th>Data</th><th>Tipo e categoria</th><th>Descrição</th><th>Valor</th><th>Situação</th></tr></thead><tbody>
        {rows.length ? rows.map(row => <tr key={row.id}><td>{row.occurred_on}</td><td>{row.kind === "receita" ? "Receita" : "Despesa"}<br/><span className="finance-muted">{row.category_name}</span></td>
          <td>{row.description || "—"}{row.contributor_name && <><br/><span className="finance-muted">{row.contributor_name}</span></>}</td><td data-amount>{formatBrlCents(row.amount_cents)}</td><td>{row.status === "anulado" ? "Anulado" : "Registrado"}</td></tr>)
          : <tr><td colSpan={5}>Nenhum lançamento encontrado neste período.</td></tr>}
      </tbody></table></div><div className="finance-actions">{page > 1 && <Link href={href(page - 1)}>Página anterior</Link>}{rows.length === 25 && <Link href={href(page + 1)}>Próxima página</Link>}</div>
    </section>
    {canEdit && rows.some(row => row.status === "lancado") && <section className="finance-card"><h3>Corrigir ou anular</h3><p>Informe um motivo para preservar o histórico da alteração.</p>
      {rows.filter(row => row.status === "lancado").map(row => <details className="finance-detail" key={row.id}><summary>{row.occurred_on} · {row.category_name} · {formatBrlCents(row.amount_cents)}</summary>
        <form className="finance-form" action={correctEntry}><input type="hidden" name="org" value={org}/><input type="hidden" name="id" value={row.id}/>
          <div className="finance-form-row"><label>Tipo<select name="kind" defaultValue={row.kind}>{kinds.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label>Valor corrigido<input name="amount" inputMode="decimal" defaultValue={editAmount(row.amount_cents)} required/></label></div>
          <div className="finance-form-row"><label>Categoria<select name="category" defaultValue={row.category_id}>{categories.filter(item => item.active || item.id === row.category_id).map(item => <option key={item.id} value={item.id}>{item.name} ({item.kind})</option>)}</select></label><label>Data<input type="date" name="date" defaultValue={row.occurred_on} required/></label></div>
          <label>Descrição<input name="description" defaultValue={row.description} maxLength={500}/></label><label>Motivo da correção<input name="reason" minLength={5} maxLength={500} required/></label>
          {!people.error && <label>Alterar contribuinte (opcional, somente receitas)<select name="contributor"><option value="">Preservar identificação atual</option>{(people.data ?? []).map((person: { id: string; name: string }) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
          <button className="finance-button-secondary">Salvar correção</button></form>
        <form className="finance-form" action={voidEntry}><input type="hidden" name="org" value={org}/><input type="hidden" name="id" value={row.id}/><label>Motivo da anulação<input name="reason" minLength={5} maxLength={500} required/></label><button className="finance-button-secondary">Anular lançamento</button></form>
      </details>)}</section>}
    {canEdit && <section className="finance-card"><h3>Exportar CSV</h3><p>O arquivo contém os lançamentos registrados no período e filtros acima. A finalidade e a exportação ficam auditadas.</p>
      <form className="finance-form" method="post" action="/area/financeiro/exportar"><input type="hidden" name="org" value={org}/><input type="hidden" name="start" value={range.start}/><input type="hidden" name="end" value={range.end}/><input type="hidden" name="kind" value={kind ?? ""}/><input type="hidden" name="category" value={categoryId ?? ""}/>
      <label>Finalidade da exportação<input name="purpose" minLength={5} maxLength={300} required placeholder="Ex.: prestação de contas mensal"/></label>
      {access.role === "administrador_financeiro" && <label className="finance-checkbox"><input type="checkbox" name="nominal"/> Incluir identificação dos contribuintes</label>}
      <button className="finance-button-secondary">Baixar CSV</button></form></section>}
  </div></AreaShell>;
}
