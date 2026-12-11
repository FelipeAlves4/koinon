import Link from "next/link";
import { ArrowRight, CheckCheck, Clock3, HeartHandshake, MessageCircle, Route, Sparkles, UserRoundPlus, UsersRound, Workflow } from "lucide-react";
import type { AreaContext } from "@/lib/area-data";
import type { DashboardTask, DashboardWork } from "@/lib/area-dashboard";

const dateTime = new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "America/Sao_Paulo" });
function date(value: string) { return dateTime.format(new Date(value.includes("T") ? value : `${value}T12:00:00-03:00`)); }
const priorityLabel = { alta: "Alta", media: "Média", baixa: "Baixa" };

function TaskItem({ task, today, organizationId }: { task: DashboardTask; today: string; organizationId: string }) {
  const overdue = Boolean(task.due_date && task.due_date < today);
  return <li className="work-item"><div className="work-item-main"><Link href={`/area/pessoas/${task.person_id}?org=${encodeURIComponent(organizationId)}`}>{task.title}</Link><span>{task.due_date ? `${overdue ? "Atrasada desde" : "Prazo"} ${date(task.due_date)}` : "Sem prazo definido"}</span></div><span className={`work-priority work-priority-${task.priority}`}>{overdue ? "Atrasada" : `Prioridade ${priorityLabel[task.priority].toLowerCase()}`}</span></li>;
}

function PanelHeading({ title, description, href, action }: { title: string; description: string; href?: string; action?: string }) {
  return <div className="work-panel-head"><div><h3>{title}</h3><p>{description}</p></div>{href && <Link className="work-panel-link" href={href}>{action}<ArrowRight size={15} aria-hidden="true"/></Link>}</div>;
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

export function AreaDashboard({ context, work, connectEnabled, preview = false }: { context: AreaContext; work: DashboardWork | null; connectEnabled: boolean; preview?: boolean }) {
  const org = encodeURIComponent(context.organization.id);
  const careHref = `/area/cuidado?org=${org}`;
  const peopleHref = `/area/pessoas?org=${org}`;
  const activities = [
    ...context.people.map(person => ({ id: `person-${person.id}`, label: "Pessoa cadastrada", detail: person.name, at: person.created_at, href: `/area/pessoas/${person.id}?org=${org}` })),
    ...(work?.recentTasks ?? []).map(task => ({ id: `task-${task.id}`, label: "Tarefa registrada", detail: task.title, at: task.created_at, href: `/area/pessoas/${task.person_id}?org=${org}` })),
  ].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);

  return <div className="work-dashboard">
    <section className="work-intro"><div><span className="work-eyebrow">CENTRAL DE TRABALHO</span><h2>O que precisa de atenção</h2><p>{preview ? "Prévia visual com dados fictícios, sem consulta operacional." : `Prioridades e registros da ${context.organization.name}, conforme seu acesso.`}</p></div>{work && !preview ? <Link className="button button-primary button-md" href={`${peopleHref}&novo=visitante`}><UserRoundPlus size={17} aria-hidden="true"/> Novo visitante</Link> : <Link className="button button-primary button-md" href={peopleHref}><UsersRound size={17} aria-hidden="true"/> Abrir pessoas</Link>}</section>

    {!work ? <section className="work-access" role="status"><h3>Dados operacionais restritos</h3><p>Esta conta tem vínculo com a organização, mas as informações de pessoas e cuidado exigem o papel de gestor.</p></section> : <>
      {context.unavailable && <section className="work-error" role="alert"><h3>Parte dos indicadores está indisponível</h3><p>A leitura de pessoas ou jornadas foi bloqueada ou o esquema operacional ainda não está disponível. As seções abaixo mostram apenas resultados carregados com autorização.</p></section>}
      <section className="work-metrics" aria-label="Indicadores operacionais">
        <Metric label="Pessoas" value={context.unavailable ? null : context.metrics.people} detail="Cadastros da organização" href={peopleHref} icon={<UsersRound size={18}/>} />
        <Metric label="Visitantes" value={context.unavailable ? null : context.metrics.visitors} detail="Status visitante" href={peopleHref} icon={<UsersRound size={18}/>} />
        <Metric label="Jornadas" value={context.unavailable ? null : context.metrics.journeys} detail="Jornadas registradas" href={careHref} icon={<HeartHandshake size={18}/>} />
        <Metric label="Tarefas pendentes" value={context.pendingTasks} detail="Aguardando conclusão" href={careHref} icon={<CheckCheck size={18}/>} />
        <Metric label="Tarefas atrasadas" value={work.overdueCount} detail="Prazo anterior a hoje" href={careHref} icon={<Clock3 size={18}/>} alert />
      </section>

      <AreaQuickActions organizationId={context.organization.id} connectEnabled={connectEnabled}/>

      <div className="work-grid">
        <section className="work-panel work-panel-priorities"><PanelHeading title="Minhas prioridades" description="Tarefas pendentes atribuídas a você." href={careHref} action="Abrir cuidado"/>{work.mine === null ? <Unavailable label="Tarefas atribuídas"/> : work.mine.length ? <ul className="work-list">{work.mine.slice(0, 5).map(task => <TaskItem key={task.id} task={task} today={work.today} organizationId={context.organization.id}/>)}</ul> : <WorkEmpty title="Sem tarefas atribuídas" body="Quando uma tarefa for atribuída a você, ela aparecerá aqui. Consulte o cuidado para ver a fila da equipe."/>}</section>
        <section className="work-panel" aria-label="Fila de tarefas"><PanelHeading title="Fila de tarefas" description="Pendentes, com atrasos primeiro." href={careHref} action="Ver todas"/>{work.pending === null ? <Unavailable label="Tarefas pendentes"/> : work.pending.length ? <ul className="work-list">{work.pending.slice(0, 5).map(task => <TaskItem key={task.id} task={task} today={work.today} organizationId={context.organization.id}/>)}</ul> : <WorkEmpty title="Nenhuma tarefa pendente" body="Novas tarefas de cuidado aparecerão aqui após serem registradas."/>}</section>
        <section className="work-panel"><PanelHeading title="Visitantes recentes" description="Cadastros mais recentes com status visitante." href={peopleHref} action="Ver pessoas"/>{work.visitors === null ? <Unavailable label="Visitantes"/> : work.visitors.length ? <ul className="work-list">{work.visitors.map(visitor => <li className="work-item" key={visitor.id}><div className="work-item-main"><Link href={`/area/pessoas/${visitor.id}?org=${org}`}>{visitor.name}</Link><span>Cadastrado em {date(visitor.created_at)}</span></div><span className="work-status">Visitante</span></li>)}</ul> : <WorkEmpty title="Sem visitantes cadastrados" body="Os próximos cadastros com status visitante aparecerão aqui."/>}</section>
        <section className="work-panel"><PanelHeading title="Próximos acompanhamentos" description="Jornadas abertas com prazo registrado." href={careHref} action="Abrir cuidado"/>{work.journeys === null ? <Unavailable label="Acompanhamentos"/> : work.journeys.length ? <ul className="work-list">{work.journeys.map(journey => <li className="work-item" key={journey.id}><div className="work-item-main"><Link href={`/area/pessoas/${journey.person_id}?org=${org}`}>{journey.people?.name ?? "Abrir acompanhamento"}</Link><span>{journey.stage} · Prazo {date(journey.due_date)}</span></div>{journey.due_date < work.today && <span className="work-priority work-priority-alta">Atrasado</span>}</li>)}</ul> : <WorkEmpty title="Sem prazos de acompanhamento" body="Jornadas com prazo aparecerão aqui quando forem registradas."/>}</section>
        <section className="work-panel work-panel-activity"><PanelHeading title="Atividades recentes" description="Novos cadastros e tarefas registradas."/>{activities.length ? <ul className="work-list">{activities.map(item => <li className="work-item" key={item.id}><div className="work-item-main"><Link href={item.href}>{item.detail}</Link><span>{item.label} · {date(item.at)}</span></div></li>)}</ul> : <WorkEmpty title="Ainda não há atividade" body="Cadastros e tarefas registrados aparecerão aqui."/>}{work.recentTasks === null && <p className="work-partial">O histórico de tarefas está indisponível; esta lista mostra somente os cadastros carregados.</p>}</section>
      </div>
    </>}
  </div>;
}

function Metric({ label, value, detail, href, icon, alert = false }: { label: string; value: number | null; detail: string; href: string; icon: React.ReactNode; alert?: boolean }) {
  return <Link className={`work-metric${alert && value ? " work-metric-alert" : ""}`} href={href}><span className="work-metric-top"><span>{label}</span><span aria-hidden="true">{icon}</span></span><strong>{value === null ? "—" : value}</strong><small>{value === null ? "Indisponível neste ambiente" : detail}</small></Link>;
}
