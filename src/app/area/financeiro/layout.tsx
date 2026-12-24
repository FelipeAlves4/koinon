import { getSessionUser } from "@/lib/auth/session";
import { requirePilotSession } from "@/lib/pilot-auth";
import { createClient } from "@/lib/supabase/server";
import { FinanceTabs } from "./finance-tabs";
import "./finance.css";

/**
 * As abas ficam no layout: continuam na tela e respondem ao clique enquanto o conteúdo carrega.
 * Só decidem o que mostrar; cada página repete a própria verificação de acesso.
 */
export default async function FinanceLayout({ children }: { children: React.ReactNode }) {
  const session = await requirePilotSession();
  const user = await getSessionUser();
  const roles: Record<string, string> = {};
  if (session.state === "active" && user) {
    const db = await createClient();
    const { data } = await db.from("finance_access").select("organization_id,role")
      .eq("identity_id", user.id).eq("active", true);
    for (const row of data ?? []) roles[row.organization_id] = row.role;
  }
  return <div className="finance-page">
    <FinanceTabs roles={roles} organizations={session.memberships.map(item => item.organization_id)}/>
    {children}
  </div>;
}
