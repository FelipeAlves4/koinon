import { Skeleton } from "@/components/ui/skeleton";

export default function AreaLoading() {
  return <main className="area-loading" role="status" aria-live="polite"><p>Carregando espaço de trabalho…</p><div className="area-loading-grid" aria-hidden="true"><Skeleton className="k-skeleton-sidebar"/><div><Skeleton className="k-skeleton-heading"/><div className="area-loading-cards"><Skeleton/><Skeleton/><Skeleton/></div><Skeleton className="k-skeleton-panel"/></div></div></main>;
}
