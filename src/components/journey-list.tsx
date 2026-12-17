"use client";

import Link from "next/link";
import { EmptyState } from "@/components/ui/empty-state";
import { useState, useTransition } from "react";
import { Archive, ArchiveRestore, Copy, Plus } from "lucide-react";
import { duplicateJourney, setJourneyArchived, type ActionResult } from "@/app/area/jornadas/actions";
import { differsFromPublished, journeyTemplates } from "@/domain/care-journey";
import type { JourneyDefinition } from "@/lib/care-journeys";

export function JourneyList({ organizationId, definitions, openCounts }: { organizationId: string; definitions: JourneyDefinition[]; openCounts: Record<string, number> | null }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const editor = (query: string) => `/area/jornadas/editor?org=${encodeURIComponent(organizationId)}${query}`;
  const run = (task: () => Promise<ActionResult>, done: string) => start(async () => { setError(""); setStatus(""); const result = await task(); if (result.ok) setStatus(done); else setError(result.message); });

  return <div className="journey-list">
    <header className="journey-head"><div><h2>Jornadas de acompanhamento</h2><p>Monte os passos do acolhimento, publique e inclua as pessoas.</p></div><Link className="button button-primary button-md" href={editor("")}><Plus size={16} aria-hidden="true"/>Nova jornada</Link></header>
    {error && <p role="alert" className="people-v2-form-error">{error}</p>}
    <p role="status" aria-live="polite" className="people-v2-success">{status}</p>
    {definitions.length ? <ul className="journey-grid">{definitions.map(item => <li key={item.id} className="journey-card">
      <div><h3>{item.name}</h3><span className={`journey-badge${item.published && !item.archived ? " is-published" : ""}`}>{item.archived ? "Arquivada" : item.published ? `Publicada · v${item.published.number}` : "Rascunho"}</span></div>
      <p>{item.description || "Sem descrição."}</p>
      <small>{item.draft.steps.length} etapa(s){openCounts ? ` · ${openCounts[item.id] ?? 0} pessoa(s) em andamento` : ""}{item.published && differsFromPublished(item.draft, item.published) ? " · alterações não publicadas" : ""}</small>
      <div className="journey-card-actions">
        {!item.archived && <Link className="button button-secondary button-sm" href={editor(`&id=${item.id}`)} aria-label={`Editar ${item.name}`}>Editar</Link>}
        <button type="button" className="button button-secondary button-sm" disabled={pending} onClick={() => run(() => duplicateJourney(organizationId, item.id), "Cópia criada como rascunho.")} aria-label={`Duplicar ${item.name}`}><Copy size={14} aria-hidden="true"/>Duplicar</button>
        <button type="button" className="button button-ghost button-sm" disabled={pending} onClick={() => run(() => setJourneyArchived(organizationId, item.id, !item.archived), item.archived ? "Jornada restaurada." : "Jornada arquivada. Quem está nela continua.")} aria-label={`${item.archived ? "Restaurar" : "Arquivar"} ${item.name}`}>{item.archived ? <ArchiveRestore size={14} aria-hidden="true"/> : <Archive size={14} aria-hidden="true"/>}{item.archived ? "Restaurar" : "Arquivar"}</button>
      </div>
    </li>)}</ul> : <EmptyState illustration="caminho" title="Comece pelo acolhimento de visitantes" body="Já existe um modelo pronto. Ajuste como quiser antes de publicar." action={{ href: editor(`&modelo=${journeyTemplates[0].key}`), label: "Começar com este modelo" }}/>}
    <section aria-labelledby="journey-templates"><h3 id="journey-templates">Modelos prontos</h3><p className="people-v2-muted">Abrir um modelo não grava nada. Ajuste, salve e publique quando quiser.</p>
      <ul className="journey-grid">{journeyTemplates.map(template => <li key={template.key} className="journey-card"><div><h3>{template.name}</h3></div><p>{template.description}</p><small>{template.steps.length} etapas</small><div className="journey-card-actions"><Link className="button button-secondary button-sm" href={editor(`&modelo=${template.key}`)} aria-label={`Revisar modelo ${template.name}`}>Revisar modelo</Link></div></li>)}</ul>
    </section>
  </div>;
}
