"use client";

import { useState } from "react";
import { signOut, type User } from "firebase/auth";
import { FirebaseSignIn } from "@/components/firebase-sign-in";
import { getFirebaseAuth, type FirebaseProviderId } from "@/lib/firebase/client";
import { sessionErrorMessage } from "@/lib/firebase/session-exchange";

type Pending = { user: User; challengeId: string; challenge: string };

async function link(body: Record<string, unknown>) {
  const response = await fetch("/api/auth/firebase/link", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({})) as Record<string, string>;
  return { ok: response.ok, data };
}

export function AccountLinkingCard({ providers }: { providers: FirebaseProviderId[] }) {
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [confirmUnlink, setConfirmUnlink] = useState(false);

  async function run(action: () => Promise<{ ok: boolean; data: Record<string, string> }>, done: (data: Record<string, string>) => void | Promise<void>) {
    setBusy(true); setError(""); setStatus("");
    try {
      const result = await action();
      if (result.ok) await done(result.data);
      else setError(sessionErrorMessage(result.data.error ?? ""));
    } catch { setError(sessionErrorMessage("")); }
    finally { setBusy(false); }
  }

  const start = (user: User) => run(
    async () => link({ step: "challenge", idToken: await user.getIdToken(true) }),
    data => setPending({ user, challengeId: data.challenge_id, challenge: data.challenge }),
  );

  const confirm = (current: Pending) => run(
    async () => link({ step: "confirm", confirm: true, idToken: await current.user.getIdToken(), challengeId: current.challengeId, challenge: current.challenge }),
    async () => {
      setPending(null);
      const auth = getFirebaseAuth();
      if (auth) await signOut(auth);
      setStatus("Forma de acesso vinculada. Ela já pode ser usada no próximo login.");
    },
  );

  const unlink = () => run(
    () => link({ step: "unlink", confirm: true }),
    () => { setConfirmUnlink(false); setStatus("Vínculo removido."); },
  );

  return <section className="area-empty" aria-busy={busy}>
    <h2>Outra forma de acesso</h2>
    <p>Vincule um segundo método à sua conta. É preciso ter entrado há poucos minutos; se não for o caso, saia e entre novamente.</p>
    {error && <p role="alert" className="field-error">{error}</p>}
    {status && <p role="status" className="settings-callout">{status}</p>}
    {pending
      ? <div className="dialog-actions">
          <p role="status">Confirmar o vínculo de <strong>{pending.user.email ?? "conta selecionada"}</strong> com a sua conta atual?</p>
          <button className="button button-primary button-md" type="button" disabled={busy} onClick={() => confirm(pending)}>Confirmar vínculo</button>
          <button className="button button-secondary button-md" type="button" disabled={busy} onClick={() => setPending(null)}>Cancelar</button>
        </div>
      : <FirebaseSignIn providers={providers} disabled={busy} allowSignUp onUser={start}/>}
    <div className="dialog-actions">
      {confirmUnlink
        ? <><button className="button button-secondary button-md" type="button" disabled={busy} onClick={unlink}>Confirmar remoção</button><button className="text-link" type="button" onClick={() => setConfirmUnlink(false)}>Manter vínculo</button></>
        : <button className="text-link" type="button" disabled={busy} onClick={() => setConfirmUnlink(true)}>Remover vínculo existente</button>}
    </div>
  </section>;
}
