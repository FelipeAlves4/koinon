import { redirect } from "next/navigation";
import { AreaShell } from "@/components/area-shell";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { requireFinanceAccess } from "@/lib/finance-server";
import { setFinanceAccess } from "../actions";
import { FinanceIntro, FinanceNav, FinanceNotice } from "../finance-ui";

export const dynamic = "force-dynamic";
const roleNames: Record<string,string> = { administrador_financeiro: "Administrador financeiro", tesoureiro: "Tesoureiro", leitor_financeiro: "Leitor financeiro" };
export default async function FinanceAccessPage({ searchParams }: { searchParams: Promise<{ org?: string; status?: string }> }) {
  const q = await searchParams, context = await getAreaContext(q.org);
  if (!context) redirect("/area?notice=access");
  const org = context.organization.id;
  await requireFinanceAccess(org, ["administrador_financeiro"]);
  const db = await createClient();
  const [memberships, grants] = await Promise.all([
    db.from("organization_memberships").select("user_id,role").eq("organization_id",org).eq("active",true),
    db.from("finance_access").select("identity_id,role,active").eq("organization_id",org),
  ]);
  if (memberships.error || grants.error) throw new Error("Não foi possível consultar os acessos financeiros.");
  const active = new Map((grants.data ?? []).map(item => [item.identity_id, item]));
  return <AreaShell context={context} module="financeiro"><div className="finance-page">
    <FinanceIntro title="Acessos financeiros" description="Somente pessoas autorizadas da igreja entram no financeiro. Ser gestor não concede acesso automaticamente."/>
    <FinanceNav org={org} current="/acessos" role="administrador_financeiro"/><FinanceNotice status={q.status}/>
    <section className="finance-card"><h3>Pessoas com vínculo ativo</h3><p>Confira a identidade antes de conceder acesso. A última administração financeira não pode ser removida.</p>
      <div className="finance-stack">{(memberships.data ?? []).map(member => { const grant = active.get(member.user_id); return <details className="finance-detail" key={member.user_id}>
        <summary>{member.user_id} · {member.role} · {grant?.active ? roleNames[grant.role] : "Sem acesso financeiro"}</summary>
        <form className="finance-form" action={setFinanceAccess}><input type="hidden" name="org" value={org}/><input type="hidden" name="target" value={member.user_id}/>
          <label>Permissão<select name="role" defaultValue={grant?.role ?? "leitor_financeiro"}>{Object.entries(roleNames).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
          <label>Situação<select name="active" defaultValue={grant?.active ? "true" : "false"}><option value="true">Ativo</option><option value="false">Sem acesso</option></select></label>
          <button className="finance-button-secondary">Salvar permissão</button></form></details>; })}</div>
    </section>
  </div></AreaShell>;
}
