import { AreaShell, EmptyState } from "@/components/area-shell";
import { CarePanel, type CareJourney, type CarePerson, type CareTask } from "@/components/care-panel";
import { PeoplePanel, type Congregation, type Person } from "@/components/people-panel";
import { getAreaContext } from "@/lib/area-data";
import { createClient } from "@/lib/supabase/server";
export const dynamic = "force-dynamic";

export default async function Page({ params, searchParams }: { params: Promise<{ module: string }>; searchParams: Promise<{ org?: string }> }) {
  const { module } = await params, q = await searchParams, context = await getAreaContext(q.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente." /></main>;
  if (module === "pessoas") {
    const s = await createClient(), organizationId = context.organization.id;
    const [people, congregations, total, members, visitors, archived] = await Promise.all([
      s.from("people").select("id,name,status,congregation_id,phone,email,created_at").eq("organization_id", organizationId).order("created_at", { ascending: false }),
      s.from("congregations").select("id,name,active").eq("organization_id", organizationId).order("name"),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "membro"),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "visitante"),
      s.from("people").select("id", { count: "exact", head: true }).eq("organization_id", organizationId).eq("status", "arquivado"),
    ]);
    if (people.error || congregations.error) return <AreaShell context={context} module={module}><EmptyState title="Pessoas indisponíveis" body="A migration People ainda não foi aplicada ou a leitura foi bloqueada pela política." /></AreaShell>;
    return <AreaShell context={context} module={module}><PeoplePanel organizationId={organizationId} people={(people.data ?? []) as Person[]} congregations={(congregations.data ?? []) as Congregation[]} metrics={{ total: total.count ?? 0, members: members.count ?? 0, visitors: visitors.count ?? 0, archived: archived.count ?? 0 }} /></AreaShell>;
  }
  if (module === "cuidado") {
    const s = await createClient(), organizationId = context.organization.id;
    const [{ data: { user } }, people, journeys, tasks, visits] = await Promise.all([
      s.auth.getUser(),
      s.from("people").select("id,name,status,created_at,congregation_id,congregations(name)").eq("organization_id", organizationId).neq("status", "arquivado").order("created_at", { ascending: false }),
      s.from("journeys").select("id,person_id,stage,due_date,last_interaction_at,assigned_user_id,people(id,name,status,created_at,congregation_id,congregations(name))").eq("organization_id", organizationId).order("updated_at", { ascending: false }),
      s.from("care_tasks").select("id,person_id,journey_id,title,priority,status,due_date,assigned_user_id").eq("organization_id", organizationId).order("due_date", { ascending: true }),
      s.from("visits").select("id", { count: "exact", head: true }).eq("organization_id", organizationId),
    ]);
    if (people.error || journeys.error || tasks.error || !user) return <AreaShell context={context} module={module}><EmptyState title="Koinon Care indisponível" body="A migration Care ainda não foi aplicada ou sua conta não possui um vínculo gestor ativo." /></AreaShell>;
    const normalizePerson = (person: unknown) => {
      const row = person as CarePerson & { congregations?: CarePerson["congregations"] | CarePerson["congregations"][] };
      return { ...row, congregations: Array.isArray(row.congregations) ? row.congregations[0] ?? null : row.congregations ?? null } as CarePerson;
    };
    const carePeople = (people.data ?? []).map(normalizePerson);
    const careJourneys = (journeys.data ?? []).map(row => {
      const item = row as unknown as CareJourney & { people?: CarePerson | CarePerson[] | null };
      const related = Array.isArray(item.people) ? item.people[0] ?? null : item.people ?? null;
      return { ...item, people: related ? normalizePerson(related) : null } as CareJourney;
    });
    return <AreaShell context={context} module={module}><CarePanel organizationId={organizationId} currentUserId={user.id} people={carePeople} journeys={careJourneys} tasks={(tasks.data ?? []) as CareTask[]} periodVisits={visits.count ?? 0} /></AreaShell>;
  }
  if (module === "automacoes") {
    const s = await createClient();
    const rules = await s.from("connect_automation_rules").select("id,event_type,action_type,enabled,created_at").eq("organization_id", context.organization.id).order("created_at", { ascending: false });
    if (rules.error) return <AreaShell context={context} module={module}><EmptyState title="Automações ainda indisponíveis" body="O motor existente ainda não está disponível para leitura neste ambiente. Nenhum novo motor foi criado." /></AreaShell>;
    return <AreaShell context={context} module={module}><section className="area-intro"><span>AUTOMAÇÕES</span><h2>Motor operacional existente.</h2><p>Esta visão usa as regras já persistidas no Connect. A criação e o envio de mensagens continuam desabilitados nesta sprint.</p></section><section className="area-panel automation-list"><div><h2>Regras configuradas</h2><p className="muted">Somente leitura, sem alterar o motor de automações.</p></div>{rules.data?.length ? rules.data.map(rule => <article className="area-row" key={rule.id}><div><b>{rule.event_type.replaceAll("_", " ")}</b><small>Ação: {rule.action_type.replaceAll("_", " ")}</small></div><span className={rule.enabled ? "badge" : "badge badge-muted"}>{rule.enabled ? "Ativa" : "Inativa"}</span></article>) : <EmptyState title="Nenhuma automação configurada" body="Quando regras forem cadastradas no motor existente, elas aparecerão aqui." />}</section></AreaShell>;
  }
  const labels: Record<string, string> = { agenda: "Agenda", relatorios: "Relatórios", configuracoes: "Configurações" };
  return <AreaShell context={context} module={module}><h2 className="area-title">{labels[module] ?? "Módulo"}</h2><EmptyState title="Disponibilidade controlada" body="Este módulo ainda não foi liberado para escrita operacional." /></AreaShell>;
}
