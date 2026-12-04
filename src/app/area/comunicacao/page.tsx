import { AreaShell, EmptyState } from "@/components/area-shell";
import { MessageTemplatesPanel, type MessageTemplate } from "@/components/message-templates-panel";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function CommunicationPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const query = await searchParams, context = await getAreaContext(query.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente." /></main>;
  const s = await createClient();
  const result = await s.from("communication_templates").select("id,name,purpose,body,active,updated_at").eq("organization_id", context.organization.id).order("updated_at", { ascending: false });
  if (result.error) return <AreaShell context={context} module="comunicacao"><EmptyState title="Central de modelos indisponível" body="A migration local de modelos ainda não foi aplicada ou sua conta não possui vínculo gestor ativo." /></AreaShell>;
  return <AreaShell context={context} module="comunicacao"><MessageTemplatesPanel organizationId={context.organization.id} templates={result.data as MessageTemplate[]} /></AreaShell>;
}
