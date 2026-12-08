import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient as createTokenClient } from "@supabase/supabase-js";
import { requireSupabaseConfig } from "@/lib/supabase/config";
import { callIdentity, FIREBASE_COOKIE, firebaseSessionEnabled, peekIdToken, remainingSeconds } from "./firebase-session";

export type FirebaseSession =
  | { state: "none" }
  | { state: "expired" | "denied" | "unavailable" }
  | { state: "active"; userId: string; email: string | null; accessToken: string };

export function dataClientFor(accessToken: string | null) {
  const { url, publishableKey } = requireSupabaseConfig();
  // `accessToken` mode: the client has no auth methods and sends only this token.
  return createTokenClient(url, publishableKey, { accessToken: async () => accessToken });
}

/** Verifies an ID token and resolves the canonical identity under the user's own token. */
export async function verifyIdToken(token: string): Promise<FirebaseSession> {
  if (remainingSeconds(token) <= 0) return { state: "expired" };
  const check = await callIdentity("firebase/session", { firebase_id_token: token });
  if (check.status === 401) return { state: "expired" };
  if (check.status === 403) return { state: "denied" };
  if (check.status !== 200) return { state: "unavailable" };
  if (check.body.status !== "active") return { state: "denied" };
  const { data, error } = await dataClientFor(token).rpc("current_identity_id");
  if (error) return { state: "unavailable" };
  if (typeof data !== "string") return { state: "denied" };
  return { state: "active", userId: data, email: peekIdToken(token)?.email ?? null, accessToken: token };
}

export async function firebaseCookieToken() {
  if (!firebaseSessionEnabled()) return null;
  return (await cookies()).get(FIREBASE_COOKIE)?.value ?? null;
}

export const getFirebaseSession = cache(async (): Promise<FirebaseSession> => {
  const token = await firebaseCookieToken();
  return token ? verifyIdToken(token) : { state: "none" };
});
