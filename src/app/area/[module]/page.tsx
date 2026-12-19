import { AreaShell, EmptyState } from "@/components/area-shell";
import { CareWorkspace } from "@/components/care-workspace";
import { careStages, type CareJourney, type CarePerson, type CareTask } from "@/components/care-types";
import { careOverview, visitorsInLast30Days } from "@/domain/care-overview";
import { stepPosition } from "@/domain/care-journey";
import { FlowPanel, type FlowAttempt, type FlowAutomation, type FlowMessage, type FlowTemplate, type FlowRecipient } from "@/components/flow-panel";
import { PeoplePanel, type Congregation, type Person } from "@/components/people-panel";
import { getAreaContext } from "@/lib/area-data";
import { canManagePeople, parsePeopleFilters, PEOPLE_PAGE_SIZE, type PeopleSearchParams } from "@/lib/people-list";
import { createClient } from "@/lib/supabase/server";
import { consentPurposes, type FlowOccurrence } from "@/lib/flow";
import { JourneyInstances } from "@/components/journey-instances";
import { businessToday } from "@/lib/area-dashboard";
import { getJourneyAssignees, getJourneyDefinitions, getJourneyInstances, journeyLimit } from "@/lib/care-journeys";
import { getSessionUser } from "@/lib/auth/session";
import "../pessoas/people.css";
import "../pessoas/signup-links.css";
import "../../f/signup.css";
import { SignupLinksButton } from "@/components/signup-links-panel";
import { getSignupAdmin } from "@/lib/signup-links";
export const dynamic = "force-dynamic";
const CARE_TASK_LIMIT = 300, CARE_CLOSED_TASK_LIMIT = 100;

export default async function Page({ params, searchParams }: { params: Promise<{ module: string }>; searchParams: Promise<PeopleSearchParams & { org?: string; aba?: string; visao?: string; novo?: string }> }) {
  const { module } = await params, q = await searchParams, context = await getAreaContext(q.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente." /></main>;
  if (module === "pessoas") {
    if (!canManagePeople(context)) return <AreaShell context={context} module={module}><EmptyState title="Pessoas com acesso restrito" body="Os registros de pessoas exigem vínculo ativo de gestor nesta organização." /></AreaShell>;
    const s = await createClient(), organizationId = context.organization.id;
    // Congregações definem os filtros válidos; o link de cadastro e a contagem de arquivados não dependem delas.
    const [congregations, signupAdmin, archived] = await Promise.all([
      s.from("congregations").select("id,name,active").eq("organization_id", organizationId).order("name"),
      getSignupAdmin(organizationId),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "arquivado"),
    ]);
    if (congregations.error) return <AreaShell context={context} module={module}><EmptyState title="Pessoas indisponíveis" body="Não foi possível carregar as congregações. Tente novamente mais tarde." /></AreaShell>;
    const allowed = (congregations.data ?? []) as Congregation[];
    const filters = parsePeopleFilters(q, allowed.map(item => item.id));
    let peopleQuery = s.from("people").select("id,name,status,congregation_id,created_at", { count: "exact" }).eq("organization_id", organizationId);
    if (filters.q) peopleQuery = peopleQuery.ilike("name", `%${filters.q.replace(/[\\%_]/g, "\\$&")}%`);
    if (filters.status !== "all") peopleQuery = peopleQuery.eq("status", filters.status);
    if (filters.congregation !== "all") peopleQuery = peopleQuery.eq("congregation_id", filters.congregation);
    peopleQuery = filters.sort === "recent" ? peopleQuery.order("created_at", { ascending: false }).order("id") : peopleQuery.order("name", { ascending: filters.sort === "name-asc" }).order("id");
    const people = await peopleQuery.range((filters.page - 1) * PEOPLE_PAGE_SIZE, filters.page * PEOPLE_PAGE_SIZE - 1);
    if (people.error || people.count === null) return <AreaShell context={context} module={module}><EmptyState title="Pessoas indisponíveis" body="Não foi possível consultar esta lista. Revise os filtros ou tente novamente." /></AreaShell>;
    return <AreaShell context={context} module={module}><PeoplePanel startNew={q.novo === "visitante"} signup={<SignupLinksButton organizationId={organizationId} organizationName={context.organization.name} congregations={allowed} admin={signupAdmin}/>} organizationId={organizationId} people={(people.data ?? []) as Person[]} congregations={allowed} filters={filters} resultCount={people.count} metrics={{ total: context.unavailable ? null : context.metrics.people, members: context.unavailable ? null : context.metrics.members, visitors: context.unavailable ? null : context.metrics.visitors, archived: archived.error ? null : archived.count }} /></AreaShell>;
  }
  if (module === "cuidado") {
    const s = await createClient(), organizationId = context.organization.id, today = businessToday();
    const manage = canManagePeople(context);
    // As jornadas personalizadas só dependem da organização: correm na mesma rodada das consultas legadas.
    const [user, people, journeys, pendingTasks, closedTasks, pendingCount, overdueCount, definitions, open, closed, assignees] = await Promise.all([
      getSessionUser(),
      s.from("people").select("id,name,status,created_at,congregation_id,congregations(name)", { count: "exact" }).eq("organization_id", organizationId).neq("status", "arquivado").order("created_at", { ascending: false }),
      s.from("journeys").select("id,person_id,stage,due_date,last_interaction_at,assigned_user_id,people(id,name,status,created_at,congregation_id,congregations(name))", { count: "exact" }).eq("organization_id", organizationId).is("definition_version_id", null).order("updated_at", { ascending: false }),
      // Pending work is never crowded out by old closed tasks: each list has its own limit (one extra row detects truncation).
      s.from("care_tasks").select("id,person_id,journey_id,title,priority,status,due_date,assigned_user_id").eq("organization_id", organizationId).eq("status", "pendente").order("due_date", { ascending: true, nullsFirst: false }).limit(CARE_TASK_LIMIT + 1),
      s.from("care_tasks").select("id,person_id,journey_id,title,priority,status,due_date,assigned_user_id").eq("organization_id", organizationId).neq("status", "pendente").order("updated_at", { ascending: false }).limit(CARE_CLOSED_TASK_LIMIT + 1),
      s.from("care_tasks").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "pendente"),
      s.from("care_tasks").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "pendente").lt("due_date", today),
      getJourneyDefinitions(organizationId), getJourneyInstances(organizationId, { state: "open" }), getJourneyInstances(organizationId, { state: "closed" }), getJourneyAssignees(organizationId),
    ]);
    if (people.error || journeys.error || pendingTasks.error || closedTasks.error || !user) {
      console.error("care load failed", people.error?.code, journeys.error?.code, pendingTasks.error?.code, closedTasks.error?.code);
      return <AreaShell context={context} module={module}><EmptyState title="Cuidado pastoral indisponível" body="Não foi possível carregar os acompanhamentos. Tente novamente em alguns minutos. Se continuar, peça ao gestor da sua igreja para conferir seu acesso." /></AreaShell>;
    }
    const normalizePerson = (person: unknown) => {
      const row = person as CarePerson & { congregations?: CarePerson["congregations"] | CarePerson["congregations"][] };
      return { ...row, congregations: Array.isArray(row.congregations) ? row.congregations[0] ?? null : row.congregations ?? null } as CarePerson;
    };
    const carePeople = (people.data ?? []).map(normalizePerson);
    const customReady = manage && definitions !== null && open !== null && closed !== null;
    const published = (definitions ?? []).flatMap(item => item.published && !item.archived ? [{ versionId: item.published.versionId, name: item.published.name, number: item.published.number, steps: item.published.steps }] : []);
    const options = (definitions ?? []).flatMap(item => item.published && !item.archived ? [{ versionId: item.published.versionId, label: `${item.published.name} (v${item.published.number})` }] : []);
    const careJourneys = (journeys.data ?? []).map(row => {
      const item = row as unknown as CareJourney & { people?: CarePerson | CarePerson[] | null };
      const related = Array.isArray(item.people) ? item.people[0] ?? null : item.people ?? null;
      return { ...item, people: related ? normalizePerson(related) : null } as CareJourney;
    });
    const openTruncated = open?.length === journeyLimit("open");
    const overview = careOverview({
      // Not being allowed to see custom journeys is not an outage: those people simply are not part of this user's count.
      custom: !manage ? [] : open ? open.map(item => ({ personId: item.personId })) : null, customTruncated: openTruncated,
      legacy: careJourneys.map(item => ({ personId: item.person_id, stage: item.stage })), legacyTruncated: (journeys.count ?? 0) > careJourneys.length,
      visitors: visitorsInLast30Days(carePeople, today), visitorsTruncated: (people.count ?? 0) > carePeople.length,
      pendingTasks: pendingCount.error ? null : pendingCount.count, overdueTasks: overdueCount.error ? null : overdueCount.count,
    });
    const personName = (id: string, fallback?: string) => carePeople.find(item => item.id === id)?.name ?? fallback ?? "Pessoa";
    const journeyOptions = [
      ...careJourneys.map(item => ({ id: item.id, personId: item.person_id, label: `${personName(item.person_id)} — Integração · ${careStages.find(([id]) => id === item.stage)?.[1] ?? item.stage}` })),
      ...(manage ? (open ?? []).map(item => { const at = stepPosition(item.steps, item.currentStepId); return { id: item.id, personId: item.personId, label: `${item.personName} — ${item.journeyName} · etapa ${at.position} de ${at.total}: ${at.step?.title ?? ""}` }; }) : []),
    ];
    const pendingRows = (pendingTasks.data ?? []) as CareTask[], closedRows = (closedTasks.data ?? []) as CareTask[];
    const taskRows = [...pendingRows.slice(0, CARE_TASK_LIMIT), ...closedRows.slice(0, CARE_CLOSED_TASK_LIMIT)];
    const tasksTruncated = pendingRows.length > CARE_TASK_LIMIT || closedRows.length > CARE_CLOSED_TASK_LIMIT;
    const customSlot = customReady ? <JourneyInstances organizationId={organizationId} assignees={assignees} published={published} truncated={openTruncated || closed.length === journeyLimit("closed")} instances={[...open, ...closed]} options={options} people={carePeople.map(person => ({ id: person.id, name: person.name })).sort((a, b) => a.name.localeCompare(b.name, "pt-BR"))} today={today}/> : null;
    return <AreaShell context={context} module={module}>
      {manage && !customReady && <p className="muted" role="status">Jornadas personalizadas indisponíveis neste momento.</p>}
      <CareWorkspace organizationId={organizationId} currentUserId={user.id} canManage={manage} overview={overview} customSlot={customSlot} hasCustom={Boolean(open?.length)} hasLegacy={careJourneys.some(item => item.stage !== "integrado")} hasPublished={options.length > 0} today={today}
        initialTab={q.aba === "tarefas" || q.aba === "historico" ? q.aba : undefined} initialView={q.visao === "legado" ? "legacy" : q.visao === "personalizada" ? "custom" : undefined}
        assignees={assignees} people={carePeople} legacyJourneys={careJourneys} tasks={taskRows} journeyOptions={journeyOptions} tasksTruncated={tasksTruncated}
        history={{ journeys: manage ? closed : null, truncated: closed?.length === journeyLimit("closed") }} />
    </AreaShell>;
  }
  if (module === "automacoes") {
    const s = await createClient();
    const [automations, templates, messages, attempts, occurrences, recipientRows, channelStatus, channels, ...eligibleLists] = await Promise.all([
      s.from("communication_automations").select("id,name,trigger_type,recipient_status,template_id,consent_purpose,delay_minutes,send_time,scheduled_at,next_run_at,active,provider,updated_at,weekly_day,weekly_channel_id").eq("organization_id", context.organization.id).is("archived_at", null).order("updated_at", { ascending: false }),
      s.from("communication_templates").select("id,name,purpose,body,active").eq("organization_id", context.organization.id).order("updated_at", { ascending: false }),
      s.from("communication_outbox").select("id,automation_id,person_id,rendered_body,scheduled_at,status,provider,attempts,last_error,created_at").eq("organization_id", context.organization.id).not("automation_id", "is", null).order("scheduled_at", { ascending: true }).limit(80),
      s.from("communication_delivery_attempts").select("id,outbox_id,outcome,created_at").eq("organization_id", context.organization.id).order("created_at", { ascending: false }).limit(200),
      s.from("communication_automation_occurrences").select("id,automation_id,occurrence_at,outcome,reason,queued_count").eq("organization_id", context.organization.id).order("occurrence_at", { ascending: false }).limit(40),
      s.from("communication_automation_recipients").select("automation_id,person_id").eq("organization_id", context.organization.id),
      s.rpc("flow_weekly_channel_authorized", { p_organization_id: context.organization.id }),
      s.from("whatsapp_channels").select("id,external_instance_id").eq("organization_id", context.organization.id).eq("provider", "evolution").eq("state", "connected").eq("sending_paused", false),
      ...consentPurposes.map(purpose => s.rpc("list_flow_weekly_recipients", { p_organization_id: context.organization.id, p_purpose: purpose })),
    ]);
    if (automations.error || templates.error || messages.error || attempts.error || recipientRows.error || channels.error || eligibleLists.some(item => item.error)) return <AreaShell context={context} module={module}><EmptyState title="Koinon Flow indisponível" body="Não foi possível carregar as automações. Tente novamente ou peça ao gestor para conferir seu acesso." /></AreaShell>;
    const recipientsByPurpose = Object.fromEntries(consentPurposes.map((purpose, index) => [purpose, (eligibleLists[index]?.data ?? []) as FlowRecipient[]])) as Record<(typeof consentPurposes)[number], FlowRecipient[]>;
    const recipientIds = new Map<string, string[]>();
    for (const row of recipientRows.data ?? []) recipientIds.set(row.automation_id, [...(recipientIds.get(row.automation_id) ?? []), row.person_id]);
    const flowAutomations = (automations.data ?? []).map(item => ({ ...item, recipient_ids: recipientIds.get(item.id) ?? [] })) as FlowAutomation[];
    return <AreaShell context={context} module={module}><FlowPanel organizationId={context.organization.id} automations={flowAutomations} templates={(templates.data ?? []) as FlowTemplate[]} messages={(messages.data ?? []) as FlowMessage[]} attempts={(attempts.data ?? []) as FlowAttempt[]} occurrences={(occurrences.error ? [] : occurrences.data ?? []) as FlowOccurrence[]} recipientsByPurpose={recipientsByPurpose} channelAuthorized={channelStatus.data === true} channels={(channels.data ?? []) as { id: string; external_instance_id: string }[]} scheduleReferenceTime={new Date().toISOString()} /></AreaShell>;
  }
  const labels: Record<string, string> = { agenda: "Agenda", relatorios: "Relatórios", configuracoes: "Configurações" };
  return <AreaShell context={context} module={module}><h2 className="area-title">{labels[module] ?? "Módulo"}</h2><EmptyState title="Em breve" body="Este recurso ainda não está disponível para a sua igreja." /></AreaShell>;
}
