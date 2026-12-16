import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { supabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { getFirebaseSession } from "@/lib/auth/principal";
import { getSessionUser } from "@/lib/auth/session";
import { enforceLegalAcceptance, loadPendingLegal } from "@/lib/legal/acceptance";
import { validMemberships, type Membership } from "@/lib/auth-policy";
export { canAccessOrganization, validMemberships, type Membership, type Role } from "@/lib/auth-policy";
type PilotSession = { state: "active"; memberships: Membership[] } | { state: "unauthenticated" | "pending" | "unavailable"; memberships: [] };

export function authConfigured() { return Boolean(supabaseConfig()); }
export const getPilotSession = cache(async function getPilotSession(): Promise<PilotSession> {
  if (!authConfigured()) return { state: "unavailable", memberships: [] };
  if ((await getFirebaseSession()).state === "unavailable") return { state: "unavailable", memberships: [] };
  const user = await getSessionUser();
  if (!user) return { state: "unauthenticated", memberships: [] };
  const supabase = await createClient();
  const { data, error } = await supabase.from("organization_memberships")
    .select("organization_id, role, active").eq("user_id", user.id).eq("active", true);
  if (error) return { state: "unavailable", memberships: [] };
  // Ordem estável: a moldura (layout) e as páginas precisam cair na mesma igreja quando o endereço não diz qual.
  const memberships = validMemberships(data).sort((a, b) => a.organization_id.localeCompare(b.organization_id));
  return memberships.length ? { state: "active", memberships } : { state: "pending", memberships: [] };
});
export async function requirePilotSession() {
  // A consulta de aceite legal não depende da sessão já resolvida (ela usa o token da requisição),
  // então corre em paralelo e poupa uma ida ao banco. A decisão continua na ordem original.
  const legal = authConfigured() ? loadPendingLegal() : null;
  legal?.catch(() => undefined);
  const session = await getPilotSession();
  if (session.state === "unauthenticated") redirect("/login?error=session");
  // Termos e ciência da Política: exigidos no servidor para qualquer provedor de login, antes de qualquer dado.
  if (session.state !== "unavailable") enforceLegalAcceptance(await (legal ?? loadPendingLegal()));
  return session;
}
