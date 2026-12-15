/**
 * Linha dourada: assinatura visual das jornadas de cuidado do Salmo23.
 * Mostra a etapa atual entre as etapas da jornada. Só renderize com dados reais de etapa.
 */
export function JourneyThread({ index, total, label }: { index: number; total: number; label: string }) {
  const last = Math.max(total - 1, 1);
  const position = Math.min(Math.max(index, 0), last);
  return (
    <span className="journey-thread" role="img" aria-label={`Etapa ${position + 1} de ${total}: ${label}`} style={{ "--thread-progress": position / last } as React.CSSProperties}>
      <span className="journey-thread-rail" aria-hidden="true"><span className="journey-thread-done" /></span>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} aria-hidden="true" className={`journey-thread-dot${i < position ? " is-done" : i === position ? " is-current" : ""}`} style={{ "--dot-at": i / last } as React.CSSProperties} />
      ))}
    </span>
  );
}
