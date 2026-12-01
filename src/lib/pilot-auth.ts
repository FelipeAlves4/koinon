import "server-only";
import { redirect } from "next/navigation";
import { supabaseConfig } from "@/lib/supabase/config";
import { createClient } from "@/lib/supabase/server";
import { validMemberships, type Membership } from "@/lib/auth-policy";
export { canAccessOrganization, validMemberships, type Membership, type Role } from "@/lib/auth-policy";
type PilotSession = { state: "active"; memberships: Membership[] } | { state: "unauthenticated" | "pending" | "unavailable"; memberships: [] };

export function authConfigured() { return Boolean(supabaseConfig()); }
export async function getPilotSession(): Promise<PilotSession> {
  if (!authConfigured()) return { state: "unavailable", memberships: [] };
  const supabase = await createClient();
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user || user.is_anonymous) return { state: "unauthenticated", memberships: [] };
  const { data, error } = await supabase.from("organization_memberships")
    .select("organization_id, role, active").eq("user_id", user.id).eq("active", true);
  if (error) return { state: "unavailable", memberships: [] };
  const memberships = validMemberships(data);
  return memberships.length ? { state: "active", memberships } : { state: "pending", memberships: [] };
}
export async function requirePilotSession() {
  const session = await getPilotSession();
  if (session.state === "unauthenticated") redirect("/login?error=session");
  return session;
}
