"use client";

import { FormEvent, useState } from "react";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  type User,
} from "firebase/auth";
import {
  firebaseAuthErrorMessage,
  getFacebookAuthProvider,
  getFirebaseAuth,
  getGoogleAuthProvider,
  type FirebaseProviderId,
} from "@/lib/firebase/client";

type Mode = "signin" | "signup" | "recovery";

/** Only the providers configured for this environment are rendered. */
export function FirebaseSignIn({ providers, disabled, allowSignUp, onUser, onError }: {
  providers: FirebaseProviderId[];
  disabled: boolean;
  allowSignUp: boolean;
  onUser: (user: User) => Promise<void>;
  onError?: (message: string) => void;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = pending || disabled;

  async function run(action: () => Promise<void>) {
    setPending(true); setError(""); setStatus("");
    onError?.("");
    try { await action(); }
    catch (cause) { const message = firebaseAuthErrorMessage(cause); setError(message); onError?.(message); }
    finally { setPending(false); }
  }

  function popup(id: "google" | "facebook") {
    const auth = getFirebaseAuth();
    const provider = id === "google" ? getGoogleAuthProvider() : getFacebookAuthProvider();
    if (!auth || !provider) { const message = "Este acesso não está configurado neste ambiente."; setError(message); onError?.(message); return; }
    void run(async () => onUser((await signInWithPopup(auth, provider)).user));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const auth = getFirebaseAuth();
    if (!auth) { const message = "Este acesso não está configurado neste ambiente."; setError(message); onError?.(message); return; }
    const form = new FormData(event.currentTarget);
    const email = String(form.get("firebase-email") ?? "").trim();
    const password = String(form.get("firebase-password") ?? "");
    void run(async () => {
      if (mode === "recovery") {
        await sendPasswordResetEmail(auth, email);
        setStatus("Se houver uma conta para este e-mail, enviaremos as instruções de recuperação.");
        return;
      }
      const { user } = mode === "signup"
        ? await createUserWithEmailAndPassword(auth, email, password)
        : await signInWithEmailAndPassword(auth, email, password);
      if (mode === "signup" && !user.emailVerified) await sendEmailVerification(user);
      await onUser(user);
    });
  }

  return <div className="form-field">
    {error && !onError && <p role="alert" className="field-error">{error}</p>}
    {status && <p role="status" className="settings-callout">{status}</p>}
    {(providers.includes("google") || providers.includes("facebook")) && <div className="dialog-actions">
      {providers.includes("google") && <button className="button button-secondary button-md auth-google" disabled={busy} type="button" onClick={() => popup("google")}><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7a14.500 14.500 0 0 1 0-9.400l-7.900-6.100a24 24 0 0 0 0 21.600l7.900-6.100z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.600-5.900c-2.100 1.400-4.900 2.300-8.300 2.300-6.300 0-11.600-4.100-13.500-9.800l-7.900 6.100C6.500 42.600 14.600 48 24 48z"/></svg>Continuar com Google</button>}
      {providers.includes("facebook") && <button className="button button-secondary button-md" disabled={busy} type="button" onClick={() => popup("facebook")}>Continuar com Facebook</button>}
    </div>}
    {providers.includes("password") && <>
      {allowSignUp && mode !== "recovery" && <div className="auth-tabs" role="group" aria-label="Modo de acesso"><button type="button" aria-pressed={mode === "signin"} onClick={() => setMode("signin")}>Entrar</button><button type="button" aria-pressed={mode === "signup"} onClick={() => setMode("signup")}>Criar conta</button></div>}
      <form className="form-field" onSubmit={submit}>
        <label htmlFor="firebase-email">E-mail</label>
        <input className="field" id="firebase-email" name="firebase-email" type="email" autoComplete="email" required maxLength={254}/>
        {mode !== "recovery" && <>
          <label htmlFor="firebase-password">Senha</label>
          <input className="field" id="firebase-password" name="firebase-password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={6}/>
        </>}
        <button className="button button-secondary button-md" disabled={busy} type="submit">{pending ? "Aguarde…" : mode === "signup" ? "Criar conta e verificar e-mail" : mode === "recovery" ? "Enviar recuperação" : "Entrar com e-mail"}</button>
      </form>
      <div className="dialog-actions">
        {mode === "recovery" && <button className="text-link" type="button" onClick={() => setMode("signin")}>Voltar para entrar</button>}
        {mode !== "recovery" && <button className="text-link" type="button" onClick={() => setMode("recovery")}>Recuperar senha</button>}
      </div>
    </>}
  </div>;
}
