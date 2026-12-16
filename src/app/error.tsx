"use client";

/** Último recurso para rotas sem error.tsx próprio: a espera nunca vira carregamento infinito nem tela branca. */
export default function RootError({ reset }: { reset: () => void }) {
  return <main className="area-error" role="alert">
    <h1>Não foi possível abrir esta página</h1>
    <p>Confira sua conexão e tente carregar novamente. Se continuar, volte ao início e tente de novo.</p>
    <button className="button button-primary button-md" type="button" onClick={reset}>Tentar novamente</button>
  </main>;
}
