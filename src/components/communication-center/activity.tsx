"use client";

import { EmptyState } from "@/components/ui/empty-state";
import { useCallback, useEffect, useState } from "react";
import { messageFor, type CenterApi } from "@/lib/whatsapp-center-client";
import { activityKindLabels, formatWhen, type ActivityItem, type Channel } from "@/domain/whatsapp-center";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyConnection, type TabId } from "./shared";

export function Activity({ api, channel, onGo }: { api: CenterApi; channel: Channel | null; onGo: (tab: TabId) => void }) {
  const [items, setItems] = useState<ActivityItem[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [kind, setKind] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const id = channel?.id;

  const apply = useCallback((result: Awaited<ReturnType<CenterApi["events"]>>, after: string | null) => {
    if (!result.ok) { setError(messageFor(result.error)); setMore(false); return; }
    setError(null);
    setItems(current => after && current ? [...current, ...result.data.items] : result.data.items);
    setCursor(result.data.nextCursor);
    setMore(false);
  }, []);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    void api.events(id, null, kind || null, 20, controller.signal).then(result => { if (!controller.signal.aborted) apply(result, null); });
    return () => controller.abort();
  }, [api, id, kind, apply]);

  const loadMore = (after: string) => { if (!id) return; setMore(true); void api.events(id, after, kind || null, 20).then(result => apply(result, after)); };

  if (!channel) return <EmptyConnection onGo={onGo} />;
  return <section className="cc-card">
    <div className="cc-row">
      <h2>Atividade</h2>
      <label className="cc-inline">Filtrar
        <select className="select" value={kind} onChange={event => { setItems(null); setCursor(null); setKind(event.target.value); }}>
          <option value="">Tudo</option>
          {Object.entries(activityKindLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
    </div>
    {error && <p className="cc-alert" role="alert">{error}</p>}
    {items === null && !error ? <div role="status" aria-label="Carregando"><Skeleton className="cc-sk-block"/></div>
      : items && items.length === 0 ? <div role="status"><EmptyState illustration="caminho" title="Nada por aqui" body="Nenhuma atividade para este filtro."/></div>
      : <ol className="cc-timeline">{items?.map(item => <li key={item.id}>
        <span>{item.description}</span>
        <time dateTime={item.createdAt}>{formatWhen(item.createdAt)}</time>
      </li>)}</ol>}
    {cursor && <Button variant="secondary" size="sm" disabled={more} onClick={() => loadMore(cursor)}>{more ? "Carregando…" : "Carregar mais"}</Button>}
    {channel.simulated && <p className="cc-note">Registros de uma conexão simulada.</p>}
  </section>;
}
