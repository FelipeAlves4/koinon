import { getApp, getApps, initializeApp, type FirebaseApp, type FirebaseOptions } from "firebase/app";
import { getAuth, GoogleAuthProvider, type Auth } from "firebase/auth";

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
