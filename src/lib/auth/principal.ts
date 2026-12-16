import "server-only";
import { cookies, headers } from "next/headers";
import { createClient as createTokenClient } from "@supabase/supabase-js";
import { requireSupabaseConfig } from "@/lib/supabase/config";
import { fetchWithDataTimeout } from "@/lib/supabase/fetch-timeout";
import { callIdentity, FIREBASE_COOKIE, firebaseSessionEnabled, peekIdToken, remainingSeconds } from "./firebase-session";

export type FirebaseSession =
  | { state: "none" }
  | { state: "expired" | "denied" | "unavailable" }
  | { state: "active"; userId: string; email: string | null; accessToken: string };

export function dataClientFor(accessToken: string | null) {
  const { url, publishableKey } = requireSupabaseConfig();
  // `accessToken` mode: the client has no auth methods and sends only this token.
  return createTokenClient(url, publishableKey, { accessToken: async () => accessToken, global: { fetch: fetchWithDataTimeout() } });
}

/** Verifies an ID token and resolves the canonical identity under the user's own token. */
export async function verifyIdToken(token: string): Promise<FirebaseSession> {
  if (remainingSeconds(token) <= 0) return { state: "expired" };
  const check = await callIdentity("firebase/session", { firebase_id_token: token });
  if (check.status === 401) return { state: "expired" };
  if (check.status === 403) return { state: "denied" };
  if (check.status !== 200) return { state: "unavailable" };
  if (check.body.status !== "active") return { state: "denied" };
  return resolveIdentity(token);
}

/** Only for a token that the identity service has just reported as active. */
export async function resolveIdentity(token: string): Promise<FirebaseSession> {
  const { data, error } = await dataClientFor(token).rpc("current_identity_id");
  if (error) return { state: "unavailable" };
  if (typeof data !== "string") return { state: "denied" };
  return { state: "active", userId: data, email: peekIdToken(token)?.email ?? null, accessToken: token };
}

export async function firebaseCookieToken() {
  if (!firebaseSessionEnabled()) return null;
  return (await cookies()).get(FIREBASE_COOKIE)?.value ?? null;
}

// One verification per request, also in Server Actions and route handlers, where
// React's cache() does not apply. Keyed by the request's own headers object, so
// nothing is ever reused across requests and revocation stays immediate.
const perRequest = new WeakMap<object, Map<string, Promise<FirebaseSession>>>();

export async function getFirebaseSession(): Promise<FirebaseSession> {
  const token = await firebaseCookieToken();
  if (!token) return { state: "none" };
  const request = await headers();
  const known = perRequest.get(request) ?? new Map<string, Promise<FirebaseSession>>();
  perRequest.set(request, known);
  const pending = known.get(token) ?? verifyIdToken(token);
  known.set(token, pending);
  return pending;
}
