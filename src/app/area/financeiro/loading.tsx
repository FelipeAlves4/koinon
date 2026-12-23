/** Espera entre as abas do financeiro: as abas continuam, só o conteúdo vira esqueleto. */
export default function FinanceLoading() {
  return <div className="finance-skeleton" aria-busy="true">
    <div aria-hidden="true"><span/><span/><span/></div>
    <p className="sr-only" role="status">Carregando o financeiro. Aguarde.</p>
  </div>;
}
