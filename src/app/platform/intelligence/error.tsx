"use client";

import Link from "next/link";

export default function IntelligenceError({ reset }: { reset: () => void }) {
  return <main className="platform-main"><section className="platform-card" role="alert">
    <h1>Métricas indisponíveis</h1><p>Não foi possível carregar o painel.</p>
    <button className="button button-primary button-md" onClick={reset}>Tentar novamente</button>
    <p><Link className="text-link" href="/platform">Voltar à administração</Link></p>
  </section></main>;
}
