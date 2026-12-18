import { notFound } from "next/navigation";
import { AreaShellClient } from "@/components/area-shell-client";
import { CareWorkspace } from "@/components/care-workspace";
import { JourneyInstances } from "@/components/journey-instances";
import type { CareJourney, CarePerson, CareTask } from "@/components/care-types";
import { draftFromTemplate, journeyTemplates } from "@/domain/care-journey";
import { careOverview } from "@/domain/care-overview";
import type { JourneyInstance } from "@/lib/care-journeys";
import "../../area/pessoas/people.css";
import "../../area/jornadas/journeys.css";

type Scenario = "legado" | "personalizado" | "ambos" | "nenhum" | "mesma-pessoa" | "indisponivel";
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Development-only fixture with synthetic data; no operational read happens here. */
export default async function CareVisualFixture({ searchParams }: { searchParams: Promise<{ cenario?: string; aba?: string; visao?: string; papel?: string }> }) {
  if (process.env.NODE_ENV !== "development") notFound();
  const query = await searchParams, scenario = (query.cenario ?? "ambos") as Scenario, canManage = query.papel !== "equipe";
  const organization = { id: id(1), name: "Comunidade Exemplo" };
  let counter = 100;
  const draft = draftFromTemplate(journeyTemplates[0], () => id(++counter));
  const published = { ...draft, versionId: id(900), number: 1 };
  const names = ["Pessoa Sintética Um", "Pessoa Sintética Dois", "Pessoa Sintética Três", "Pessoa Sintética Quatro"];
  const people: CarePerson[] = names.map((name, index) => ({ id: id(10 + index), name, status: index < 2 ? "visitante" : "membro", created_at: "2026-12-01T00:00:00Z", congregation_id: id(5), congregations: { name: "Centro" } }));
  const custom = (index: number, step: number, state: JourneyInstance["state"] = "open"): JourneyInstance => ({ id: id(200 + index), personId: people[index].id, personName: names[index], journeyName: draft.name, version: 1, versionId: published.versionId, assigneeId: null, currentStepId: draft.steps[step].id, steps: draft.steps, dueDate: "2027-01-12", state });
  const legacy = (index: number, stage: CareJourney["stage"]): CareJourney => ({ id: id(300 + index), person_id: people[index].id, stage, due_date: null, last_interaction_at: null, assigned_user_id: null, people: people[index] });
  const openCustom = scenario === "personalizado" || scenario === "ambos" ? [custom(0, 0), custom(1, 1)] : scenario === "mesma-pessoa" ? [custom(0, 0)] : [];
  const legacyRows = scenario === "legado" ? [legacy(0, "primeira-visita"), legacy(1, "contato-pendente")] : scenario === "ambos" ? [legacy(2, "integracao"), legacy(3, "integrado")] : scenario === "mesma-pessoa" ? [legacy(0, "contato-pendente")] : [];
  const unavailable = scenario === "indisponivel";
  const closed = scenario === "ambos" || scenario === "personalizado" ? [custom(2, 3, "completed")] : [];
  const tasks: CareTask[] = scenario === "nenhum" ? [] : [
    { id: id(400), person_id: people[0].id, journey_id: openCustom[0]?.id ?? null, title: "Ligar para dar boas-vindas", priority: "alta", status: "pendente", due_date: "2026-12-01", assigned_user_id: null },
    { id: id(401), person_id: people[1].id, journey_id: null, title: "Enviar convite para o culto", priority: "media", status: "pendente", due_date: "2027-01-20", assigned_user_id: null },
    { id: id(402), person_id: people[2].id, journey_id: null, title: "Visita concluída", priority: "baixa", status: "concluida", due_date: null, assigned_user_id: null },
  ];
  const overview = careOverview({ custom: unavailable ? null : openCustom, customTruncated: false, legacy: legacyRows.map(row => ({ personId: row.person_id, stage: row.stage })), visitors: unavailable ? null : 2, pendingTasks: unavailable ? null : tasks.filter(t => t.status === "pendente").length, overdueTasks: unavailable ? null : 1 });
  const slot = unavailable || !canManage ? null : <JourneyInstances organizationId={organization.id} assignees={null} published={scenario === "nenhum" ? [] : [{ versionId: published.versionId, name: published.name, number: 1, steps: published.steps }]} instances={[...openCustom, ...closed]} options={scenario === "nenhum" ? [] : [{ versionId: published.versionId, label: `${published.name} (v1)` }]} people={people.map(p => ({ id: p.id, name: p.name }))} today="2026-12-09" />;
  const options = [...legacyRows.map(row => ({ id: row.id, personId: row.person_id, label: `${row.people?.name} — Integração · ${row.stage}` })), ...openCustom.map(item => ({ id: item.id, personId: item.personId, label: `${item.personName} — ${item.journeyName} · etapa 1` }))];
  return <AreaShellClient module="cuidado" organization={organization} organizations={[organization]} userEmail="pessoa@exemplo.invalid" canAdminister={false}>
    <CareWorkspace organizationId={organization.id} currentUserId={id(2)} canManage={canManage} overview={overview} customSlot={slot} hasCustom={openCustom.length > 0} hasLegacy={legacyRows.length > 0} hasPublished={scenario !== "nenhum" && scenario !== "legado"} today="2026-12-09"
      assignees={null} people={people} legacyJourneys={legacyRows} tasks={tasks} journeyOptions={options} tasksTruncated={false} history={{ journeys: canManage && !unavailable ? closed : null, truncated: false }}
      initialTab={query.aba === "tarefas" || query.aba === "historico" ? query.aba : undefined} initialView={query.visao === "legado" ? "legacy" : query.visao === "personalizada" ? "custom" : undefined} />
  </AreaShellClient>;
}
