import { PURPOSE_LABEL, parseReadiness, summarizeReadiness } from "@/lib/contact-readiness";
import { priorityLabel, stageLabel, taskStatusLabel } from "@/domain/care-labels";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AreaShell, EmptyState } from "@/components/area-shell";
import { ArchiveControl, ProfileEditControl, type Congregation, type PersonEdit } from "@/components/people-panel";
import { PersonAvatar } from "@/components/person-avatar";
import { PersonCareActions } from "@/components/person-care-actions";
import { ConsentControl } from "@/components/person-consent-control";
import { getAreaContext } from "@/lib/area-data";
import { canManagePeople } from "@/lib/people-list";
import { JourneyInstances } from "@/components/journey-instances";
import { businessToday } from "@/lib/area-dashboard";
import { getJourneyDefinitions, getJourneyInstances } from "@/lib/care-journeys";
import { createClient } from "@/lib/supabase/server";
import "../people.css";
import { SectionNav } from "@/components/ui/tabs";

export const dynamic = "force-dynamic";
const date = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Sao_Paulo" });
const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const formatDate = (value: string) => date.format(new Date(value.includes("T") ? value : `${value}T12:00:00-03:00`));
const actionLabel: Record<string, string> = { person_created: "Cadastro criado", person_updated: "Cadastro atualizado", person_archived: "Pessoa arquivada", person_reactivated: "Pessoa reativada", communication_consent_updated: "Preferência de comunicação alterada", person_imported: "Cadastro importado", journey_started: "Acompanhamento iniciado", stage_changed: "Etapa alterada", responsible_changed: "Responsável alterado", due_date_changed: "Prazo alterado", step_completed: "Etapa da jornada concluída", journey_completed: "Jornada concluída", journey_cancelled: "Jornada encerrada", task_created: "Tarefa criada", task_updated: "Tarefa atualizada", task_completed: "Tarefa concluída" };
const statusLabel = { membro: "Membro", visitante: "Visitante", arquivado: "Arquivada" };

export default async function PersonProfile({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ org?: string; notice?: string }> }) {
  const [{ id }, q] = await Promise.all([params, searchParams]);
  const context = await getAreaContext(q.org);
  if (!context) return <main className="access-state"><EmptyState title="Acesso pendente" body="Sua conta não possui vínculo ativo para este ambiente."/></main>;
  if (!canManagePeople(context)) return <AreaShell context={context} module="pessoas"><EmptyState title="Perfil com acesso restrito" body="Os registros de pessoas exigem vínculo ativo de gestor nesta organização."/></AreaShell>;
  const supabase = await createClient();
  const organizationId = context.organization.id;
  const [person, congregations, visits, journey, consents, audit, tasks, journeyHistory] = await Promise.all([
    supabase.from("people").select("id,name,status,phone,email,created_at,updated_at,congregation_id,congregations(name)").eq("id", id).eq("organization_id", organizationId).maybeSingle(),
    supabase.from("congregations").select("id,name,active").eq("organization_id", organizationId).order("name"),
    supabase.from("visits").select("id,visited_at,congregation_id,congregations(name)").eq("person_id", id).eq("organization_id", organizationId).order("visited_at", { ascending: false }).limit(10),
    supabase.from("journeys").select("id,stage,due_date,assigned_user_id,last_interaction_at").eq("person_id", id).eq("organization_id", organizationId).is("definition_version_id", null).maybeSingle(),
    supabase.from("communication_preferences").select("purpose,allowed,recorded_at").eq("person_id", id).eq("organization_id", organizationId),
    supabase.from("people_audit_log").select("id,action,created_at").eq("person_id", id).eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(12),
    supabase.from("care_tasks").select("id,title,priority,status,due_date,created_at").eq("person_id", id).eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(20),
    supabase.from("care_journey_history").select("id,action,created_at").eq("person_id", id).eq("organization_id", organizationId).order("created_at", { ascending: false }).limit(12),
  ]);
  if (person.error) return <AreaShell context={context} module="pessoas"><EmptyState title="Perfil indisponível" body="Não foi possível consultar este cadastro. Tente novamente mais tarde."/></AreaShell>;
  if (!person.data) notFound();
  const [definitions, instances] = await Promise.all([getJourneyDefinitions(organizationId), getJourneyInstances(organizationId, { personId: id })]);
  const journeyOptions = (definitions ?? []).flatMap(item => item.published && !item.archived ? [{ versionId: item.published.versionId, label: `${item.published.name} (v${item.published.number})` }] : []);
  if ([congregations, visits, journey, consents, audit, tasks, journeyHistory].some(result => result.error)) return <AreaShell context={context} module="pessoas"><EmptyState title="Perfil parcialmente indisponível" body="Uma seção do relacionamento não pôde ser lida. Tente novamente mais tarde."/></AreaShell>;
  const p = person.data as PersonEdit & { updated_at: string; congregations: { name: string } | { name: string }[] | null };
  // Consulta à parte: se o banco ainda não tiver a coluna, o perfil continua abrindo sem a data.
  const birth = await supabase.from("people").select("birth_date").eq("id", id).eq("organization_id", organizationId).maybeSingle();
  if (!birth.error) p.birth_date = (birth.data?.birth_date as string | null | undefined) ?? null;
  const congregation = Array.isArray(p.congregations) ? p.congregations[0] : p.congregations;
  const activeVisits = visits.data ?? [];
  const allTasks = tasks.data ?? [];
  const nextTask = allTasks.filter(task => task.status === "pendente").sort((a, b) => (a.due_date ?? "9999-12-31").localeCompare(b.due_date ?? "9999-12-31"))[0];
  const timeline = [...(journeyHistory.data ?? []), ...(audit.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 15);
  const org = encodeURIComponent(organizationId);
  const readinessResult = await supabase.rpc("person_contact_readiness", { p_organization_id: organizationId, p_person_id: id });
  const readiness = readinessResult.error ? null : parseReadiness(readinessResult.data);
  const readinessSummary = readiness ? summarizeReadiness(readiness) : null;
  return <AreaShell context={context} module="pessoas"><div className="people-v2-profile">
    {(q.notice === "created" || q.notice === "updated") && <p className="people-v2-confirmation" role="status">{q.notice === "created" ? "Pessoa cadastrada com sucesso." : "Cadastro atualizado com sucesso."}</p>}
    {q.notice === "birthdate" && <p className="people-v2-form-error" role="alert">Cadastro salvo, mas a data de nascimento não foi gravada. Use “Editar cadastro” para tentar de novo.</p>}
    <header className="people-v2-profile-head"><div><Link className="people-v2-back" href={`/area/pessoas?org=${org}`}>← Voltar às pessoas</Link><div className="people-v2-profile-identity"><PersonAvatar name={p.name} status={p.status} large/><div><h2>{p.name}</h2><p><span className={`people-v2-status people-v2-status-${p.status}`}>{statusLabel[p.status]}</span><span>{congregation?.name ?? "Congregação indisponível"}</span></p></div></div></div><div className="people-v2-profile-actions">{p.status !== "arquivado" && <ProfileEditControl person={p} organizationId={organizationId} congregations={(congregations.data ?? []) as Congregation[]}/>}<ArchiveControl id={p.id} organizationId={organizationId} archived={p.status === "arquivado"}/></div></header>
    <SectionNav label="Seções do perfil" items={[["visao","Visão geral"],["cadastro","Dados cadastrais"],["visitas","Visitas"],["acompanhamento","Acompanhamento"],["jornadas","Jornadas"],["tarefas","Tarefas"],["comunicacao","Comunicação"],["consentimentos","Consentimentos"],["historico","Histórico"]].map(([id, label]) => ({ id, label, href: `#${id}` }))} />
    <div className="people-v2-profile-grid"><section id="visao" className="people-v2-section people-v2-section-wide"><h3>Visão geral</h3><div className="people-v2-overview"><div><span>Próxima ação</span><strong>{nextTask?.title ?? "Nenhuma tarefa pendente"}</strong><small>{nextTask?.due_date ? `Prazo ${formatDate(nextTask.due_date)}` : "Sem prazo registrado"}</small></div><div><span>Acompanhamento</span><strong>{journey.data ? stageLabel(journey.data.stage) : "Não iniciado"}</strong><small>{journey.data?.assigned_user_id ? "Responsável definido" : "Responsável não definido"}</small></div><div><span>Último contato registrado</span><strong>{journey.data?.last_interaction_at ? formatDate(journey.data.last_interaction_at) : "Não registrado"}</strong><small>Conforme a jornada existente</small></div></div></section>
      <section id="cadastro" className="people-v2-section"><h3>Dados cadastrais</h3><dl className="people-v2-details"><div><dt>Congregação</dt><dd>{congregation?.name ?? "Indisponível"}</dd></div><div><dt>Telefone</dt><dd>{p.phone ?? "Não informado"}</dd></div><div><dt>E-mail</dt><dd>{p.email ?? "Não informado"}</dd></div>{p.birth_date !== undefined && <div><dt>Nascimento</dt><dd>{p.birth_date ? p.birth_date.split("-").reverse().join("/") : "Não informado"}</dd></div>}<div><dt>Cadastro</dt><dd>{formatDate(p.created_at)}</dd></div></dl></section>
      <section id="visitas" className="people-v2-section"><h3>Visitas</h3>{activeVisits.length ? <ul className="people-v2-rows">{activeVisits.map(visit => <li key={visit.id}><strong>{formatDate(visit.visited_at)}</strong><span>{(Array.isArray(visit.congregations) ? visit.congregations[0] : visit.congregations)?.name ?? "Congregação"}</span></li>)}</ul> : <p className="people-v2-muted">Nenhuma visita registrada.</p>}{activeVisits.length === 10 && <p className="people-v2-muted">Exibindo as dez visitas mais recentes.</p>}</section>
      <section id="acompanhamento" className="people-v2-section"><h3>Acompanhamento</h3>{journey.data ? <dl className="people-v2-details"><div><dt>Etapa</dt><dd>{stageLabel(journey.data.stage)}</dd></div><div><dt>Prazo</dt><dd>{journey.data.due_date ? formatDate(journey.data.due_date) : "Sem prazo"}</dd></div><div><dt>Responsável</dt><dd>{journey.data.assigned_user_id ? "Definido" : "Não definido"}</dd></div></dl> : <p className="people-v2-muted">Nenhuma jornada iniciada.</p>}<PersonCareActions personId={p.id} organizationId={organizationId} congregationId={p.congregation_id} archived={p.status === "arquivado"} hasJourney={Boolean(journey.data)}/><Link className="people-v2-context-link" href={`/area/cuidado?org=${org}`}>Abrir Cuidado →</Link></section>
      <section id="jornadas" className="people-v2-section people-v2-section-wide">{definitions && instances ? <JourneyInstances organizationId={organizationId} personId={p.id} instances={instances} options={journeyOptions} today={businessToday()} disabled={p.status === "arquivado"}/> : <p className="people-v2-muted" role="status">Jornadas personalizadas indisponíveis neste momento.</p>}</section>
      <section id="tarefas" className="people-v2-section"><h3>Tarefas</h3>{allTasks.length ? <ul className="people-v2-rows">{allTasks.map(task => <li key={task.id}><strong>{task.title}</strong><span>{taskStatusLabel(task.status)} · prioridade {priorityLabel(task.priority).toLowerCase()}{task.due_date ? ` · prazo ${formatDate(task.due_date)}` : ""}</span></li>)}</ul> : <p className="people-v2-muted">Nenhuma tarefa vinculada.</p>}{allTasks.length === 20 && <p className="people-v2-muted">Exibindo as vinte tarefas mais recentes.</p>}</section>
      <section id="comunicacao" className="people-v2-section"><h3>Comunicação</h3>{readiness && readinessSummary ? <div className={`people-v2-readiness ${readinessSummary.blocked.length ? "is-blocked" : "is-ready"}`} role="status"><strong>{readinessSummary.blocked.length === 0 ? "Apta para receber mensagens de WhatsApp" : readinessSummary.ready.length === 0 ? "Não apta para receber mensagens de WhatsApp" : "Apta para algumas finalidades"}</strong>{readinessSummary.ready.length > 0 && <p>Liberado para: {readinessSummary.ready.map(purpose => PURPOSE_LABEL[purpose]).join(", ")}.</p>}{readinessSummary.blocked.length > 0 && <ul>{readinessSummary.blocked.map(item => <li key={item.purpose}><b>{PURPOSE_LABEL[item.purpose]}:</b> {item.message}</li>)}</ul>}{!readiness.hasPhone && <p>Use “Editar cadastro” no topo da página para informar o telefone (opcional).</p>}</div> : <p className="people-v2-muted" role="status">Não foi possível verificar a aptidão para mensagens agora.</p>}<p className="people-v2-muted">As preferências desta pessoa estão na seção Consentimentos. O envio e as automações ficam no módulo Comunicação; nenhum contato é iniciado por este perfil.</p><Link className="people-v2-context-link" href={`/area/comunicacao?org=${org}`}>Abrir Comunicação →</Link></section>
      <section id="consentimentos" className="people-v2-section"><h3>Consentimentos</h3><p className="people-v2-muted">Preferências explícitas por finalidade para o canal WhatsApp.</p>{(["acolhimento", "eventos", "comunicados"] as const).map(purpose => { const current = consents.data?.find(item => item.purpose === purpose); return <ConsentControl key={purpose} personId={p.id} organizationId={organizationId} purpose={purpose} allowed={Boolean(current?.allowed)} recordedAt={current?.recorded_at ?? null} archived={p.status === "arquivado"}/>; })}</section>
      <section id="historico" className="people-v2-section"><h3>Histórico</h3>{timeline.length ? <ul className="people-v2-rows">{timeline.map(item => <li key={item.id}><strong>{actionLabel[item.action] ?? item.action.replaceAll("_", " ")}</strong><span>{dateTime.format(new Date(item.created_at))}</span></li>)}</ul> : <p className="people-v2-muted">Ainda não há alterações registradas.</p>}</section>
    </div>
  </div></AreaShell>;
}
