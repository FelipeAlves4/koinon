import { redirect } from "next/navigation";
import { AreaShell } from "@/components/area-shell";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { requireFinanceAccess } from "@/lib/finance-server";
import { setFinanceAccess } from "../actions";
import { FinanceIntro, FinanceNav, FinanceNotice } from "../finance-ui";

export const dynamic = "force-dynamic";
const roleNames: Record<string,string> = { administrador_financeiro: "Administrador financeiro", tesoureiro: "Tesoureiro", leitor_financeiro: "Leitor financeiro" };
type Candidate = { identity_id: string; email: string | null; membership_role: string; finance_role: string | null; finance_active: boolean };
export default async function FinanceAccessPage({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const q = await searchParams, context = await getAreaContext(q.org);
  if (!context) redirect("/area?notice=access");
  const org = context.organization.id;
  await requireFinanceAccess(org, ["administrador_financeiro"]);
  const db = await createClient();
  const { data, error } = await db.rpc("finance_access_candidates", { p_organization_id: org });
  if (error) throw new Error("Não foi possível consultar os acessos financeiros.");
  const candidates = (data ?? []) as Candidate[];
  return <AreaShell context={context} module="financeiro"><div className="finance-page">
    <FinanceIntro title="Acessos financeiros" description="Somente pessoas autorizadas da igreja entram no financeiro. Ser gestor não concede acesso automaticamente."/>
    <FinanceNav org={org} current="/acessos" role="administrador_financeiro"/><FinanceNotice status={q.status}/>
    <section className="finance-card"><h3>Pessoas com vínculo ativo</h3><p>Confira a identidade antes de conceder acesso. A última administração financeira não pode ser removida.</p>
      <div className="finance-stack">{(candidates ?? []).map(member => <details className="finance-detail" key={member.identity_id}>
        <summary>{member.email || member.identity_id} · {member.membership_role} · {member.finance_active && member.finance_role ? roleNames[member.finance_role] : "Sem acesso financeiro"}</summary>
        <form className="finance-form" action={setFinanceAccess}><input type="hidden" name="org" value={org}/><input type="hidden" name="target" value={member.identity_id}/>
          <label>Permissão<select name="role" defaultValue={member.finance_role ?? "leitor_financeiro"}>{Object.entries(roleNames).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Situação<select name="active" defaultValue={member.finance_active ? "true" : "false"}><option value="true">Ativo</option><option value="false">Sem acesso</option></select></label>
          <button className="finance-button-secondary">Salvar permissão</button></form></details>)}</div>
    </section>
  </div></AreaShell>;
}
