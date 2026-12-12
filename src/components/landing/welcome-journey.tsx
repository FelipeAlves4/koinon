/** Exemplo ilustrativo (composição, não captura): jornada de acolhimento de um visitante. Dados fictícios; sem promessa de automação. */
const STEPS = [
  { k: "Primeira visita", t: "Mariana, visitante", d: "Registrada no domingo, após o culto." },
  { k: "Responsável", t: "Ana Almeida", d: "Equipe de acolhimento." },
  { k: "Próximo passo", t: "Contato de acolhimento", d: "Combinado para quinta-feira." },
];

export function WelcomeJourney() {
  return (
    <div className="l-welcome" data-reveal>
      <p className="l-welcome-tag">Exemplo ilustrativo · dados fictícios</p>
      <ol className="l-welcome-steps">
        {STEPS.map((s, i) => (
          <li key={s.k}>
            <span className="l-welcome-n" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <span className="l-welcome-k">{s.k}</span>
            <strong>{s.t}</strong>
            <span className="l-welcome-d">{s.d}</span>
          </li>
        ))}
        <li className="l-welcome-msg">
          <span className="l-welcome-n" aria-hidden="true">04</span>
          <span className="l-welcome-k">Mensagem de acolhimento</span>
          <q>Olá, Mariana! Foi uma alegria receber você na Comunidade Aurora. Se quiser conversar, estamos por aqui.</q>
          <span className="l-welcome-d">Preparada pelo Salmo23 a partir de um modelo, para revisão de uma pessoa da equipe antes do envio.</span>
        </li>
      </ol>
      <p className="l-welcome-note">O envio pelo WhatsApp oficial depende de configuração assistida em cada igreja.</p>
    </div>
  );
}
