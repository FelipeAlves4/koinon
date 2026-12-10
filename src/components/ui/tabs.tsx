"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

/** Next tab index for a key, or -1 when the key does not move focus. Arrows wrap around. */
export function nextTabIndex(key: string, index: number, count: number): number {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index + count - 1) % count;
  if (key === "Home") return 0;
  if (key === "End") return count - 1;
  return -1;
}

type Item = { id: string; label: ReactNode; href?: string };

/** Keeps the selected item visible and reports whether more content hides on each side. */
function useScrollHints(selected: string | undefined) {
  const wrap = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const el = list.current; if (!el) return;
    const start = el.scrollLeft > 4, end = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setHint(prev => prev.start === start && prev.end === end ? prev : { start, end });
  }, []);
  useLayoutEffect(() => {
    measure();
    const el = list.current; if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure); observer.observe(el);
    return () => observer.disconnect();
  }, [measure]);
  useEffect(() => {
    const el = list.current; if (!el || !selected) return;
    const node = el.querySelector<HTMLElement>('[data-ds-selected="true"]'); if (!node) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const left = node.offsetLeft - (el.clientWidth - node.offsetWidth) / 2;
    el.scrollTo({ left: Math.max(0, left), behavior: reduce ? "auto" : "smooth" });
  }, [selected]);
  return { wrap, list, hint, measure };
}

/**
 * Tabs that switch content in this page (WAI-ARIA tabs: tablist/tab/tabpanel, roving tabindex, arrow keys).
 * For links to other pages use <SectionNav>; do not give those role="tab".
 * The caller renders the panel with id `${idPrefix}-panel-${value}` and aria-labelledby `${idPrefix}-tab-${value}`.
 */
export function Tabs({ items, value, onChange, label, idPrefix, accent }: {
  items: Item[]; value: string; onChange: (id: string) => void; label: string; idPrefix: string; accent?: string;
}) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const { wrap, list, hint, measure } = useScrollHints(value);
  function onKey(event: KeyboardEvent, index: number) {
    const next = nextTabIndex(event.key, index, items.length);
    if (next < 0) return;
    event.preventDefault();
    onChange(items[next].id);
    refs.current[items[next].id]?.focus();
  }
  return <div ref={wrap} className="ds-tabs-wrap" data-more-start={hint.start} data-more-end={hint.end}
    style={accent ? { ["--ds-tab-accent" as string]: accent } : undefined}>
    <div ref={list} className="ds-tabs" role="tablist" aria-label={label} onScroll={measure}>
      {items.map((item, index) => <button key={item.id} ref={node => { refs.current[item.id] = node; }} id={`${idPrefix}-tab-${item.id}`} type="button" role="tab"
        className="ds-tab" data-ds-selected={value === item.id} aria-selected={value === item.id}
        aria-controls={value === item.id ? `${idPrefix}-panel-${item.id}` : undefined} tabIndex={value === item.id ? 0 : -1}
        onClick={() => onChange(item.id)} onKeyDown={event => onKey(event, index)}>{item.label}</button>)}
    </div>
  </div>;
}

/** In-page anchors (section shortcuts). A <nav> of links, not tabs: Tab moves through them, Enter follows. */
export function SectionNav({ items, label, current }: { items: (Item & { href: string })[]; label: string; current?: string }) {
  const [hashCurrent, setHashCurrent] = useState<string>();
  useEffect(() => {
    const update = () => {
      const id = window.location.hash.slice(1);
      setHashCurrent(items.some(item => item.id === id) ? id : items[0]?.id);
    };
    update();
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, [items]);
  const selected = current ?? hashCurrent;
  const { wrap, list, hint, measure } = useScrollHints(selected);
  return <div ref={wrap} className="ds-tabs-wrap" data-more-start={hint.start} data-more-end={hint.end}>
    <nav ref={list} className="ds-tabs" aria-label={label} onScroll={measure}>
      {items.map(item => <a key={item.id} className="ds-tab" href={item.href} data-ds-selected={selected === item.id}
        aria-current={selected === item.id ? "location" : undefined}>{item.label}</a>)}
    </nav>
  </div>;
}
