import { PlatformShell } from "@/components/platform-console";
import { requirePlatformAdministrator } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
import { approveFinanceRecoveryAsSupport } from "@/app/area/financeiro/actions";

export const dynamic = "force-dynamic";

export default async function FinanceRecoveryPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const administrator = await requirePlatformAdministrator();
  const query = await searchParams;
  const db = await createClient();
  const { data, error } = await db.from("finance_recovery_requests")
    .select("id,organization_id,requested_by,reason,created_at,expires_at,support_approval_1")
    .eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at");
  if (error) throw new Error("Não foi possível carregar pedidos de recuperação.");
  const orgIds = [...new Set((data ?? []).map(item => item.organization_id))];
  const { data: orgs } = orgIds.length
    ? await db.from("organizations").select("id,name").in("id", orgIds)
    : { data: [] as { id: string; name: string }[] };
  const names = new Map((orgs ?? []).map(item => [item.id, item.name]));
  return <PlatformShell userEmail={administrator.email} active="finance-recovery">
    <header className="platform-header"><div><span>ACESSO CONTROLADO</span><h1>Recuperação financeira</h1>
      <p>Solicitações sem administrador financeiro ativo. A aprovação exige dois administradores distintos; ela não concede ao suporte acesso aos lançamentos.</p></div></header>
    {query.status && <p role="status" className={query.status === "saved" ? "platform-status active" : "platform-status suspended"}>
      {query.status === "saved" ? "A aprovação foi registrada." : "A operação não foi concluída. Confirme a elegibilidade e tente novamente."}</p>}
    <section className="platform-card"><h2>Pedidos pendentes</h2>
      {!data?.length ? <p className="muted">Nenhum pedido pendente.</p> : data.map(request => <article className="platform-row" key={request.id}>
        <div><b>{names.get(request.organization_id) ?? "Organização"}</b><small>{request.reason}</small>
          <small>{request.support_approval_1 ? "Uma aprovação registrada; falta um segundo administrador distinto." : "Nenhuma aprovação de suporte registrada."}</small>
          <small>Expira em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(request.expires_at))}</small></div>
        <form action={approveFinanceRecoveryAsSupport}><input type="hidden" name="request_id" value={request.id}/>
          <button className="button-secondary">{request.support_approval_1 ? "Registrar segunda aprovação" : "Registrar primeira aprovação"}</button></form>
      </article>)}</section>
    <p className="muted">A RPC recusa autoaprovação, duplicidade e aprovação pela mesma identidade. Cada aprovação fica registrada no pedido.</p>
  </PlatformShell>;
}
