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
} from "@/lib/firebase/client";

type Mode = "signin" | "signup" | "recovery";

export function FirebaseAuthPanel() {
  const [mode, setMode] = useState<Mode>("signin");
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [verificationUser, setVerificationUser] = useState<User | null>(null);

  async function providerSignIn(provider: "google" | "facebook") {
    const auth = getFirebaseAuth();
    const authProvider = provider === "google" ? getGoogleAuthProvider() : getFacebookAuthProvider();
    if (!auth || !authProvider) return setError("Firebase Auth não está configurado neste ambiente.");
    setPending(true); setError(""); setStatus("");
    try {
      const result = await signInWithPopup(auth, authProvider);
      completeIdentity(result.user);
    } catch (cause) {
      setError(firebaseAuthErrorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const auth = getFirebaseAuth();
    if (!auth) return setError("Firebase Auth não está configurado neste ambiente.");
    const form = new FormData(event.currentTarget);
    const email = String(form.get("firebase-email") ?? "").trim();
    const password = String(form.get("firebase-password") ?? "");
    if (!email) return setError("Informe o e-mail.");
    setPending(true); setError(""); setStatus("");
    try {
      if (mode === "recovery") {
        await sendPasswordResetEmail(auth, email);
        setStatus("Enviamos as instruções de recuperação para seu e-mail.");
        return;
      }
      if (!password) { setError("Informe a senha."); return; }
      const result = mode === "signup"
        ? await createUserWithEmailAndPassword(auth, email, password)
        : await signInWithEmailAndPassword(auth, email, password);
      if (mode === "signup" && !result.user.emailVerified) await sendEmailVerification(result.user);
      completeIdentity(result.user);
    } catch (cause) {
      setError(firebaseAuthErrorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  function completeIdentity(user: User) {
    setVerificationUser(user.emailVerified ? null : user);
    setStatus(user.emailVerified
      ? "Identidade Firebase confirmada. O acesso ao Koinon continua sujeito ao vínculo explícito e às permissões Supabase."
      : "Conta Firebase criada/autenticada. Confirme seu e-mail antes de solicitar o vínculo ao Koinon.");
  }

  async function resendVerification() {
    if (!verificationUser) return;
    setPending(true); setError("");
    try {
      await sendEmailVerification(verificationUser);
      setStatus("Enviamos uma nova verificação para seu e-mail.");
    } catch (cause) {
      setError(firebaseAuthErrorMessage(cause));
    } finally {
      setPending(false);
    }
  }

  return <section className="firebase-auth" aria-label="Acesso Firebase em homologação">
    <p className="muted"><strong>Homologação Firebase.</strong> Este acesso não substitui sua sessão Supabase nem concede acesso a organizações.</p>
    {error && <p role="alert" className="field-error">{error}</p>}
    {status && <p role="status" className="settings-callout">{status}</p>}
    <div className="dialog-actions"><button className="button button-secondary button-md" disabled={pending} type="button" onClick={() => providerSignIn("google")}>Continuar com Google</button><button className="button button-secondary button-md" disabled={pending} type="button" onClick={() => providerSignIn("facebook")}>Continuar com Facebook</button></div>
    <form className="form-field" onSubmit={submit}>
      <label htmlFor="firebase-email">E-mail Firebase</label><input className="field" id="firebase-email" name="firebase-email" type="email" autoComplete="email" required maxLength={254}/>
      {mode !== "recovery" && <><label htmlFor="firebase-password">Senha Firebase</label><input className="field" id="firebase-password" name="firebase-password" type="password" autoComplete={mode === "signup" ? "new-password" : "current-password"} required minLength={6}/></>}
      <button className="button button-secondary button-md" disabled={pending} type="submit">{mode === "signup" ? "Criar conta e verificar e-mail" : mode === "recovery" ? "Enviar recuperação" : "Entrar com e-mail"}</button>
    </form>
    <div className="dialog-actions"><button className="text-link" type="button" onClick={() => setMode("signin")}>Entrar</button><button className="text-link" type="button" onClick={() => setMode("signup")}>Criar conta</button><button className="text-link" type="button" onClick={() => setMode("recovery")}>Recuperar senha</button>{verificationUser && <button className="text-link" type="button" disabled={pending} onClick={resendVerification}>Reenviar verificação</button>}</div>
    <small className="muted">Não vinculamos contas automaticamente por e-mail e não oferecemos login Apple nesta fase.</small>
  </section>;
}
