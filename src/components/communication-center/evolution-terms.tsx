"use client";

import { useEffect, useState } from "react";
import { acceptEvolutionTerms, getEvolutionTerms, type EvolutionTerms } from "@/app/area/comunicacao/evolution-actions";
import { Button } from "@/components/ui/button";

const risks = [
  "A Evolution não é um serviço oficial da Meta/WhatsApp: ela usa o WhatsApp Web do número da igreja.",
  "O WhatsApp pode desconectar, limitar ou banir o número, sem aviso e sem direito a recuperação.",
  "Mensagens podem falhar ou atrasar, e o serviço pode parar de funcionar quando o WhatsApp mudar.",
  "A escolha, o número usado e o conteúdo enviado são de responsabilidade da igreja. O Salmo23 não responde por bloqueio do número nem por falhas desse provedor.",
  "Envie somente a pessoas que autorizaram receber.",
];

/** Aceite único por igreja; depois dele o botão "Conectar Evolution" aparece sem prazo de validade. */
export function EvolutionTermsCard({ organizationId, onAccepted }: { organizationId: string; onAccepted: () => void }) {
  const [terms, setTerms] = useState<EvolutionTerms | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    getEvolutionTerms(organizationId).then(result => { if (alive) setTerms(result); }, () => {});
    return () => { alive = false; };
  }, [organizationId]);

  if (!terms || terms.accepted || terms.blocked) return null;

  async function accept() {
    setBusy(true); setFailed(false);
    const ok = await acceptEvolutionTerms(organizationId, terms!.version).catch(() => false);
    setBusy(false);
    if (!ok) { setFailed(true); return; }
    setTerms({ ...terms!, accepted: true });
    onAccepted();
  }

  return <section className="cc-card" aria-labelledby="evolution-terms-title">
    <h2 id="evolution-terms-title">Evolution (opção gratuita)</h2>
    <p className="cc-note">Conecte o número da igreja por QR Code, sem a cobrança por mensagem da Meta. Antes, leia os riscos:</p>
    <ul className="cc-note">{risks.map(risk => <li key={risk}>{risk}</li>)}</ul>
    <label className="flow-active"><input type="checkbox" checked={agreed} onChange={event => setAgreed(event.target.checked)}/> Li, entendi os riscos e aceito em nome da minha igreja.</label>
    <div className="cc-actions"><Button disabled={!agreed || busy} onClick={() => void accept()}>{busy ? "Registrando…" : "Aceitar e liberar a Evolution"}</Button></div>
    {failed && <p className="cc-alert" role="alert">Não foi possível registrar o aceite. Recarregue a página e tente de novo.</p>}
  </section>;
}
