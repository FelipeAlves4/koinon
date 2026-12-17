"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { publishJourney, saveJourneyDraft } from "@/app/area/jornadas/actions";
import { differsFromPublished, dueLabel, MAX_JOURNEY_STEPS, moveStep, type JourneyDraft, type JourneyStep } from "@/domain/care-journey";

type Published = (JourneyDraft & { number: number }) | null;

export function JourneyEditor({ organizationId, definitionId, revision, initial, published, assignees }: { organizationId: string; definitionId: string | null; revision: number | null; initial: JourneyDraft; published: Published; assignees: { id: string; label: string }[] | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState<{ id: string | null; revision: number | null; draft: JourneyDraft | null }>({ id: definitionId, revision, draft: definitionId ? initial : null });
  const [publication, setPublication] = useState(published);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const publishTrigger = useRef<HTMLButtonElement | null>(null);
  const focusAfterRender = useRef<string | null>(null);
  const dirty = differsFromPublished(draft, saved.draft);
  const unpublished = differsFromPublished(draft, publication);
  const listHref = `/area/jornadas?org=${encodeURIComponent(organizationId)}`;

  useEffect(() => {
    if (!focusAfterRender.current) return;
    document.getElementById(focusAfterRender.current)?.focus();
    focusAfterRender.current = null;
  });
  useEffect(() => {
    if (!dirty || !(saved.id || draft.name)) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, saved.id, draft.name]);

  const change = (next: JourneyDraft) => { setDraft(next); setStatus(""); setError(""); };
  const updateStep = (id: string, patch: Partial<JourneyStep>) => change({ ...draft, steps: draft.steps.map(step => step.id === id ? { ...step, ...patch } : step) });
  const addStep = () => { const id = crypto.randomUUID(); change({ ...draft, steps: [...draft.steps, { id, title: "", instructions: "", dueDays: 7, createTask: false }] }); focusAfterRender.current = `title-${id}`; };
  const move = (index: number, offset: -1 | 1) => {
    const steps = moveStep(draft.steps, index, offset), target = index + offset, id = draft.steps[index].id;
    change({ ...draft, steps });
    const atEdge = offset === -1 ? target === 0 : target === steps.length - 1;
    focusAfterRender.current = `${(offset === -1) !== atEdge ? "up" : "down"}-${id}`;
    setStatus(`Etapa movida para a posição ${target + 1} de ${steps.length}.`);
  };

  const assigneeName = (id: string) => assignees?.find(item => item.id === id)?.label ?? "Responsável fora da lista ativa";

  // Returns the saved identity, or null after showing the failure.
  async function persist() {
    if (saved.id && !dirty) return { id: saved.id, revision: saved.revision! };
    const result = await saveJourneyDraft({ organizationId, definitionId: saved.id, revision: saved.revision, draft });
    if (!result.ok) { setError(result.message); return null; }
    setSaved({ id: result.id, revision: result.revision, draft });
    if (!saved.id) window.history.replaceState(null, "", `/area/jornadas/editor?org=${encodeURIComponent(organizationId)}&id=${result.id}`);
    return result;
  }
  const save = () => start(async () => { setError(""); setStatus(""); if (await persist()) setStatus("Rascunho salvo."); });
  const publish = () => start(async () => {
    setError(""); setStatus("");
    const identity = await persist();
    if (identity) {
      const result = await publishJourney(organizationId, identity.id, identity.revision);
      if (result.ok) {
        const number = publication && !unpublished ? publication.number : (publication?.number ?? 0) + 1;
        setPublication({ ...draft, number });
        setStatus(`Versão ${number} publicada.`);
        router.refresh();
      } else setError(result.message);
    }
    setConfirming(false);
  });

  return <div className="journey-editor">
    <header className="journey-head">
      <div><Link className="people-v2-back" href={listHref}>← Voltar às jornadas</Link><h2>{saved.id ? "Editar jornada" : "Nova jornada"}</h2>
        <p className="journey-publication-state" data-state={publication ? unpublished ? "draft-changes" : "published" : "draft"}>{publication ? unpublished ? `Rascunho com alterações. A versão ${publication.number} continua publicada.` : `Versão ${publication.number} publicada.` : "Rascunho. Ainda não recebe pessoas."}</p></div>
      <a className="button button-secondary button-md journey-preview-shortcut" href="#journey-preview">Ver prévia</a>
    </header>
    <form className="journey-layout" onSubmit={event => { event.preventDefault(); save(); }} noValidate>
      <div className="journey-fields">
        <section className="journey-card journey-editor-details">
          <label className="form-field">Nome da jornada<input className="field" value={draft.name} maxLength={120} required onChange={event => change({ ...draft, name: event.target.value })}/></label>
          <label className="form-field">Descrição<textarea className="textarea" value={draft.description} maxLength={600} onChange={event => change({ ...draft, description: event.target.value })}/></label>
        </section>
        <div id="journey-editor-steps" tabIndex={-1} className="journey-editor-steps-heading"><h3>Etapas <small className="journey-count">{draft.steps.length} de {MAX_JOURNEY_STEPS}</small></h3><p className="journey-hint">Defina a sequência de cuidado da sua igreja.</p></div>
        {!draft.steps.length && <p className="journey-empty">Nenhuma etapa ainda. Adicione a primeira para poder publicar.</p>}
        <ol className="journey-steps">{draft.steps.map((step, index) => <li key={step.id} className="journey-card" aria-label={`Etapa ${index + 1}`}>
          <div className="journey-step-head"><span aria-hidden="true">{index + 1}</span><b className="journey-step-title">{step.title.trim() || `Etapa ${index + 1}`}</b>
            <button id={`up-${step.id}`} type="button" className="journey-icon" disabled={index === 0} onClick={() => move(index, -1)} aria-label={`Mover etapa ${index + 1} para cima`}><ArrowUp size={17} aria-hidden="true"/></button>
            <button id={`down-${step.id}`} type="button" className="journey-icon" disabled={index === draft.steps.length - 1} onClick={() => move(index, 1)} aria-label={`Mover etapa ${index + 1} para baixo`}><ArrowDown size={17} aria-hidden="true"/></button>
            <button type="button" className="journey-icon" onClick={() => change({ ...draft, steps: draft.steps.filter(item => item.id !== step.id) })} aria-label={`Remover etapa ${index + 1}`}><Trash2 size={17} aria-hidden="true"/></button>
          </div>
          <label className="form-field">Título da etapa<input id={`title-${step.id}`} className="field" value={step.title} maxLength={120} required onChange={event => updateStep(step.id, { title: event.target.value })}/></label>
          <label className="form-field">Orientação para a equipe (opcional)<textarea className="textarea" value={step.instructions} maxLength={600} onChange={event => updateStep(step.id, { instructions: event.target.value })}/></label>
          <div className="journey-step-options">
            <label className="form-field">Prazo em dias (opcional)<input className="field" type="number" inputMode="numeric" min={0} max={365} value={step.dueDays ?? ""} onChange={event => updateStep(step.id, { dueDays: event.target.value === "" ? null : Number(event.target.value) })}/></label>
            <label className="journey-check"><input type="checkbox" checked={step.createTask} onChange={event => updateStep(step.id, { createTask: event.target.checked })}/>Criar tarefa ao entrar na etapa</label>
          </div>
          {assignees ? <label className="form-field">Responsável padrão (opcional)<select className="select" value={step.assigneeId ?? ""} onChange={event => updateStep(step.id, { assigneeId: event.target.value || null })}>
            <option value="">Manter quem já acompanha</option>
            {step.assigneeId && !assignees.some(item => item.id === step.assigneeId) && <option value={step.assigneeId}>{assigneeName(step.assigneeId)}</option>}
            {assignees.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></label> : <p className="journey-hint">A lista de responsáveis não está disponível neste momento.</p>}
          <label className="journey-check"><input type="checkbox" checked={step.allowMessages ?? false} onChange={event => updateStep(step.id, { allowMessages: event.target.checked })}/>Permitir mensagens nesta etapa</label>
        </li>)}</ol>
        <button type="button" className="button button-secondary button-md" onClick={addStep} disabled={draft.steps.length >= MAX_JOURNEY_STEPS}><Plus size={16} aria-hidden="true"/>Adicionar etapa</button>
      </div>
      <aside id="journey-preview" tabIndex={-1} className="journey-card journey-preview" aria-label="Prévia da jornada" data-long={draft.steps.length > 6}>
        <h3>Prévia da jornada</h3><strong className="journey-preview-title">{draft.name || "Sem nome"}</strong>
        {!draft.steps.length && <p>Adicione uma etapa para visualizar a sequência.</p>}
        <ol className="journey-preview-path" role="list">{draft.steps.map(step => <li key={step.id}><b>{step.title || "Etapa sem título"}</b><small>{dueLabel(step.dueDays)}{step.createTask ? " · cria tarefa" : ""}{step.assigneeId ? ` · ${assigneeName(step.assigneeId)}` : ""}{step.allowMessages ? " · permite mensagens" : ""}</small></li>)}</ol>
        <p className="journey-preview-note">O prazo conta a partir da entrada na etapa. A equipe conclui cada etapa manualmente. A jornada não envia mensagens: a permissão apenas orienta a equipe, e todo envio em Comunicação continua exigindo consentimento por canal e finalidade.</p>
        <a className="journey-preview-shortcut journey-preview-return" href="#journey-editor-steps">Voltar às etapas</a>
      </aside>
      <div className="journey-actions">
        {error && <p role="alert" className="people-v2-form-error">{error}</p>}
        <p role="status" aria-live="polite">{pending ? "Salvando…" : status || (dirty ? "Alterações não salvas." : "")}</p>
        <button type="submit" className="button button-secondary button-md" disabled={pending}>Salvar rascunho</button>
        <button ref={publishTrigger} type="button" className="button button-primary button-md" disabled={pending || !draft.steps.length || !unpublished} onClick={() => setConfirming(true)}>Publicar</button>
      </div>
    </form>
    <Dialog open={confirming} onOpenChange={value => { if (!pending) setConfirming(value); }}>
      <DialogContent className="journey-publish-dialog" title="Publicar nova versão" onCloseAutoFocus={event => { event.preventDefault(); publishTrigger.current?.focus(); }} description="A versão publicada não pode ser editada. Quem já está em uma jornada continua na versão em que entrou.">
        <div className="dialog-actions"><button type="button" className="button button-secondary button-md" disabled={pending} onClick={() => setConfirming(false)}>Cancelar</button><button type="button" className="button button-primary button-md" disabled={pending} onClick={publish}>{pending ? "Publicando…" : "Confirmar publicação"}</button></div>
      </DialogContent>
    </Dialog>
  </div>;
}
