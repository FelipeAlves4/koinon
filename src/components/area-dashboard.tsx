import Link from "next/link";
import { ArrowRight, HeartHandshake, MessageCircle, Route, Sparkles, UserRoundPlus, UsersRound, Workflow } from "lucide-react";
import type { AreaContext } from "@/lib/area-data";
import type { DashboardJourney, DashboardTask, DashboardWork } from "@/lib/area-dashboard";
import { careStages } from "@/components/care-types";
import { JourneyThread } from "@/components/journey-thread";
import { DailyScriptureCard } from "@/components/daily-scripture-card";
import { FirstStepsCard } from "@/components/first-steps-card";
import { EmptyState } from "@/components/ui/empty-state";
import type { FirstStep } from "@/lib/first-steps";
import type { ScriptureVerse } from "@/lib/scripture";
import { greetingFor } from "@/lib/greeting";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Sao_Paulo" });
function date(value: string) { return dateTime.format(new Date(value.includes("T") ? value : `${value}T12:00:00-03:00`)); }
const priorityLabel = { alta: "Alta", media: "Média", baixa: "Baixa" };

function TaskItem({ task, today, organizationId }: { task: DashboardTask; today: string; organizationId: string }) {
  const overdue = Boolean(task.due_date && task.due_date < today);
  return <li className="work-item"><div className="work-item-main"><Link href={`/area/pessoas/${task.person_id}?org=${encodeURIComponent(organizationId)}`}>{task.title}</Link><span>{task.due_date ? `${overdue ? "Atrasada desde" : "Prazo"} ${date(task.due_date)}` : "Sem prazo definido"}</span></div><span className={`work-priority work-priority-${task.priority}`}>{overdue ? "Atrasada" : `Prioridade ${priorityLabel[task.priority].toLowerCase()}`}</span></li>;
}

function PanelHeading({ id, title, description, href, action }: { id?: string; title: string; description: string; href?: string; action?: string }) {
  return <div className="work-panel-head"><div><h3 id={id}>{title}</h3><p>{description}</p></div>{href && <Link className="work-panel-link" href={href}>{action}<ArrowRight size={15} aria-hidden="true"/></Link>}</div>;
}

function Unavailable({ label }: { label: string }) {
  return <p className="work-unavailable" role="status">{label} indisponíveis neste ambiente. Tente novamente mais tarde.</p>;
}

export function AreaQuickActions({organizationId,connectEnabled}:{organizationId:string;connectEnabled:boolean}){
 const org=encodeURIComponent(organizationId);
 return <nav className="work-quick-actions" aria-label="Ações rápidas"><span>Acesso rápido</span><Link data-tour-target="manager-people" href={`/area/pessoas?org=${org}`}><UsersRound size={17} aria-hidden="true"/> Pessoas</Link><Link data-tour-target="manager-care" href={`/area/cuidado?org=${org}`}><HeartHandshake size={17} aria-hidden="true"/> Cuidado</Link><Link data-tour-target="manager-journeys" href={`/area/jornadas?org=${org}`}><Route size={17} aria-hidden="true"/> Jornadas</Link><Link data-tour-target="manager-automations" href={`/area/automacoes?org=${org}`}><Workflow size={17} aria-hidden="true"/> Automações</Link><Link data-tour-target="manager-communication" href={`/area/comunicacao?org=${org}`}><MessageCircle size={17} aria-hidden="true"/> Comunicação</Link>{connectEnabled&&<Link data-tour-target="manager-connect" href={`/area/conectividade?org=${org}`}><Sparkles size={17} aria-hidden="true"/> Connect</Link>}</nav>;
}

function WorkEmpty({ title, body }: { title: string; body: string }) {
  return <div className="work-empty" role="status"><strong>{title}</strong><p>{body}</p></div>;
}

const longDate = new Intl.DateTimeFormat("pt-BR", { weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo" });
function todayLabel(today: string) { const text = longDate.format(new Date(`${today}T12:00:00-03:00`)); return text.charAt(0).toUpperCase() + text.slice(1); }
function plural(n: number, one: string, many: string) { return `${n} ${n === 1 ? one : many}`; }
function daysBetween(from: string, to: string) { return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000); }
function initials(name: string) { const parts = name.trim().split(/\s+/).filter(Boolean); return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?"; }
function dueLabel(due: string, today: string) {
  const diff = daysBetween(due, today);
  if (diff > 0) return { text: `Atrasado há ${plural(diff, "dia", "dias")}`, tone: "late" as const };
  if (diff === 0) return { text: "Vence hoje", tone: "today" as const };
  return { text: `Prazo ${date(due)}`, tone: "later" as const };
}
function stageIndex(stage: string) { const i = careStages.findIndex(([key]) => key === stage.replaceAll(" ", "-")); return i < 0 ? null : { index: i, total: careStages.length, label: careStages[i][1] }; }

function JourneyRow({ journey, today, organizationId, userId }: { journey: DashboardJourney; today: string; organizationId: string; userId?: string }) {
  const name = journey.people?.name ?? "Abrir acompanhamento";
  const due = dueLabel(journey.due_date, today);
  const step = stageIndex(journey.stage);
  const responsible = journey.assigned_user_id === null ? { text: "Sem responsável", none: true } : userId && journey.assigned_user_id === userId ? { text: "Você", none: false } : { text: "Com responsável", none: false };
  return <li className="care-row">
    <div className="care-who"><span className="care-avatar" aria-hidden="true">{initials(name)}</span><div className="care-who-text"><Link href={`/area/pessoas/${journey.person_id}?org=${encodeURIComponent(organizationId)}`}>{name}</Link>{!step&&<span>{journey.stage}</span>}</div></div>
    <div className="care-thread-cell">{step ? <><JourneyThread index={step.index} total={step.total} label={step.label}/><span className="care-stage">{step.label}</span></> : null}</div>
    <div className={`care-due care-due-${due.tone}`}>{due.text}</div>
    <div className={`care-resp${responsible.none ? " is-none" : ""}`}>{responsible.text}</div>
  </li>;
}

export function AreaDashboard({ context, work, connectEnabled, preview = false, firstSteps = null, verse = null }: { context: AreaContext; work: DashboardWork | null; connectEnabled: boolean; preview?: boolean; firstSteps?: FirstStep[] | null; verse?: ScriptureVerse | null }) {
  const org = encodeURIComponent(context.organization.id);
  const careHref = `/area/cuidado?org=${org}`;
  const peopleHref = `/area/pessoas?org=${org}`;
  const activities = [
    ...context.people.map(person => ({ id: `person-${person.id}`, label: "Pessoa cadastrada", detail: person.name, at: person.created_at, href: `/area/pessoas/${person.id}?org=${org}` })),
    ...(work?.recentTasks ?? []).map(task => ({ id: `task-${task.id}`, label: "Tarefa registrada", detail: task.title, at: task.created_at, href: `/area/pessoas/${task.person_id}?org=${org}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
  const sortedJourneys = [...(work?.journeys ?? [])].sort((a, b) => a.due_date.localeCompare(b.due_date));
  const needsYou = sortedJourneys.filter(journey => journey.due_date <= work!.today || journey.assigned_user_id === null);
  const comingUp = sortedJourneys.filter(journey => !needsYou.includes(journey));
  const dueJourneys = sortedJourneys.filter(journey => journey.due_date <= work!.today).length;
  const unassigned = sortedJourneys.filter(journey => journey.assigned_user_id === null).length;
  const summary: string[] = [];
  if (work?.overdueCount) summary.push(plural(work.overdueCount, "tarefa atrasada", "tarefas atrasadas"));
  if (dueJourneys) summary.push(`${plural(dueJourneys, "acompanhamento", "acompanhamentos")} com prazo até hoje`);
  if (unassigned) summary.push(`${plural(unassigned, "pessoa", "pessoas")} sem responsável`);
  // "Tudo em paz" só vale quando tudo foi de fato consultado.
  const incomplete = Boolean(work && (context.unavailable || work.journeys === null || work.overdueCount === null));
  const lead = summary.length ? summary.join(" · ") : incomplete ? "Parte das informações não carregou agora." : "Tudo em paz por aqui.";

  const metrics = work ? [
    { label: "Pessoas", value: context.unavailable ? null : context.metrics.people, detail: "Cadastros da organização", href: peopleHref },
    { label: "Visitantes", value: context.unavailable ? null : context.metrics.visitors, detail: "Status visitante", href: peopleHref },
    { label: "Jornadas", value: context.unavailable ? null : context.metrics.journeys, detail: "Jornadas registradas", href: careHref },
    { label: "Tarefas pendentes", value: context.pendingTasks, detail: "Aguardando conclusão", href: careHref },
    { label: "Tarefas atrasadas", value: work.overdueCount, detail: "Prazo anterior a hoje", href: careHref, alert: true },
  ].filter(metric => metric.value === null || metric.value > 0) : [];
  // Conta nova: sem nada para listar, os painéis secundários só repetiriam "vazio".
  const hasSecondary = Boolean(work && ([work.mine, work.pending, work.visitors].some(list => list === null || list.length > 0) || work.recentTasks === null || activities.length));

  return <div className="work-dashboard">
    <section className="work-intro"><div>{work && <span className="work-date">{todayLabel(work.today)} · {context.organization.name}</span>}<h2>{greetingFor()}!</h2><p>{preview ? "Prévia visual com dados fictícios, sem consulta operacional." : work ? lead : `Prioridades e registros da ${context.organization.name}, conforme seu acesso.`}</p></div>{work && !preview ? <Link className="button button-primary button-md" href={`${peopleHref}&novo=visitante`}><UserRoundPlus size={17} aria-hidden="true"/> Novo visitante</Link> : <Link className="button button-primary button-md" href={peopleHref}><UsersRound size={17} aria-hidden="true"/> Abrir pessoas</Link>}</section>

    {verse && <div className="work-verse"><DailyScriptureCard verse={verse}/></div>}

    {!work ? <section className="work-access" role="status"><h3>Dados operacionais restritos</h3><p>Esta conta tem vínculo com a organização, mas as informações de pessoas e cuidado exigem o papel de gestor.</p></section> : <>
      {context.unavailable && <section className="work-error" role="alert"><h3>Parte dos indicadores está indisponível</h3><p>A leitura de pessoas ou jornadas foi bloqueada ou o esquema operacional ainda não está disponível. As seções abaixo mostram apenas resultados carregados com autorização.</p></section>}
      {firstSteps && <FirstStepsCard steps={firstSteps}/>}
      <div className="work-layout">
        <section className="work-metrics" aria-label="Indicadores operacionais">
          <h3 className="work-side-title">A comunidade em números</h3>
          {metrics.length ? metrics.map(metric => <Metric key={metric.label} {...metric}/>) : <p className="work-metrics-empty">Os números aparecem assim que houver cadastros.</p>}
        </section>

        <div className="work-main">
          <section className="work-panel work-panel-care" aria-labelledby="work-care-title">
            <PanelHeading id="work-care-title" title="Quem precisa de você hoje" description="Prazo até hoje ou ainda sem responsável." href={sortedJourneys.length ? careHref : undefined} action="Abrir cuidado"/>
            {work.journeys === null ? <Unavailable label="Acompanhamentos"/> : !sortedJourneys.length ? <EmptyState level={4} illustration="folhas" title="Tudo em paz por aqui" body="Quando alguém precisar de um próximo passo, aparece aqui com o nome e o prazo." action={{ href: careHref, label: "Abrir cuidado" }}/> : <>
              {needsYou.length ? <ul className="care-list">{needsYou.map(journey => <JourneyRow key={journey.id} journey={journey} today={work.today} organizationId={context.organization.id} userId={work.userId}/>)}</ul> : <p className="work-calm">Ninguém com prazo para hoje.</p>}
              {comingUp.length > 0 && <><h4 className="work-next-title">Nos próximos dias</h4><ul className="care-list">{comingUp.map(journey => <JourneyRow key={journey.id} journey={journey} today={work.today} organizationId={context.organization.id} userId={work.userId}/>)}</ul></>}
            </>}
          </section>
          {hasSecondary && <>
            <section className="work-panel work-panel-priorities"><PanelHeading title="Minhas prioridades" description="Tarefas pendentes atribuídas a você." href={careHref} action="Abrir cuidado"/>{work.mine === null ? <Unavailable label="Tarefas atribuídas"/> : work.mine.length ? <ul className="work-list">{work.mine.slice(0, 5).map(task => <TaskItem key={task.id} task={task} today={work.today} organizationId={context.organization.id}/>)}</ul> : <WorkEmpty title="Sem tarefas atribuídas" body="Quando uma tarefa for atribuída a você, ela aparecerá aqui. Consulte o cuidado para ver a fila da equipe."/>}</section>
            <section className="work-panel" aria-label="Fila de tarefas"><PanelHeading title="Fila de tarefas" description="Pendentes, com atrasos primeiro." href={careHref} action="Ver todas"/>{work.pending === null ? <Unavailable label="Tarefas pendentes"/> : work.pending.length ? <ul className="work-list">{work.pending.slice(0, 5).map(task => <TaskItem key={task.id} task={task} today={work.today} organizationId={context.organization.id}/>)}</ul> : <WorkEmpty title="Nenhuma tarefa pendente" body="As tarefas da equipe aparecem aqui assim que forem registradas."/>}</section>
          </>}
        </div>

        {hasSecondary && <div className="work-side">
          <section className="work-panel"><PanelHeading title="Visitantes recentes" description="Cadastros mais recentes com status visitante." href={peopleHref} action="Ver pessoas"/>{work.visitors === null ? <Unavailable label="Visitantes"/> : work.visitors.length ? <ul className="work-list">{work.visitors.map(visitor => <li className="work-item" key={visitor.id}><div className="work-item-main"><Link href={`/area/pessoas/${visitor.id}?org=${org}`}>{visitor.name}</Link><span>Cadastrado em {date(visitor.created_at)}</span></div></li>)}</ul> : <WorkEmpty title="Sem visitantes cadastrados" body="Os próximos cadastros com status visitante aparecerão aqui."/>}</section>
          <section className="work-panel work-panel-activity"><PanelHeading title="Atividades recentes" description="Novos cadastros e tarefas registradas."/>{activities.length ? <ul className="work-list">{activities.map(item => <li className="work-item" key={item.id}><div className="work-item-main"><Link href={item.href}>{item.detail}</Link><span>{item.label} · {date(item.at)}</span></div></li>)}</ul> : <WorkEmpty title="Ainda não há atividade" body="Cadastros e tarefas registrados aparecerão aqui."/>}{work.recentTasks === null && <p className="work-partial">O histórico de tarefas está indisponível; esta lista mostra somente os cadastros carregados.</p>}</section>
        </div>}
      </div>
      <AreaQuickActions organizationId={context.organization.id} connectEnabled={connectEnabled}/>
    </>}
  </div>;
}

function Metric({ label, value, detail, href, alert = false }: { label: string; value: number | null; detail: string; href: string; alert?: boolean }) {
  return <Link className={`work-metric${alert && value ? " work-metric-alert" : ""}${value === null ? " is-unavailable" : ""}`} href={href}><span className="work-metric-top"><span>{label}</span></span><strong>{value === null ? "—" : value}</strong><small>{value === null ? "Indisponível neste ambiente" : detail}</small></Link>;
}
