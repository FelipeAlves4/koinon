import { redirect } from "next/navigation";
import { AreaShell } from "@/components/area-shell";
import { getAreaContext } from "@/lib/area-data";
import { getFinanceAccess, listFinanceCategories } from "@/lib/finance-server";
import { saveCategory } from "../actions";
import { FinanceIntro, FinanceNav, FinanceNotice } from "../finance-ui";

export const dynamic = "force-dynamic";
export default async function FinanceCategories({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const q = await searchParams, context = await getAreaContext(q.org);
  if (!context) redirect("/area?notice=access");
  const org = context.organization.id, access = await getFinanceAccess(org);
  if (!access?.role) redirect(`/area/financeiro?org=${org}`);
  const categories = await listFinanceCategories(org), canEdit = access.role !== "leitor_financeiro";
  return <AreaShell context={context} module="financeiro"><div className="finance-page">
    <FinanceIntro title="Categorias financeiras" description="Organize os lançamentos com nomes que façam sentido para sua igreja. Categorias arquivadas continuam no histórico."/>
    <FinanceNav org={org} current="/categorias" role={access.role}/><FinanceNotice status={q.status}/>
    {canEdit && <section className="finance-card"><h3>Nova categoria</h3><form className="finance-form" action={saveCategory}><input type="hidden" name="org" value={org}/>
      <div className="finance-form-row"><label>Tipo<select name="kind"><option value="receita">Receita</option><option value="despesa">Despesa</option></select></label><label>Nome<input name="name" minLength={2} maxLength={80} required/></label></div>
      <button className="finance-button">Criar categoria</button></form></section>}
    <section className="finance-card"><h3>Categorias da igreja</h3><p className="finance-table-hint">Deslize horizontalmente para ver todas as colunas.</p><div className="finance-table-wrap" role="region" aria-label="Categorias da igreja" tabIndex={0}><table className="finance-table"><thead><tr><th>Nome</th><th>Tipo</th><th>Situação</th>{canEdit && <th>Ação</th>}</tr></thead><tbody>
      {categories.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.kind === "receita" ? "Receita" : "Despesa"}</td><td>{item.active ? "Ativa" : "Arquivada"}</td>{canEdit && <td>
        <details className="finance-detail"><summary>Gerenciar</summary><form className="finance-form" action={saveCategory}><input type="hidden" name="org" value={org}/><input type="hidden" name="id" value={item.id}/><input type="hidden" name="kind" value={item.kind}/>
          <label>Nome<input name="name" defaultValue={item.name} minLength={2} maxLength={80} required/></label><label>Situação<select name="active" defaultValue={item.active ? "true" : "false"}><option value="true">Ativa</option><option value="false">Arquivada</option></select></label><button className="finance-button-secondary">Salvar</button></form></details>
      </td>}</tr>)}
    </tbody></table></div></section>
  </div></AreaShell>;
}
