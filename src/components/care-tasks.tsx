"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { useMemo, useState, useTransition } from "react";
import { CheckCircle2, ClipboardPlus } from "lucide-react";
import { saveCareTask, setCareTaskStatus } from "@/app/area/cuidado/actions";
import { ConfirmButton } from "@/components/ui/confirm-button";
import { priorityLabel, taskStatusLabel } from "@/domain/care-labels";
import type { Assignee, CarePerson, CareTask, TaskJourneyOption } from "./care-types";

type TaskFilters = { status: CareTask["status"] | "all"; owner: "all" | "mine" | "none" };
const noTaskFilters: TaskFilters = { status: "pendente", owner: "all" };
const date = (value: string | null) => value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`)) : "Sem prazo";
const isLate = (value: string | null, today: string) => Boolean(value && value < today);

export const journeysForPerson = (options: TaskJourneyOption[], personId: string) => personId ? options.filter(item => item.personId === personId) : [];

export function filterTasks(tasks: CareTask[], filters: TaskFilters, currentUserId: string) {
  return tasks.filter(task => (filters.status === "all" || task.status === filters.status)
    && (filters.owner === "all" || (filters.owner === "mine" ? task.assigned_user_id === currentUserId : task.assigned_user_id === null)));
}

export function CareTasks({ organizationId, people, tasks, journeyOptions, assignees, currentUserId, truncated, today }: { organizationId: string; people: CarePerson[]; tasks: CareTask[]; journeyOptions: TaskJourneyOption[]; assignees: Assignee[] | null; currentUserId: string; truncated: boolean; today: string }) {
  const [filters, setFilters] = useState<TaskFilters>(noTaskFilters);
  const visible = useMemo(() => filterTasks(tasks, filters, currentUserId).sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999")), [tasks, filters, currentUserId]);
  const filtered = filters.status !== "pendente" || filters.owner !== "all";
  const set = (change: Partial<TaskFilters>) => setFilters(current => ({ ...current, ...change }));
  return <section className="care-tasks" aria-label="Tarefas de cuidado">
    <div className="care-toolbar" role="group" aria-label="Filtros das tarefas">
      <label className="form-field">Situação<select className="select" value={filters.status} onChange={e => set({ status: e.target.value as TaskFilters["status"] })}><option value="pendente">Pendentes</option><option value="concluida">Concluídas</option><option value="cancelada">Canceladas</option><option value="all">Todas</option></select></label>
      <label className="form-field">Responsável<select className="select" value={filters.owner} onChange={e => set({ owner: e.target.value as TaskFilters["owner"] })}><option value="all">Todos</option><option value="mine">Atribuídas a você</option><option value="none">Sem responsável</option></select></label>
      <p className="care-count"><span role="status">{visible.length} {visible.length === 1 ? "tarefa" : "tarefas"}</span>{filtered && <button type="button" className="text-link" onClick={() => setFilters(noTaskFilters)}>Limpar filtros</button>}</p>
    </div>
    {truncated && <p className="care-note" role="note">Há mais tarefas do que o exibido; aparecem as pendentes de prazo mais próximo e as encerradas mais recentes.</p>}
    <ul className="care-task-rows">{visible.map(task => <TaskRow key={task.id} task={task} organizationId={organizationId} person={people.find(p => p.id === task.person_id)} journey={journeyOptions.find(o => o.id === task.journey_id)} owner={owner(task, assignees, currentUserId)} late={task.status === "pendente" && isLate(task.due_date, today)} />)}</ul>
    {!visible.length && (filters.status === "pendente" && !filtered ? <EmptyState illustration="folhas" title="Tudo em dia" body="Nenhuma tarefa pendente. Use “Nova tarefa” quando alguém precisar de um retorno."/> : <p className="muted">Nenhuma tarefa com esses filtros.</p>)}
  </section>;
}

const owner = (task: CareTask, assignees: Assignee[] | null, currentUserId: string) => task.assigned_user_id === null ? "Sem responsável" : task.assigned_user_id === currentUserId ? "Você" : assignees?.find(item => item.id === task.assigned_user_id)?.label ?? "Equipe de cuidado";

function TaskRow({ task, organizationId, person, journey, owner, late }: { task: CareTask; organizationId: string; person?: CarePerson; journey?: TaskJourneyOption; owner: string; late: boolean }) {
  const [pending, start] = useTransition(), [error, setError] = useState("");
  const update = (status: "concluida" | "cancelada") => start(async () => {
    setError("");
    try { const form = new FormData(); form.set("taskId", task.id); form.set("organizationId", organizationId); form.set("status", status); await setCareTaskStatus(form); }
    catch (e) { setError(e instanceof Error ? e.message : "Não foi possível atualizar a tarefa."); }
  });
  return <li className="care-task-row" data-late={late}><div><b>{task.title}</b><small>{person?.name ?? "Pessoa"} · {task.due_date ? `prazo ${date(task.due_date)}` : "sem prazo"} · {owner}</small>{journey && <small>Jornada: {journey.label}</small>}{error && <small className="field-error" role="alert">{error}</small>}</div>
    <span className={`care-priority ${task.priority}`}>{priorityLabel(task.priority)}</span>
    {late && <span className="care-late">Em atraso</span>}
    {task.status === "pendente" ? <><button type="button" className="button button-secondary button-sm" disabled={pending} aria-label={`Concluir tarefa: ${task.title}`} onClick={() => update("concluida")}><CheckCircle2 size={14} aria-hidden="true" />Concluir</button><ConfirmButton variant="ghost" disabled={pending} title="Cancelar tarefa?" description={`“${task.title}” sai da fila de pendentes.`} confirmLabel="Cancelar tarefa" onConfirm={() => update("cancelada")}><span className="sr-only">Cancelar tarefa: {task.title}</span><span aria-hidden="true">Cancelar</span></ConfirmButton></> : <span className="care-state" data-completed={task.status === "concluida"}>{taskStatusLabel(task.status)}</span>}
  </li>;
}

export function NewTaskButton({ organizationId, people, journeyOptions }: { organizationId: string; people: CarePerson[]; journeyOptions: TaskJourneyOption[] }) {
  const [open, setOpen] = useState(false), [pending, start] = useTransition(), [error, setError] = useState(""), [personId, setPersonId] = useState("");
  const linked = journeysForPerson(journeyOptions, personId);
  return <>
    <button type="button" className="button button-primary button-md" onClick={() => { setError(""); setOpen(true); }}><ClipboardPlus size={17} aria-hidden="true" />Nova tarefa</button>
    {open && <div className="people-modal" role="dialog" aria-modal="true" aria-label="Criar tarefa"><form className="dialog-content platform-form" action={form => start(async () => { try { await saveCareTask(form); setOpen(false); setPersonId(""); } catch (e) { setError(e instanceof Error ? e.message : "Não foi possível salvar."); } })}>
      <div className="dialog-head"><div><h2 className="dialog-title">Nova tarefa de cuidado</h2><p>O registro fica vinculado à pessoa e à organização ativa.</p></div></div>
      <input type="hidden" name="organizationId" value={organizationId} />
      <div className="form-grid">
        <label className="form-field full">Pessoa<select className="select" name="personId" required value={personId} onChange={e => setPersonId(e.target.value)}><option value="">Selecione</option>{people.filter(p => p.status !== "arquivado").map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="form-field">Título<input className="field" name="title" required maxLength={180} placeholder="Ex.: Realizar primeiro contato" /></label>
        <label className="form-field">Prioridade<select className="select" name="priority" defaultValue="media"><option value="baixa">Baixa</option><option value="media">Média</option><option value="alta">Alta</option></select></label>
        <label className="form-field">Prazo<input className="field" name="dueDate" type="date" /></label>
        <label className="form-field">Jornada (opcional)<select className="select" name="journeyId" defaultValue="" disabled={!personId}><option value="">{personId ? "Sem vínculo direto" : "Escolha a pessoa primeiro"}</option>{linked.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>
      </div>
      <p className="muted">A tarefa liga à jornada da pessoa, não a uma etapa específica.</p>
      {error && <p className="field-error" role="alert">{error}</p>}
      <div className="dialog-actions"><button type="button" className="button button-secondary button-md" onClick={() => { setOpen(false); setPersonId(""); }}>Cancelar</button><button className="button button-primary button-md" disabled={pending}>{pending ? "Salvando…" : "Criar tarefa"}</button></div>
    </form></div>}
  </>;
}
