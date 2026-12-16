"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { CalendarClock, CheckCircle2, Columns3, List, UserRound } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cancelJourney, completeJourneyStep, enrollPerson, type ActionResult } from "@/app/area/jornadas/actions";
import { stepPosition } from "@/domain/care-journey";
import { boardColumns, filterInstances, isLate, journeyVersions, noFilters, type BoardFilters, type PublishedVersion } from "@/domain/journey-board";
import type { JourneyInstance } from "@/lib/care-journeys";
import "@/app/area/jornadas/journeys.css";

const date = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
const stateLabel = { open: "Em dia", completed: "Concluída", cancelled: "Encerrada" };
const people = (count: number) => `${count} ${count === 1 ? "pessoa" : "pessoas"}`;

export type EnrollOption = { versionId: string; label: string };
type Assignee = { id: string; label: string };

/** `personId` fixes the person (profile); otherwise this is the Care workspace, with list and board. */
export function JourneyInstances({ organizationId, instances, options, people: candidates, personId, today, disabled = false, assignees, published = [], initialView = "list", truncated = false }: { organizationId: string; instances: JourneyInstance[]; options: EnrollOption[]; people?: { id: string; name: string }[]; personId?: string; today: string; disabled?: boolean; assignees?: Assignee[] | null; published?: PublishedVersion[]; initialView?: "list" | "kanban"; truncated?: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [closing, setClosing] = useState<JourneyInstance | null>(null);
  const [view, setView] = useState(initialView);
  const [mobileStep, setMobileStep] = useState<string | null>(null); // celular: uma etapa por vez; mesmos dados do quadro
  const [filters, setFilters] = useState<BoardFilters>(noFilters);
  const [openTool, setOpenTool] = useState<"enroll" | "filters" | null>(null); // celular: formulário e filtros ficam recolhidos
  const closeTrigger = useRef<HTMLButtonElement | null>(null);
  const feedback = useRef<HTMLDivElement>(null);
  const org = encodeURIComponent(organizationId);
  const workspace = !personId;

  // A refused change usually means someone else got there first: reload what is true now.
  const run = <T extends object,>(task: () => Promise<ActionResult<T>>, done: string | ((result: T) => string)) => start(async () => {
    setError(""); setStatus("");
    const result = await task();
    if (result.ok) setStatus(typeof done === "string" ? done : done(result)); else { setError(result.message); router.refresh(); }
    setClosing(null);
    // The card may have moved to another column, so focus goes to the message about it.
    feedback.current?.focus();
  });

  const versions = journeyVersions(published, instances);
  const chosen = versions.find(item => item.versionId === filters.versionId) ?? (view === "kanban" ? versions[0] : undefined);
  const visible = workspace ? filterInstances(instances, { ...filters, versionId: chosen?.versionId ?? "all" }, today) : instances;
  const filtered = filters.assignee !== "all" || filters.situation !== "open" || filters.due !== "all";
  const set = (change: Partial<BoardFilters>) => setFilters(current => ({ ...current, ...change }));

  const card = (item: JourneyInstance, board: boolean) => {
    const current = stepPosition(item.steps, item.currentStepId);
    const next = item.steps[current.position];
    const late = isLate(item, today);
    const Heading = board ? "h5" : "h4";
    const owner = assignees?.find(entry => entry.id === item.assigneeId)?.label ?? (item.assigneeId ? "Integrante da equipe" : "Sem responsável");
    return <li key={item.id} className="journey-card">
      <div><Heading>{personId ? item.journeyName : <Link href={`/area/pessoas/${item.personId}?org=${org}`}>{item.personName}</Link>}</Heading><span className={`journey-badge${late ? " is-late" : item.state === "open" ? " is-published" : ""}`}>{late ? "Atrasada" : stateLabel[item.state]}</span></div>
      {!board && <small>{personId ? "" : `${item.journeyName} · `}versão {item.version}</small>}
      {item.state === "open" ? <>
        <p className="journey-next-step"><span className="journey-label">Próximo passo</span><strong>{`Etapa ${current.position} de ${current.total}: ${current.step?.title}`}</strong></p>
        {!board && current.step?.instructions && <p>{current.step.instructions}</p>}
        <small>{next ? `Depois: ${next.title}` : "Depois: a jornada é concluída"}</small>
      </> : <small>{item.state === "completed" ? "Todas as etapas foram concluídas." : `Encerrada na etapa ${current.position} de ${current.total}: ${current.step?.title}`}</small>}
      {assignees !== undefined && <small className="journey-meta"><UserRound size={14} aria-hidden="true"/><span className="sr-only">Responsável: </span>{owner}</small>}
      {item.state === "open" && <>
        <small className={`journey-meta${late ? " journey-late" : ""}`}><CalendarClock size={14} aria-hidden="true"/>{item.dueDate ? `${late ? "Atrasada desde" : "Prazo"} ${date(item.dueDate)}` : "Sem prazo"}</small>
        {current.step?.allowMessages && <small>Anotação da etapa: contato por mensagem sugerido. A jornada não envia nada.</small>}
        {!board && <progress max={current.total} value={current.position - 1} aria-label={`${current.position - 1} de ${current.total} etapas concluídas`}/>}
        <div className="journey-card-actions">
          <button type="button" className="button button-secondary button-sm" disabled={pending} onClick={() => run(() => completeJourneyStep(organizationId, item.id, item.currentStepId, item.personId), next ? `Etapa concluída. ${item.personName} agora está em “${next.title}”.` : `Jornada concluída para ${item.personName}.`)} aria-label={`Concluir etapa de ${item.personName}`}><CheckCircle2 size={16} aria-hidden="true"/> Concluir etapa</button>
          <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={event => { closeTrigger.current = event.currentTarget; setClosing(item); }} aria-label={`Encerrar jornada de ${item.personName}`}>Encerrar</button>
        </div>
      </>}
    </li>;
  };

  const empty = !instances.length && !versions.length ? "Publique uma jornada em “Gerenciar jornadas” e depois inclua as pessoas aqui."
    : filtered ? "Nenhuma pessoa com esses filtros. Ajuste os filtros ou limpe a seleção."
      : "Ninguém nesta jornada ainda. Escolha uma pessoa e clique em “Inserir na jornada”.";

  return <section className="journey-instances" aria-label="Jornadas personalizadas">
    <div className="journey-head"><div><h3>Jornadas personalizadas</h3><p>Etapas publicadas pela sua organização. Conclua cada uma quando acontecer.</p></div><Link className="people-v2-context-link" href={`/area/jornadas?org=${org}`}>Gerenciar jornadas →</Link></div>
    {workspace && <div className="care-mobile-tools">
      {options.length > 0 && <button type="button" className="button button-secondary button-md" aria-expanded={openTool === "enroll"} onClick={() => setOpenTool(openTool === "enroll" ? null : "enroll")}>Inserir pessoa</button>}
      {versions.length > 0 && <button type="button" className="button button-secondary button-md" aria-expanded={openTool === "filters"} onClick={() => setOpenTool(openTool === "filters" ? null : "filters")}>Filtros</button>}
    </div>}
    {options.length ? <form data-collapsed={workspace && openTool !== "enroll"} className="journey-enroll" onSubmit={event => { event.preventDefault(); const form = event.currentTarget, data = new FormData(form); run(() => enrollPerson(organizationId, personId ?? String(data.get("personId")), String(data.get("versionId")), crypto.randomUUID()), result => result.outcome === "created" ? "Pessoa inserida na jornada." : result.outcome === "idempotent_retry" ? "Esta solicitação já foi concluída. Nenhuma nova jornada foi criada." : "Esta pessoa já está nesta jornada. Nenhuma nova jornada foi criada."); }}>
      {!personId && <label className="form-field">Pessoa<select className="select" name="personId" required defaultValue=""><option value="" disabled>Selecione</option>{candidates?.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
      <label className="form-field">Jornada<select className="select" name="versionId" required defaultValue=""><option value="" disabled>Selecione</option>{options.map(option => <option key={option.versionId} value={option.versionId}>{option.label}</option>)}</select></label>
      <button className="button button-primary button-md" type="submit" disabled={pending || disabled}>Inserir na jornada</button>
    </form> : <p className="journey-empty">Publique uma jornada para poder inserir pessoas.</p>}
    <div ref={feedback} tabIndex={-1} className="journey-feedback">
      {error && <p role="alert" className="people-v2-form-error">{error}</p>}
      <p role="status" aria-live="polite" className="people-v2-success">{status}</p>
    </div>
    {workspace && versions.length > 0 && <>
      <div className="journey-toolbar" data-collapsed={openTool !== "filters"} role="group" aria-label="Filtros das jornadas">
        <label className="form-field">Jornada exibida<select className="select" value={chosen?.versionId ?? "all"} onChange={event => set({ versionId: event.target.value })}>{view === "list" && <option value="all">Todas as jornadas</option>}{versions.map(item => <option key={item.versionId} value={item.versionId}>{item.label}</option>)}</select></label>
        {assignees && <label className="form-field">Responsável<select className="select" value={filters.assignee} onChange={event => set({ assignee: event.target.value })}><option value="all">Todos</option><option value="none">Sem responsável</option>{assignees.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select></label>}
        <label className="form-field">Situação<select className="select" value={filters.situation} onChange={event => set({ situation: event.target.value as BoardFilters["situation"] })}><option value="open">Em andamento</option><option value="completed">Concluídas</option><option value="cancelled">Encerradas</option><option value="all">Todas</option></select></label>
        <label className="form-field">Prazo<select className="select" value={filters.due} onChange={event => set({ due: event.target.value as BoardFilters["due"] })}><option value="all">Qualquer prazo</option><option value="late">Atrasadas</option><option value="week">Próximos 7 dias</option><option value="none">Sem prazo</option></select></label>
        <div className="journey-views" role="group" aria-label="Forma de exibição">
          <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}><List size={16} aria-hidden="true"/> Lista</button>
          <button type="button" aria-pressed={view === "kanban"} onClick={() => setView("kanban")}><Columns3 size={16} aria-hidden="true"/> Quadro</button>
        </div>
      </div>
      <p className="journey-summary">{people(visible.length)}{filtered && <button type="button" className="text-link" onClick={() => set({ assignee: "all", situation: "open", due: "all" })}>Limpar filtros</button>}{truncated && <span>Há mais registros do que o exibido; aparecem os mais recentes.</span>}</p>
    </>}
    {workspace && view === "kanban" && chosen ? <>
      {!visible.length && <p className="journey-empty">{empty}</p>}
      {(() => { const columns = boardColumns(chosen.steps, visible); const active = columns.some(({ step }) => step.id === mobileStep) ? mobileStep : (columns.find(({ items }) => items.length) ?? columns[0])?.step.id; return <>
      <div className="journey-stage-chips" role="group" aria-label="Etapa da jornada">{columns.map(({ step, items }, index) => <button key={step.id} type="button" aria-pressed={active === step.id} onClick={() => setMobileStep(step.id)}><span>{index + 1}. {step.title}</span><b>{items.length}</b></button>)}</div>
      <div className="journey-board" role="region" aria-label={`Quadro: ${chosen.label}`} tabIndex={0}>{columns.map(({ step, items }, index) => <section key={step.id} className="journey-column" data-mobile-active={active === step.id} aria-label={`${step.title}: ${people(items.length)}`}>
        <h4><span>{index + 1}. {step.title}</span><span className="journey-column-count">{items.length}</span></h4>
        {items.length ? <ul>{items.map(item => card(item, true))}</ul> : <p>Ninguém nesta etapa.</p>}
      </section>)}</div></>; })()}
    </> : visible.length ? <ul className="journey-grid">{visible.map(item => card(item, false))}</ul>
      : <p className="journey-empty">{personId ? "Nenhuma jornada personalizada em andamento." : empty}</p>}
    <Dialog open={closing !== null} onOpenChange={value => { if (!value && !pending) setClosing(null); }}>
      <DialogContent title="Encerrar jornada" onCloseAutoFocus={event => { event.preventDefault(); closeTrigger.current?.focus(); }} description="A jornada para na etapa atual. O histórico e as tarefas já criadas são mantidos.">
        <div className="dialog-actions"><button type="button" className="button button-secondary button-md" disabled={pending} onClick={() => setClosing(null)}>Cancelar</button><button type="button" className="button button-primary button-md" disabled={pending} onClick={() => closing && run(() => cancelJourney(organizationId, closing.id, closing.personId), "Jornada encerrada.")}>Encerrar jornada</button></div>
      </DialogContent>
    </Dialog>
  </section>;
}
