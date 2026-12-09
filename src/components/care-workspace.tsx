"use client";

import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { CalendarDays, HeartHandshake, Timer, UserRoundPlus } from "lucide-react";
import { formatCount, type CareOverview, type Count } from "@/domain/care-overview";
import type { JourneyInstance } from "@/lib/care-journeys";
import { CareLegacyBoard } from "./care-legacy-board";
import { CareTasks, NewTaskButton } from "./care-tasks";
import type { Assignee, CareJourney, CarePerson, CareTask, TaskJourneyOption } from "./care-types";

type Tab = "acompanhamentos" | "tarefas" | "historico";
type View = "custom" | "legacy";
const tabs: [Tab, string][] = [["acompanhamentos", "Acompanhamentos"], ["tarefas", "Tarefas"], ["historico", "Histórico"]];
const closedLabel = { completed: "Concluída", cancelled: "Encerrada" };

export type CareWorkspaceProps = {
  organizationId: string; currentUserId: string; canManage: boolean; overview: CareOverview;
  /** The custom journeys panel; `null` when unavailable or the user cannot manage people. */
  customSlot: ReactNode | null; hasCustom: boolean; hasLegacy: boolean;
  /** A custom journey is published, so people can be enrolled from the custom view. */
  hasPublished: boolean;
  assignees: Assignee[] | null; people: CarePerson[]; legacyJourneys: CareJourney[];
  tasks: CareTask[]; journeyOptions: TaskJourneyOption[]; tasksTruncated: boolean;
  history: { journeys: JourneyInstance[] | null; truncated: boolean };
  /** Business date (`YYYY-MM-DD`), the same one the server used for the counts. */
  today: string;
  initialTab?: Tab; initialView?: View;
};

/** Keeps the chosen tab and view in the address, so a reload or a shared link lands in the same place. */
const remember = (key: "aba" | "visao", value: string) => {
  const url = new URL(window.location.href);
  url.searchParams.set(key, value);
  // `null`, as the Next docs show: passing the router's own history state would bypass its integration and a later refresh would restore the old address.
  window.history.replaceState(null, "", url);
};
const viewParam = { custom: "personalizada", legacy: "legado" } as const;

export function CareWorkspace(props: CareWorkspaceProps) {
  const { organizationId, currentUserId, canManage, overview, customSlot, hasCustom, hasLegacy, hasPublished, assignees, people, legacyJourneys, tasks, journeyOptions, tasksTruncated, history, today } = props;
  const customAvailable = canManage && customSlot !== null;
  const [tab, setTabState] = useState<Tab>(props.initialTab ?? "acompanhamentos");
  const [view, setViewState] = useState<View>(props.initialView ?? (customAvailable && (hasCustom || hasPublished || !hasLegacy) ? "custom" : "legacy"));
  const setTab = (next: Tab) => { setTabState(next); remember("aba", next); };
  const setView = (next: View) => { setViewState(next); remember("visao", viewParam[next]); };
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const onKey = (event: KeyboardEvent, index: number) => {
    const next = event.key === "ArrowRight" ? (index + 1) % tabs.length : event.key === "ArrowLeft" ? (index + tabs.length - 1) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
    if (next < 0) return;
    event.preventDefault(); setTab(tabs[next][0]); refs.current[tabs[next][0]]?.focus();
  };
  return <div className="care-page">
    <header className="care-heading"><div><span>CUIDADO PASTORAL</span><h2>Cuidado pastoral</h2><p>Quem está sendo acompanhado, o que precisa ser feito e o que já foi concluído.</p></div><NewTaskButton organizationId={organizationId} people={people} journeyOptions={journeyOptions} /></header>
    <section className="care-metrics" aria-label="Indicadores de cuidado">
      <Metric icon={<HeartHandshake />} count={overview.people} label="Pessoas em acompanhamento" unit={canManage ? "pessoas únicas; quem está nas duas jornadas conta uma vez" : "pessoas no acompanhamento legado"} detail={canManage ? `${formatCount(overview.custom)} em jornadas personalizadas · ${formatCount(overview.legacy)} no acompanhamento legado · ${formatCount(overview.both)} nos dois` : undefined} />
      <Metric icon={<UserRoundPlus />} count={overview.visitors} label="Novos visitantes" unit="pessoas, nos últimos 30 dias" />
      <Metric icon={<Timer />} count={overview.pendingTasks} label="Tarefas pendentes" unit="tarefas em aberto" />
      <Metric icon={<CalendarDays />} count={overview.overdueTasks} label="Tarefas atrasadas" unit="tarefas pendentes com prazo vencido" alert />
    </section>
    <div className="care-tabs" role="tablist" aria-label="Seções do cuidado">{tabs.map(([id, name], index) => <button key={id} ref={node => { refs.current[id] = node; }} id={`care-tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls={tab === id ? `care-panel-${id}` : undefined} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)} onKeyDown={event => onKey(event, index)}>{name}</button>)}</div>
    <div role="tabpanel" id={`care-panel-${tab}`} aria-labelledby={`care-tab-${tab}`} className="care-tabpanel">
      {tab === "acompanhamentos" && <>
        {customAvailable && <div className="care-views" role="group" aria-label="Visualização"><button type="button" aria-pressed={view === "custom"} onClick={() => setView("custom")}>Jornadas personalizadas</button><button type="button" aria-pressed={view === "legacy"} onClick={() => setView("legacy")}>Acompanhamento legado</button></div>}
        {view === "custom" && customAvailable ? customSlot
          : !legacyJourneys.length ? <p className="muted">Nenhum acompanhamento legado em andamento.</p>
            : <CareLegacyBoard organizationId={organizationId} currentUserId={currentUserId} assignees={assignees} people={people} journeys={legacyJourneys} tasks={tasks} />}
      </>}
      {tab === "tarefas" && <CareTasks organizationId={organizationId} people={people} tasks={tasks} journeyOptions={journeyOptions} assignees={assignees} currentUserId={currentUserId} truncated={tasksTruncated} today={today} />}
      {tab === "historico" && <History canManage={canManage} history={history} tasks={tasks.filter(task => task.status !== "pendente")} people={people} />}
    </div>
  </div>;
}

function Metric({ icon, count, label, unit, detail, alert }: { icon: ReactNode; count: Count; label: string; unit: string; detail?: string; alert?: boolean }) {
  return <article className={alert && count.value ? "care-metric is-alert" : "care-metric"}><i aria-hidden="true">{icon}</i><div><strong>{formatCount(count)}</strong><span>{label}</span><small>{unit}</small>{detail && <small className="care-metric-detail">{detail}</small>}</div></article>;
}

function History({ canManage, history, tasks, people }: { canManage: boolean; history: CareWorkspaceProps["history"]; tasks: CareTask[]; people: CarePerson[] }) {
  const closed = history.journeys?.filter(item => item.state !== "open") ?? null;
  return <div className="care-history">
    {closed !== null && <section aria-label="Jornadas encerradas"><h3>Jornadas personalizadas encerradas</h3>
      {closed.length ? <ul className="care-task-rows">{closed.map(item => <li key={item.id} className="care-task-row"><div><b>{item.personName}</b><small>{item.journeyName} · versão {item.version} · parou em “{item.steps.find(step => step.id === item.currentStepId)?.title ?? "etapa removida"}”</small></div><span className="care-state">{closedLabel[item.state as "completed" | "cancelled"]}</span></li>)}</ul> : <p className="muted">Nenhuma jornada encerrada ainda.</p>}
      {history.truncated && <p className="care-note" role="note">Aparecem as 100 mais recentes.</p>}
      <p className="muted">Concluir uma jornada personalizada não significa integração à igreja.</p>
    </section>}
    {history.journeys === null && canManage && <p className="muted" role="status">Histórico de jornadas indisponível neste momento.</p>}
    <section aria-label="Tarefas encerradas"><h3>Tarefas concluídas e canceladas</h3>
      {tasks.length ? <ul className="care-task-rows">{tasks.map(task => <li key={task.id} className="care-task-row"><div><b>{task.title}</b><small>{people.find(p => p.id === task.person_id)?.name ?? "Pessoa"}</small></div><span className="care-state">{task.status === "concluida" ? "Concluída" : "Cancelada"}</span></li>)}</ul> : <p className="muted">Nenhuma tarefa encerrada ainda.</p>}
    </section>
  </div>;
}
