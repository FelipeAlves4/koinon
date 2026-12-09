"use client";

import Link from "next/link";
import { useRef, useState, useTransition } from "react";
import { CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { cancelJourney, completeJourneyStep, enrollPerson, type ActionResult } from "@/app/area/jornadas/actions";
import { stepPosition } from "@/domain/care-journey";
import type { JourneyInstance } from "@/lib/care-journeys";
import "@/app/area/jornadas/journeys.css";

const date = (value: string) => new Intl.DateTimeFormat("pt-BR", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${value}T12:00:00Z`));
const stateLabel = { open: "Em andamento", completed: "Concluída", cancelled: "Encerrada" };

export type EnrollOption = { versionId: string; label: string };

/** `personId` fixes the person (profile); otherwise `people` offers a choice (Care). */
export function JourneyInstances({ organizationId, instances, options, people, personId, today, disabled = false }: { organizationId: string; instances: JourneyInstance[]; options: EnrollOption[]; people?: { id: string; name: string }[]; personId?: string; today: string; disabled?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [closing, setClosing] = useState<JourneyInstance | null>(null);
  const closeTrigger = useRef<HTMLButtonElement | null>(null);
  const org = encodeURIComponent(organizationId);
  const run = (task: () => Promise<ActionResult>, done: string, after?: () => void) => start(async () => { setError(""); setStatus(""); const result = await task(); if (result.ok) { setStatus(done); after?.(); } else setError(result.message); setClosing(null); });

  return <section className="journey-instances" aria-label="Jornadas personalizadas">
    <div className="journey-head"><div><h3>Jornadas personalizadas</h3><p>Etapas publicadas pela sua organização. Conclua cada uma quando acontecer.</p></div><Link className="people-v2-context-link" href={`/area/jornadas?org=${org}`}>Gerenciar jornadas →</Link></div>
    {options.length ? <form className="journey-enroll" onSubmit={event => { event.preventDefault(); const form = event.currentTarget, data = new FormData(form); run(() => enrollPerson(organizationId, personId ?? String(data.get("personId")), String(data.get("versionId"))), "Pessoa inserida na jornada.", () => form.reset()); }}>
      {!personId && <label className="form-field">Pessoa<select className="select" name="personId" required defaultValue=""><option value="" disabled>Selecione</option>{people?.map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
      <label className="form-field">Jornada<select className="select" name="versionId" required defaultValue=""><option value="" disabled>Selecione</option>{options.map(option => <option key={option.versionId} value={option.versionId}>{option.label}</option>)}</select></label>
      <button className="button button-primary button-md" type="submit" disabled={pending || disabled}>Inserir na jornada</button>
    </form> : <p className="journey-empty">Publique uma jornada para poder inserir pessoas.</p>}
    {error && <p role="alert" className="people-v2-form-error">{error}</p>}
    <p role="status" aria-live="polite" className="people-v2-success">{status}</p>
    {instances.length ? <ul className="journey-grid">{instances.map(item => {
      const current = stepPosition(item.steps, item.currentStepId);
      const late = item.state === "open" && item.dueDate !== null && item.dueDate < today;
      return <li key={item.id} className="journey-card">
        <div><h4>{personId ? item.journeyName : <Link href={`/area/pessoas/${item.personId}?org=${org}`}>{item.personName}</Link>}</h4><span className={`journey-badge${item.state === "open" ? " is-published" : ""}`}>{stateLabel[item.state]}</span></div>
        <small>{personId ? "" : `${item.journeyName} · `}versão {item.version}</small>
        {item.state === "open" && <>
          <p><strong>Etapa {current.position} de {current.total}: {current.step?.title}</strong></p>
          {current.step?.instructions && <p>{current.step.instructions}</p>}
          <small className={late ? "journey-late" : undefined}>{item.dueDate ? `${late ? "Atrasada desde" : "Prazo"} ${date(item.dueDate)}` : "Sem prazo"}</small>
          <small>{current.step?.allowMessages ? "Mensagens permitidas nesta etapa, respeitando o consentimento." : "Etapa sem mensagens."}</small>
          <progress max={current.total} value={current.position - 1} aria-label={`${current.position - 1} de ${current.total} etapas concluídas`}/>
          <div className="journey-card-actions">
            <button type="button" className="button button-secondary button-sm" disabled={pending} onClick={() => run(() => completeJourneyStep(organizationId, item.id, item.currentStepId, item.personId), current.position === current.total ? "Jornada concluída." : "Etapa concluída.")} aria-label={`Concluir etapa de ${item.personName}`}><CheckCircle2 size={14} aria-hidden="true"/>Concluir etapa</button>
            <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={event => { closeTrigger.current = event.currentTarget; setClosing(item); }} aria-label={`Encerrar jornada de ${item.personName}`}>Encerrar</button>
          </div>
        </>}
      </li>;
    })}</ul> : <p className="journey-empty">Nenhuma jornada personalizada em andamento.</p>}
    <Dialog open={closing !== null} onOpenChange={value => { if (!value && !pending) setClosing(null); }}>
      <DialogContent title="Encerrar jornada" onCloseAutoFocus={event => { event.preventDefault(); closeTrigger.current?.focus(); }} description="A jornada para na etapa atual. O histórico e as tarefas já criadas são mantidos.">
        <div className="dialog-actions"><button type="button" className="button button-secondary button-md" disabled={pending} onClick={() => setClosing(null)}>Cancelar</button><button type="button" className="button button-primary button-md" disabled={pending} onClick={() => closing && run(() => cancelJourney(organizationId, closing.id, closing.personId), "Jornada encerrada.")}>Confirmar encerramento</button></div>
      </DialogContent>
    </Dialog>
  </section>;
}
