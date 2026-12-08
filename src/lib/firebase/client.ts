import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { FacebookAuthProvider, getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";

type FirebaseWebConfig = Required<Pick<FirebaseOptions, "apiKey" | "authDomain" | "projectId" | "appId">>;

function webConfig(): FirebaseWebConfig {
  return {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ?? "",
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "",
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? "",
  };
}

export function isFirebaseWebConfigured(config: FirebaseWebConfig = webConfig()) {
  return Object.values(config).every(Boolean);
}

export function isFirebaseAuthEnabled() {
  return process.env.NEXT_PUBLIC_FIREBASE_AUTH_ENABLED === "true" && isFirebaseWebConfigured();
}

export type FirebaseProviderId = "google" | "facebook" | "password";

/** Providers actually enabled in the Firebase console for this environment. */
export function configuredFirebaseProviders(value = process.env.NEXT_PUBLIC_FIREBASE_AUTH_PROVIDERS): FirebaseProviderId[] {
  const listed = new Set((value ?? "").split(",").map(item => item.trim()));
  return (["google", "facebook", "password"] as const).filter(id => listed.has(id));
}

export function getFirebaseClientApp(): FirebaseApp | null {
  if (!isFirebaseAuthEnabled()) return null;
  return getApps().length ? getApp() : initializeApp(webConfig());
}

export function getFirebaseAuth(): Auth | null {
  // Firebase Auth persistence belongs only in the browser; never initialize it during SSR.
  if (typeof window === "undefined") return null;
  const app = getFirebaseClientApp();
  return app ? getAuth(app) : null;
}

export function getGoogleAuthProvider(): GoogleAuthProvider | null {
  return getFirebaseAuth() ? new GoogleAuthProvider() : null;
}

export function getFacebookAuthProvider(): FacebookAuthProvider | null {
  return getFirebaseAuth() ? new FacebookAuthProvider() : null;
}

export function firebaseAuthErrorMessage(error: unknown) {
  const code = typeof error === "object" && error && "code" in error && typeof error.code === "string" ? error.code : "";
  if (code === "auth/account-exists-with-different-credential") {
    return "Esta conta já existe com outro provedor. Entre pelo provedor original; não vinculamos identidades automaticamente por e-mail.";
  }
  if (code === "auth/email-already-in-use") return "Este e-mail já possui uma conta Firebase. Entre ou recupere a senha.";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "E-mail ou senha inválidos.";
  }
  if (code === "auth/too-many-requests") return "Muitas tentativas. Aguarde antes de tentar novamente.";
  return "Não foi possível concluir a autenticação Firebase. Tente novamente.";
}
