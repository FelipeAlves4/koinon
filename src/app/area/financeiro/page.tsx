import { EmptyState } from "@/components/area-shell";
import { currentFinanceMonth, getFinancePage, listFinanceCategories, loadFinanceSummary } from "@/lib/finance-server";
import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { activateFinance, approveFinanceRecoveryAsManager, requestFinanceRecovery } from "./actions";
import { NewEntry } from "./entry-dialogs";
import { FinanceIntro, FinanceNotice } from "./finance-ui";
import { SummaryView } from "./summary-view";
import { todayInBrazil } from "./today";

export const dynamic = "force-dynamic";
export default async function FinanceDashboard({ searchParams }: {
  searchParams: Promise<{ org?: string; month?: string; status?: string }>;
}) {
  const query = await searchParams, access = await getFinancePage(query.org);
  const org = access.organizationId;
  const activated = !access.role && access.membershipRole === "gestor"
    ? (await (await createClient()).from("finance_activation").select("organization_id")
      .eq("organization_id",org).maybeSingle()).data !== null : false;
  if (!access.role) return <>
    <FinanceIntro title="Financeiro da igreja" description="Organize entradas e despesas da sua comunidade em um espaço reservado à equipe autorizada." />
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
  </>;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(query.month ?? "") ? query.month! : currentFinanceMonth();
  const canEdit = access.role !== "leitor_financeiro";
  const [{ monthly, annual }, categories] = await Promise.all([
    loadFinanceSummary(org, month), canEdit ? listFinanceCategories(org) : [],
  ]);
  return <>
    <FinanceIntro title="Visão financeira" description="O que entrou e o que saiu, pelos lançamentos da equipe."/>
    <FinanceNotice status={query.status}/>
    <SummaryView org={org} month={month} monthly={monthly} annual={annual}
      action={canEdit && <NewEntry org={org} categories={categories} today={todayInBrazil()}/>}/>
    {access.membershipRole === "gestor" && <RecoveryApprovals org={org} identityId={(await getSessionUser())?.id ?? ""}/>}
  </>;
}

async function RecoveryApprovals({ org, identityId }: { org: string; identityId: string }) {
  const db = await createClient();
  const { data } = await db.from("finance_recovery_requests")
    .select("id,requested_by,reason,created_at,expires_at").eq("organization_id", org)
    .eq("status", "pending").gt("expires_at", new Date().toISOString()).order("created_at");
  const requests = data ?? [];
  if (!requests.length) return null;
  return <section className="finance-card"><h3>Pedidos aguardando outro gestor</h3>
    <div className="finance-stack">{requests.map(request => <article className="finance-detail" key={request.id}>
      <p>{request.reason}</p><small>Solicitado em {new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium" }).format(new Date(request.created_at))}</small>
      {request.requested_by === identityId ? <p>Você solicitou este acesso. Outro gestor ativo deve aprovar.</p> : <form action={approveFinanceRecoveryAsManager}>
        <input type="hidden" name="org" value={org}/><input type="hidden" name="request_id" value={request.id}/>
        <button className="finance-button-secondary">Aprovar recuperação</button></form>}
    </article>)}</div>
  </section>;
}
