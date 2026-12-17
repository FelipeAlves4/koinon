import { createClient } from "@/lib/supabase/server";
import { getSessionUser } from "@/lib/auth/session";
import { firebaseSessionEnabled } from "@/lib/auth/firebase-session";
import { configuredFirebaseProviders } from "@/lib/firebase/client";
import type { AreaContext } from "@/lib/area-data";
import { AreaShellClient } from "@/components/area-shell-client";
import { canManagePeople } from "@/lib/people-list";
import { EmptyState as Illustrated } from "@/components/ui/empty-state";

export async function AreaShell({ context, module, children }: { context: AreaContext; module: string; children: React.ReactNode }) {
  const user = await getSessionUser();
  // Já resolvido em getAreaContext (mesma consulta, mesma RLS, na mesma rodada das demais).
  let canAdminister = context.canAdminister;
  if (canAdminister === undefined) {
    const supabase = await createClient();
    const { data: administrator } = user
      ? await supabase.from("platform_administrators").select("user_id").eq("user_id", user.id).eq("active", true).maybeSingle()
      : { data: null };
    canAdminister = Boolean(administrator);
  }
  return <AreaShellClient module={module} organization={context.organization} organizations={context.organizations} userEmail={context.userEmail} canAdminister={canAdminister} canManage={canManagePeople(context)} canManageMembers={context.memberships.some(m=>m.organization_id===context.organization.id&&m.role==="gestor"&&m.active)} connectEnabled={process.env.KOINON_AI_CONNECT_ENABLED === "true"} canLinkAccount={user?.provider === "supabase" && firebaseSessionEnabled() && configuredFirebaseProviders().length > 0}>{children}</AreaShellClient>;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return <section className="area-empty" role="status"><Illustrated level={2} title={title} body={body}/></section>;
}
