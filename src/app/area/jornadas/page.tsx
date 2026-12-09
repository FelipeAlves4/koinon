import { AreaShell, EmptyState } from "@/components/area-shell";
import { JourneyList } from "@/components/journey-list";
import { PendingAccess } from "@/components/pending-access";
import { getAreaContext } from "@/lib/area-data";
import { getJourneyDefinitions } from "@/lib/care-journeys";
import { canManagePeople } from "@/lib/people-list";
import { createClient } from "@/lib/supabase/server";
import "../pessoas/people.css";
import "./journeys.css";

export const dynamic = "force-dynamic";

export default async function JourneysPage({ searchParams }: { searchParams: Promise<{ org?: string }> }) {
  const { org } = await searchParams;
  const context = await getAreaContext(org);
  if (!context) return <PendingAccess/>;
  if (!canManagePeople(context)) return <AreaShell context={context} module="jornadas"><EmptyState title="Jornadas com acesso restrito" body="Criar e acompanhar jornadas exige vínculo ativo de gestor nesta organização."/></AreaShell>;
  const organizationId = context.organization.id;
  const supabase = await createClient();
  const [definitions, open] = await Promise.all([
    getJourneyDefinitions(organizationId),
    supabase.from("journeys").select("definition_id").eq("organization_id", organizationId).not("definition_id", "is", null).is("completed_at", null).is("cancelled_at", null).limit(1000),
  ]);
  if (!definitions) return <AreaShell context={context} module="jornadas"><EmptyState title="Jornadas indisponíveis" body="Não foi possível carregar as jornadas. Tente novamente mais tarde."/></AreaShell>;
  const counts = open.error ? null : (open.data ?? []).reduce<Record<string, number>>((all, row) => { all[row.definition_id as string] = (all[row.definition_id as string] ?? 0) + 1; return all; }, {});
  return <AreaShell context={context} module="jornadas"><JourneyList organizationId={organizationId} definitions={definitions} openCounts={counts}/></AreaShell>;
}
