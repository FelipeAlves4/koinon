"use client";

import { useEffect, useState } from "react";
import { sendEmailVerification, signOut, type User } from "firebase/auth";
import { FirebaseSignIn } from "@/components/firebase-sign-in";
import { firebaseAuthErrorMessage, getFirebaseAuth, type FirebaseProviderId } from "@/lib/firebase/client";
import { exchangeSession, sessionErrorMessage, TERMINAL_SESSION_ERRORS } from "@/lib/firebase/session-exchange";

export function FirebaseAuthPanel({ providers, next, resume, signedOut, initialError }: {
  providers: FirebaseProviderId[];
  next: string;
  resume: boolean;
  signedOut: boolean;
  initialError?: string;
}) {
  const [busy, setBusy] = useState(resume);
  const [error, setError] = useState(initialError ?? "");
  const [status, setStatus] = useState("");
  const [unverified, setUnverified] = useState<User | null>(null);

  async function enter(user: User, renew = false) {
    setBusy(true); setError(""); setStatus("");
    const result = await exchangeSession(user, fetch.bind(window), renew);
    if (result.ok) { window.location.assign(next); return; }
    if (result.error === "email_not_verified") setUnverified(user);
    const auth = getFirebaseAuth();
    if (auth && TERMINAL_SESSION_ERRORS.has(result.error)) await signOut(auth);
    setError(sessionErrorMessage(result.error));
    setBusy(false);
  }

  // After a reload or an expired cookie the SDK may still hold a valid session.
  useEffect(() => {
    const auth = getFirebaseAuth();
    let active = true;
    void (async () => {
      if (auth && signedOut) {
        await signOut(auth);
        // Clears a cookie that a late renewal may have written during the logout.
        await fetch("/api/auth/firebase/session", { method: "DELETE", credentials: "same-origin" }).catch(() => undefined);
      }
      if (auth && resume) {
        await auth.authStateReady();
        if (active && auth.currentUser) { await enter(auth.currentUser, true); return; }
      }
      if (active) setBusy(false);
    })();
    return () => { active = false; };
    // Runs once for the server-provided flags.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function resendVerification() {
    if (!unverified) return;
    setError("");
    try { await sendEmailVerification(unverified); setStatus("Enviamos uma nova verificação para seu e-mail."); }
    catch (cause) { setError(firebaseAuthErrorMessage(cause)); }
  }

  async function confirmedVerification() {
    if (!unverified) return;
    try { await unverified.reload(); await unverified.getIdToken(true); await enter(unverified); }
    catch (cause) { setError(firebaseAuthErrorMessage(cause)); }
  }

  return <section className="form-field" aria-label="Outras formas de acesso" aria-busy={busy}>
    {busy && <p role="status" className="muted">Verificando seu acesso…</p>}
    {error && <p role="alert" className="field-error">{error}</p>}
    {status && <p role="status" className="settings-callout">{status}</p>}
    {unverified && <div className="dialog-actions">
      <button className="button button-secondary button-md" type="button" disabled={busy} onClick={confirmedVerification}>Já confirmei meu e-mail</button>
      <button className="text-link" type="button" disabled={busy} onClick={resendVerification}>Reenviar verificação</button>
    </div>}
    <FirebaseSignIn providers={providers} disabled={busy} allowSignUp={false} onUser={user => enter(user)} onError={setError}/>
    <small className="muted">Entrar não libera uma igreja automaticamente: o acesso depende de liberação por quem administra. Não unimos contas pelo e-mail.</small>
  </section>;
}
