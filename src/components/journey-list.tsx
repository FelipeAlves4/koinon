"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Archive, ArchiveRestore, Copy, Plus } from "lucide-react";
import { duplicateJourney, setJourneyArchived, type ActionResult } from "@/app/area/jornadas/actions";
import { differsFromPublished, journeyTemplates, type JourneyStep } from "@/domain/care-journey";
import type { JourneyDefinition } from "@/lib/care-journeys";

const stagesLabel = (count: number) => `${count} ${count === 1 ? "etapa" : "etapas"}`;
const peopleLabel = (count: number) => `${count} ${count === 1 ? "pessoa" : "pessoas"} em andamento`;

/** Only actual step titles; a compact sample, not a progress or completion indicator. */
function JourneyPath({ steps }: { steps: { title: JourneyStep["title"] }[] }) {
  if (!steps.length) return null;
  const shown = steps.slice(0, 2);
  return <div className="journey-path"><ol role="list" aria-label={steps.length > 2 ? "Primeiras etapas" : "Etapas"}>{shown.map((step, index) => <li key={index}>{step.title || "Etapa sem título"}</li>)}</ol>{steps.length > 2 && <small>+ {stagesLabel(steps.length - 2)}</small>}</div>;
}

export function JourneyList({ organizationId, definitions, openCounts }: { organizationId: string; definitions: JourneyDefinition[]; openCounts: Record<string, number> | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const editor = (query: string) => `/area/jornadas/editor?org=${encodeURIComponent(organizationId)}${query}`;
  const run = (task: () => Promise<ActionResult>, done: string) => start(async () => { setError(""); setStatus(""); const result = await task(); if (result.ok) setStatus(done); else setError(result.message); });

  return <div className="journey-list">
    <header className="journey-head"><div><h2>Jornadas de acompanhamento</h2><p>Organize os caminhos de cuidado da sua igreja, do primeiro contato ao acompanhamento contínuo.</p></div><Link className="button button-primary button-md" href={editor("")}><Plus size={16} aria-hidden="true"/>Nova jornada</Link></header>
    {error && <p role="alert" className="people-v2-form-error">{error}</p>}
    <p role="status" aria-live="polite" className="people-v2-success">{status}</p>
    {definitions.length ? <ul className="journey-grid journey-library-grid">{definitions.map(item => <li key={item.id} className="journey-card journey-library-card">
      <div><h3>{item.name}</h3><span className={`journey-badge${item.archived ? " is-archived" : item.published ? " is-published" : " is-draft"}`}>{item.archived ? "Arquivada" : item.published ? `Publicada · v${item.published.number}` : "Rascunho"}</span></div>
      <p>{item.description || "Sem descrição."}</p>
      <div className="journey-library-meta"><span>{stagesLabel(item.draft.steps.length)}{item.published && differsFromPublished(item.draft, item.published) ? " no rascunho" : ""}</span><span>{openCounts ? peopleLabel(openCounts[item.id] ?? 0) : "Acompanhamentos indisponíveis"}</span></div>
      {item.published && differsFromPublished(item.draft, item.published) && <small className="journey-draft-note">Alterações não publicadas</small>}
      {item.draft.steps.length ? <JourneyPath steps={item.draft.steps}/> : !item.archived && <p className="journey-path-empty">Defina a primeira etapa no editor.</p>}
      <div className="journey-card-actions">
        {!item.archived && <Link className="button button-secondary button-sm" href={editor(`&id=${item.id}`)} aria-label={`Editar ${item.name}`}>Editar</Link>}
        <button type="button" className="button button-secondary button-sm" disabled={pending} onClick={() => run(() => duplicateJourney(organizationId, item.id), "Cópia criada como rascunho.")} aria-label={`Duplicar ${item.name}`}><Copy size={14} aria-hidden="true"/>Duplicar</button>
        <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={() => run(() => setJourneyArchived(organizationId, item.id, !item.archived), item.archived ? "Jornada restaurada." : "Jornada arquivada. Quem está nela continua.")} aria-label={`${item.archived ? "Restaurar" : "Arquivar"} ${item.name}`}>{item.archived ? <ArchiveRestore size={14} aria-hidden="true"/> : <Archive size={14} aria-hidden="true"/>}{item.archived ? "Restaurar" : "Arquivar"}</button>
      </div>
    </li>)}</ul> : <div className="journey-empty" role="status"><strong>Nenhuma jornada criada</strong><p>Comece em branco ou revise um dos modelos abaixo.</p></div>}
    <section className="journey-template-library" aria-labelledby="journey-templates"><h3 id="journey-templates">Modelos para revisar</h3><p className="people-v2-muted">Escolha um ponto de partida. O modelo só é gravado quando você salva.</p>
      <ul className="journey-grid journey-template-grid">{journeyTemplates.map(template => <li key={template.key} className="journey-card journey-template-card"><div><h3>{template.name}</h3></div><p>{template.description}</p><small>{stagesLabel(template.steps.length)}</small><JourneyPath steps={template.steps.map(([title]) => ({ title }))}/><div className="journey-card-actions"><Link className="button button-secondary button-sm" href={editor(`&modelo=${template.key}`)} aria-label={`Revisar modelo ${template.name}`}>Revisar modelo</Link></div></li>)}</ul>
    </section>
  </div>;
}
