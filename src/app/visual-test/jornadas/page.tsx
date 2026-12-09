import { notFound } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import { JourneyEditor } from "@/components/journey-editor";
import { JourneyInstances } from "@/components/journey-instances";
import { JourneyList } from "@/components/journey-list";
import { draftFromTemplate, journeyTemplates } from "@/domain/care-journey";
import type { JourneyDefinition, JourneyInstance } from "@/lib/care-journeys";
import "../../area/pessoas/people.css";
import "../../area/jornadas/journeys.css";

/** Development-only fixture with synthetic data; no operational read happens here. */
export default async function JourneyVisualFixture({ searchParams }: { searchParams: Promise<{ view?: string; layout?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const { view, layout } = await searchParams;
  const organization = { id: "00000000-0000-4000-8000-000000000001", name: "Comunidade Exemplo" };
  let counter = 0;
  const draft = draftFromTemplate(journeyTemplates[0], () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`);
  draft.steps[0] = { ...draft.steps[0], assigneeId: "00000000-0000-4000-8000-0000000000b1", allowMessages: true };
  const assignees = [{ id: "00000000-0000-4000-8000-0000000000b1", label: "acolhimento@exemplo.invalid" }, { id: "00000000-0000-4000-8000-0000000000b2", label: "pastoral@exemplo.invalid" }];
  const published = { ...draft, versionId: "00000000-0000-4000-8000-0000000000f1", number: 2 };
  const definitions: JourneyDefinition[] = [
    { id: "00000000-0000-4000-8000-0000000000d1", name: draft.name, description: draft.description, revision: 3, archived: false, draft, published },
    { id: "00000000-0000-4000-8000-0000000000d2", name: "Batismo 2027", description: "", revision: 1, archived: false, draft: { name: "Batismo 2027", description: "", steps: [] }, published: null },
  ];
  const instance = (id: string, personName: string, step: number, dueDate: string): JourneyInstance => ({ id, personId: id, personName, journeyName: draft.name, version: 2, versionId: published.versionId, assigneeId: assignees[step % 2].id, currentStepId: draft.steps[step].id, steps: draft.steps, dueDate, state: "open" });
  // An older version with fewer steps keeps its own board.
  const older: JourneyInstance = { ...instance("00000000-0000-4000-8000-0000000000a4", "Pessoa Sintética Quatro", 1, "2027-01-12"), version: 1, versionId: "00000000-0000-4000-8000-0000000000f0", steps: draft.steps.slice(0, 2), assigneeId: null };
  return <AreaShellClient module={view === "care" ? "cuidado" : "jornadas"} organization={organization} organizations={[organization]} userEmail="pessoa@exemplo.invalid" canAdminister={false}>
    {view === "editor" ? <JourneyEditor assignees={assignees} organizationId={organization.id} definitionId={null} revision={null} initial={draft} published={null}/>
      : view === "care" ? <JourneyInstances organizationId={organization.id} today="2027-01-10" instances={[instance("00000000-0000-4000-8000-0000000000a1", "Pessoa Sintética Um", 0, "2027-01-08"), instance("00000000-0000-4000-8000-0000000000a2", "Pessoa Sintética Dois", 2, "2027-01-20"), older]} assignees={assignees} published={[{ versionId: published.versionId, name: published.name, number: published.number, steps: published.steps }]} initialView={layout === "quadro" ? "kanban" : "list"} options={[{ versionId: published.versionId, label: `${draft.name} (v2)` }]} people={[{ id: "00000000-0000-4000-8000-0000000000a3", name: "Pessoa Sintética Três" }]}/>
      : <JourneyList organizationId={organization.id} definitions={definitions} openCounts={{ "00000000-0000-4000-8000-0000000000d1": 2 }}/>}
  </AreaShellClient>;
}
