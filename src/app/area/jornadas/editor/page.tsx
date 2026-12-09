import { randomUUID } from "node:crypto";
import { AreaShell, EmptyState } from "@/components/area-shell";
import { JourneyEditor } from "@/components/journey-editor";
import { PendingAccess } from "@/components/pending-access";
import { draftFromTemplate, journeyTemplates } from "@/domain/care-journey";
import { getAreaContext } from "@/lib/area-data";
import { getJourneyAssignees, getJourneyDefinitions } from "@/lib/care-journeys";
import { canManagePeople } from "@/lib/people-list";
import "../../pessoas/people.css";
import "../journeys.css";

export const dynamic = "force-dynamic";

export default async function JourneyEditorPage({ searchParams }: { searchParams: Promise<{ org?: string; id?: string; modelo?: string }> }) {
  const query = await searchParams;
  const context = await getAreaContext(query.org);
  if (!context) return <PendingAccess/>;
  const unavailable = (title: string, body: string) => <AreaShell context={context} module="jornadas"><EmptyState title={title} body={body}/></AreaShell>;
  if (!canManagePeople(context)) return unavailable("Jornadas com acesso restrito", "Criar e acompanhar jornadas exige vínculo ativo de gestor nesta organização.");
  const organizationId = context.organization.id;
  let definition = null;
  if (query.id) {
    const definitions = await getJourneyDefinitions(organizationId);
    if (!definitions) return unavailable("Jornadas indisponíveis", "Não foi possível carregar a jornada. Tente novamente mais tarde.");
    definition = definitions.find(item => item.id === query.id && !item.archived) ?? null;
    if (!definition) return unavailable("Jornada não encontrada", "Ela não existe nesta organização ou está arquivada.");
  }
  const template = journeyTemplates.find(item => item.key === query.modelo);
  const initial = definition?.draft ?? (template ? draftFromTemplate(template, randomUUID) : { name: "", description: "", steps: [] });
  const assignees = await getJourneyAssignees(organizationId);
  return <AreaShell context={context} module="jornadas"><JourneyEditor assignees={assignees} organizationId={organizationId} definitionId={definition?.id ?? null} revision={definition?.revision ?? null} initial={initial} published={definition?.published ?? null}/></AreaShell>;
}
