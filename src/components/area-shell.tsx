import { createClient } from "@/lib/supabase/server";
import type { AreaContext } from "@/lib/area-data";
import { AreaShellClient } from "@/components/area-shell-client";

export async function AreaShell({ context, module, children }: { context: AreaContext; module: string; children: React.ReactNode }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: administrator } = user && !user.is_anonymous
    ? await supabase.from("platform_administrators").select("user_id").eq("user_id", user.id).eq("active", true).maybeSingle()
    : { data: null };
  return <AreaShellClient module={module} organization={context.organization} organizations={context.organizations} userEmail={context.userEmail} canAdminister={Boolean(administrator)}>{children}</AreaShellClient>;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return <section className="area-empty" role="status"><div aria-hidden="true">✦</div><h2>{title}</h2><p>{body}</p></section>;
}
