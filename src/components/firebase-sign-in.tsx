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
export function FirebaseSignIn({ providers, disabled, allowSignUp, onUser }: {
  providers: FirebaseProviderId[];
  disabled: boolean;
  allowSignUp: boolean;
  onUser: (user: User) => Promise<void>;
}) {
  const [mode, setMode] = useState<Mode>("signin");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const busy = pending || disabled;

  async function run(action: () => Promise<void>) {
    setPending(true); setError(""); setStatus("");
    try { await action(); }
    catch (cause) { setError(firebaseAuthErrorMessage(cause)); }
    finally { setPending(false); }
  }

  function popup(id: "google" | "facebook") {
    const auth = getFirebaseAuth();
    const provider = id === "google" ? getGoogleAuthProvider() : getFacebookAuthProvider();
    if (!auth || !provider) return setError("Este acesso não está configurado neste ambiente.");
    void run(async () => onUser((await signInWithPopup(auth, provider)).user));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const auth = getFirebaseAuth();
    if (!auth) return setError("Este acesso não está configurado neste ambiente.");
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
    {error && <p role="alert" className="field-error">{error}</p>}
    {status && <p role="status" className="settings-callout">{status}</p>}
    {(providers.includes("google") || providers.includes("facebook")) && <div className="dialog-actions">
      {providers.includes("google") && <button className="button button-secondary button-md" disabled={busy} type="button" onClick={() => popup("google")}>Continuar com Google</button>}
      {providers.includes("facebook") && <button className="button button-secondary button-md" disabled={busy} type="button" onClick={() => popup("facebook")}>Continuar com Facebook</button>}
    </div>}
    {providers.includes("password") && <>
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
        {mode !== "signin" && <button className="text-link" type="button" onClick={() => setMode("signin")}>Já tenho conta</button>}
        {allowSignUp && mode !== "signup" && <button className="text-link" type="button" onClick={() => setMode("signup")}>Criar conta</button>}
        {mode !== "recovery" && <button className="text-link" type="button" onClick={() => setMode("recovery")}>Recuperar senha</button>}
      </div>
    </>}
  </div>;
}
