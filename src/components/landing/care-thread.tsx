/** Assinatura visual: um único traço contínuo que atravessa a jornada de cuidado (etapas reais da demonstração, dados fictícios). */
const STEPS = ["Primeira visita", "Contato realizado", "Integração", "Parte da comunidade"];

export function CareThread() {
  return (
    <figure className="l-thread" aria-label="Jornada de cuidado: primeira visita, contato realizado, integração, parte da comunidade">
      <svg viewBox="0 0 320 520" fill="none" aria-hidden="true" preserveAspectRatio="xMidYMid meet">
        <path className="l-thread-path" pathLength="1" d="M40 20 C 40 90, 250 80, 250 150 S 60 215, 70 285 S 262 330, 250 395 S 120 450, 130 500" />
        {[[40, 20], [250, 150], [70, 285], [250, 395]].map(([x, y], i) => (
          <circle key={i} className="l-thread-node" style={{ animationDelay: `${0.5 + i * 0.45}s` }} cx={x} cy={y} r="6" />
        ))}
      </svg>
      <ol>{STEPS.map((s, i) => <li key={s} style={{ animationDelay: `${0.5 + i * 0.45}s` }}><span>{String(i + 1).padStart(2, "0")}</span>{s}</li>)}</ol>
    </figure>
  );
}
