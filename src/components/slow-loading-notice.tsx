"use client";

import { useEffect, useState } from "react";

/** Depois de um tempo razoável o esqueleto deixa de parecer "só carregando": avisa e oferece uma saída. */
export const SLOW_LOADING_AFTER_MS = 10_000;

export function SlowLoadingNotice({ afterMs = SLOW_LOADING_AFTER_MS }: { afterMs?: number }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), afterMs);
    return () => window.clearTimeout(timer);
  }, [afterMs]);
  if (!slow) return null;
  return <div className="slow-loading-notice" role="alert">
    <p>Está demorando mais que o normal. Sua conexão pode estar instável.</p>
    <button className="button button-secondary button-md" type="button" onClick={() => window.location.reload()}>Recarregar a página</button>
  </div>;
}
