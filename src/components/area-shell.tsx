import type { AreaContext } from "@/lib/area-data";

/**
 * A moldura vive no layout de `/area` e não é remontada entre as telas. Este componente fica como
 * ponto de uso das páginas, que continuam obtendo o contexto (e a autorização) antes de renderizar.
 */
export function AreaShell({ children }: { context: AreaContext; module: string; children: React.ReactNode }) {
  return <>{children}</>;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return <section className="area-empty" role="status"><div aria-hidden="true">✦</div><h2>{title}</h2><p>{body}</p></section>;
}
