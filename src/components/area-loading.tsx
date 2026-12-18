import { Brand } from "@/components/brand";
import { Skeleton } from "@/components/ui/skeleton";
import { SlowLoadingNotice } from "@/components/slow-loading-notice";
import "./area-loading.css";

export type AreaLoadingVariant = "dashboard" | "people" | "list" | "board" | "detail" | "form" | "cards";

/** Títulos iguais aos do shell real (area-shell-client): o título aparece de imediato e não "pula" ao carregar. */
export const AREA_LOADING_TITLES: Record<string, string> = {
  "visao-geral": "Visão geral", conta: "Formas de acesso", pessoas: "Pessoas", membros: "Convites e acessos", congregacoes: "Congregações",
  avisos: "Avisos da comunidade", cuidado: "Cuidado Pastoral", jornadas: "Jornadas", automacoes: "Automações", comunicacao: "Comunicação",
  conectividade: "Conectividade", agenda: "Agenda", relatorios: "Relatórios", configuracoes: "Configurações",
};
export const AREA_LOADING_VARIANTS: Record<string, AreaLoadingVariant> = {
  "visao-geral": "dashboard", pessoas: "people", membros: "list", congregacoes: "list", avisos: "list", cuidado: "board", jornadas: "cards",
  automacoes: "cards", comunicacao: "cards", conectividade: "cards", conta: "form",
};

const rows = (n: number) => Array.from({ length: n }, (_, i) => i);

function Body({ variant }: { variant: AreaLoadingVariant }) {
  if (variant === "dashboard") return <>
    <div className="area-skel-intro"><Skeleton className="area-skel-kicker" /><Skeleton className="area-skel-h2" /><Skeleton className="area-skel-line" /></div>
    <div className="area-skel-metrics">{rows(4).map(i => <Skeleton key={i} />)}</div>
    <div className="area-skel-split"><Skeleton className="area-skel-panel" /><Skeleton className="area-skel-panel" /></div>
  </>;
  if (variant === "people") return <>
    <div className="area-skel-intro"><Skeleton className="area-skel-kicker" /><Skeleton className="area-skel-h2" /><Skeleton className="area-skel-line" /></div>
    <div className="area-skel-metrics">{rows(4).map(i => <Skeleton key={i} />)}</div>
    <div className="area-skel-list">{rows(4).map(i => <div key={i} className="area-skel-row"><Skeleton className="area-skel-avatar" /><div><Skeleton className="area-skel-line" /><Skeleton className="area-skel-line area-skel-short" /></div></div>)}</div>
  </>;
  if (variant === "list") return <>
    <div className="area-skel-toolbar"><Skeleton className="area-skel-search" /><Skeleton className="area-skel-action" /></div>
    <div className="area-skel-list">{rows(7).map(i => <div key={i} className="area-skel-row"><Skeleton className="area-skel-avatar" /><div><Skeleton className="area-skel-line" /><Skeleton className="area-skel-line area-skel-short" /></div></div>)}</div>
  </>;
  if (variant === "board") return <>
    <div className="area-skel-metrics">{rows(4).map(i => <Skeleton key={i} />)}</div>
    <div className="area-skel-board">{rows(4).map(i => <div key={i} className="area-skel-column"><Skeleton className="area-skel-line" /><Skeleton className="area-skel-card" /><Skeleton className="area-skel-card" /></div>)}</div>
  </>;
  if (variant === "detail") return <>
    <div className="area-skel-profile"><Skeleton className="area-skel-avatar area-skel-avatar-lg" /><div><Skeleton className="area-skel-h2" /><Skeleton className="area-skel-line area-skel-short" /></div></div>
    <div className="area-skel-split"><Skeleton className="area-skel-panel" /><Skeleton className="area-skel-panel" /></div>
  </>;
  if (variant === "form") return <div className="area-skel-form">{rows(4).map(i => <div key={i}><Skeleton className="area-skel-label" /><Skeleton className="area-skel-field" /></div>)}</div>;
  return <>
    <div className="area-skel-toolbar"><Skeleton className="area-skel-search" /><Skeleton className="area-skel-action" /></div>
    <div className="area-skel-cards">{rows(4).map(i => <Skeleton key={i} className="area-skel-card" />)}</div>
  </>;
}

/** Só a área de conteúdo, para navegar dentro da moldura já montada. */
export function AreaLoadingContent({ title, variant }: { title: string; variant: AreaLoadingVariant }) {
  return <div aria-busy="true">
    <div aria-hidden="true"><Body variant={variant} /></div>
    <p className="sr-only" role="status">Carregando {title}. Aguarde.</p>
    <SlowLoadingNotice />
  </div>;
}

/**
 * Espera do espaço de trabalho: reproduz a moldura real (barra lateral no desktop, cabeçalho e barra
 * inferior no celular) com as mesmas classes do shell, então nada muda de lugar quando o conteúdo chega.
 * Só vale para espera: erro e "sem acesso" têm telas próprias (error.tsx e estados vazios).
 */
export function AreaLoadingShell({ title, variant }: { title: string; variant: AreaLoadingVariant }) {
  return <div className="area-shell" data-collapsed="false">
    <aside className="area-sidebar" aria-hidden="true">
      <div className="area-sidebar-top"><Brand light /></div>
      <div className="area-sidebar-org"><Skeleton className="area-skel-dark area-skel-org" /></div>
      <div className="area-skel-nav">{rows(7).map(i => <Skeleton key={i} className="area-skel-dark" />)}</div>
    </aside>
    <main className="area-main" id="conteudo-principal" aria-busy="true">
      <header className="area-header">
        <div className="area-header-start"><span className="area-skel-trigger" aria-hidden="true" /><div className="area-header-heading">
          <div className="area-skel-crumb" aria-hidden="true"><Skeleton className="area-skel-line" /></div>
          <h1>{title}</h1>
        </div></div>
      </header>
      <div className="area-content" aria-hidden="true"><Body variant={variant} /></div>
      <p className="sr-only" role="status">Carregando {title}. Aguarde.</p>
      <SlowLoadingNotice />
      <div className="area-mobile-nav" aria-hidden="true">{rows(4).map(i => <span key={i} className="area-skel-tab"><Skeleton className="area-skel-dark area-skel-tabicon" /></span>)}</div>
    </main>
  </div>;
}

/** Espera de páginas sem o shell do espaço de trabalho (plataforma, formulários e páginas públicas). */
export function PageLoading({ label, withBrand = true }: { label: string; withBrand?: boolean }) {
  return <main className="page-loading" aria-busy="true">
    {withBrand && <div className="page-loading-brand" aria-hidden="true"><Brand /></div>}
    <div className="page-loading-body" aria-hidden="true">
      <Skeleton className="area-skel-h2" /><Skeleton className="area-skel-line" /><Skeleton className="area-skel-line area-skel-short" />
      <Skeleton className="area-skel-panel" />
    </div>
    <p className="sr-only" role="status">{label}</p>
    <SlowLoadingNotice />
  </main>;
}
