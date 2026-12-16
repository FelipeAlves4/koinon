"use client";

export default function AreaError({ reset }: { reset: () => void }) {
  return <section className="area-error" role="alert"><h1>Não foi possível abrir o espaço de trabalho</h1><p>Confira sua conexão e tente carregar novamente.</p><button className="button button-primary button-md" type="button" onClick={reset}>Tentar novamente</button></section>;
}
